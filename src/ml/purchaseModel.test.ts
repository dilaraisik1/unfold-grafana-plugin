import { createDataFrame } from '@grafana/data';
import { evaluate } from './evaluation';
import { fitLogisticRegression, predictProbability, sigmoid } from './logisticRegression';
import { prepareDataset, trainPurchaseModel } from './purchaseModel';
import { FEATURES, fitPreprocessing, parseSessionFrames, preprocess, Session, splitSessions } from './sessionData';

const HOUR = 3_600_000_000;

function session(i: number, overrides: Partial<Session> = {}): Session {
  const target = i % 10 === 0 ? 1 : 0;
  return {
    caseId: `case-${i}`,
    userId: `user-${i}`,
    startedAtUs: i * 2 * HOUR,
    target,
    features: [1, target, 0, 0, 2 + target, 1 + target],
    ...overrides,
  };
}

function frameFor(sessions: Session[]) {
  return createDataFrame({
    fields: [
      { name: 'case_id', values: sessions.map((row) => row.caseId) },
      { name: 'user_id', values: sessions.map((row) => row.userId) },
      { name: 'cohort_started_at_us', values: sessions.map((row) => row.startedAtUs) },
      { name: 'target_subsequent_purchase', values: sessions.map((row) => row.target) },
      ...FEATURES.map(({ field }, i) => ({ name: field, values: sessions.map((row) => row.features[i]) })),
      { name: 'session_last_event_at', values: sessions.map(() => 'future field is ignored') },
    ],
  });
}

describe('GA4 session DataFrames', () => {
  it('ignores stage frames and excludes fields outside the feature allowlist', () => {
    const sessions = [session(0), session(1)];
    const funnel = createDataFrame({ fields: [{ name: 'stage_order', values: [1] }] });
    expect(parseSessionFrames([funnel, frameFor(sessions)])).toEqual(sessions);
    expect(() => parseSessionFrames([funnel])).toThrow(/no session-level dataframe/i);
    expect(() => parseSessionFrames([frameFor([])])).toThrow(/no eligible sessions/i);
  });

  it('rejects duplicate cases, missing identity, and inconsistent features', () => {
    const row = session(1);
    const duplicate = frameFor([row]);
    expect(() => parseSessionFrames([duplicate, duplicate])).toThrow(/duplicate case IDs/i);
    expect(() => parseSessionFrames([frameFor([{ ...row, userId: '' }])])).toThrow(/invalid session/i);
    expect(() => parseSessionFrames([frameFor([{ ...row, features: [3, 0, 0, 0, 2, 1] }])])).toThrow(
      /invalid session/i
    );
    expect(() => parseSessionFrames([frameFor([{ ...row, features: [1, 0, 0, 0, 2, 4] }])])).toThrow(
      /invalid session/i
    );
  });
});

describe('chronological evaluation', () => {
  it('keeps tied timestamps together, removes overlapping users, and purges immature training labels', () => {
    const rows = Array.from({ length: 10 }, (_, i) => session(i, { startedAtUs: i * 25 * HOUR }));
    rows[6].startedAtUs = rows[5].startedAtUs;
    rows[7].startedAtUs = rows[5].startedAtUs;
    rows[8].startedAtUs = rows[5].startedAtUs + HOUR;
    rows[9].userId = rows[0].userId;
    expect(splitSessions([...rows].reverse())).toEqual({
      train: rows.slice(0, 5),
      test: [rows[8]],
      embargoed: 3,
      overlapping: 1,
    });
    expect(() => splitSessions([session(0), session(1, { startedAtUs: 0 })])).toThrow(/distinct session timestamps/);
  });

  it('fits the feature transform with training data and ignores training-constant columns', () => {
    const first = [0, 0, 0, 0, 1, 1];
    const second = [3, 0, 0, 0, 4, 1];
    const fitted = fitPreprocessing([first, second]);
    expect(fitted.means[0]).toBeCloseTo(Math.log(4) / 2);
    expect(preprocess(first, fitted)[0]).toBeCloseTo(-1);
    expect(preprocess(second, fitted)[0]).toBeCloseTo(1);
    const future = preprocess([15, 9, 0, 0, 25, 2], fitted);
    expect(future[0]).toBeCloseTo(3);
    expect(future[1]).toBe(0);
    expect(future[5]).toBe(0);
  });

  it('reports insufficient positives or negatives after filtering', () => {
    const rows = Array.from({ length: 100 }, (_, i) => session(i));
    const dataset = prepareDataset(rows);
    expect(dataset.counts.eligible.positives).toBe(10);
    expect(dataset.counts.test.positives).toBe(3);
    expect(dataset.insufficient).toBe(true);
    expect(() => trainPurchaseModel(dataset)).toThrow(/at least 5 purchases and 5 non-purchases/);
    expect(prepareDataset(rows.map((row) => ({ ...row, target: 1 }))).insufficient).toBe(true);
  });

  it('evaluates an actual model and train-prevalence baseline on the same holdout', () => {
    const dataset = prepareDataset(Array.from({ length: 300 }, (_, i) => session(i)));
    const result = trainPurchaseModel(dataset);
    expect(result.threshold).toBe(dataset.counts.train.positives / dataset.counts.train.total);
    expect(result.metrics.rocAuc).toBe(1);
    expect(result.metrics.averagePrecision).toBe(1);
    expect(result.baseline.rocAuc).toBe(0.5);
    expect(result.baseline.averagePrecision).toBeCloseTo(dataset.counts.test.positives / dataset.counts.test.total);
    expect(result.baseline.confusion).toEqual({
      tp: dataset.counts.test.positives,
      fp: dataset.counts.test.negatives,
      tn: 0,
      fn: 0,
    });
  });
});

describe('L2 logistic regression', () => {
  it('fits deterministically, shrinks coefficients to a finite value and scores in the expected direction', () => {
    const rows = [[-1], [-1], [1], [1]];
    const labels = [0, 0, 1, 1];
    const model = fitLogisticRegression(rows, labels);
    expect(fitLogisticRegression(rows, labels)).toEqual(model);
    expect(model.converged).toBe(true);
    expect(model.coefficients[0]).toBeGreaterThan(0);
    expect(model.coefficients[0]).toBeLessThan(5);
    expect(predictProbability(model, [-1])).toBeLessThan(0.2);
    expect(predictProbability(model, [1])).toBeGreaterThan(0.8);
    expect(sigmoid(-1000)).toBe(0);
    expect(sigmoid(1000)).toBe(1);
  });

  it('handles 1:999 imbalance, corrects the prior and rejects single-class training', () => {
    const labels = [1, ...Array<number>(999).fill(0)];
    const flat = fitLogisticRegression(
      labels.map(() => [0]),
      labels
    );
    expect(predictProbability(flat, [0])).toBeCloseTo(0.001, 10);
    const model = fitLogisticRegression(
      labels.map((label) => [label ? 1 : -1]),
      labels
    );
    expect(predictProbability(model, [1])).toBeGreaterThan(0.001);
    expect(predictProbability(model, [-1])).toBeLessThan(0.001);
    expect(() => fitLogisticRegression([[0], [1]], [0, 0])).toThrow(/both purchase and non-purchase/);
  });
});

describe('held-out metrics', () => {
  it('uses grouped ties for ROC-AUC and average precision and evaluates scores at the fixed threshold', () => {
    const result = evaluate([1, 0, 1, 0], [0.9, 0.5, 0.5, 0.1], 0.5);
    expect(result.rocAuc).toBe(0.875);
    expect(result.averagePrecision).toBeCloseTo(5 / 6);
    expect(result.brier).toBeCloseTo(0.13);
    expect(result.precision).toBeCloseTo(2 / 3);
    expect(result.recall).toBe(1);
    expect(result.f1).toBeCloseTo(0.8);
    expect(result.confusion).toEqual({ tp: 2, fp: 1, tn: 1, fn: 0 });
    expect(result.curve[2]).toEqual({ recall: 1, precision: 2 / 3 });
    expect(evaluate([0, 0], [0, 0], 0.5)).toMatchObject({ rocAuc: null, averagePrecision: null, precision: 0 });
  });
});
