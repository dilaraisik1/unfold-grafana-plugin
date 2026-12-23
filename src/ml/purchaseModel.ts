import { evaluate } from './evaluation';
import { fitLogisticRegression, predictProbability } from './logisticRegression';
import { fitPreprocessing, preprocess, Session, splitSessions } from './sessionData';

function countClasses(sessions: Session[]) {
  const positives = sessions.reduce((sum, row) => sum + row.target, 0);
  return { total: sessions.length, positives, negatives: sessions.length - positives };
}

export function prepareDataset(sessions: Session[]) {
  const { train, test, embargoed, overlapping } = splitSessions(sessions);
  const counts = { eligible: countClasses(sessions), train: countClasses(train), test: countClasses(test) };
  const insufficient = [counts.train, counts.test].some(({ positives, negatives }) => positives < 5 || negatives < 5);
  return { train, test, counts, embargoed, overlapping, insufficient };
}

export function trainPurchaseModel({ train, test, counts, insufficient }: ReturnType<typeof prepareDataset>) {
  if (insufficient) {
    throw new Error('Training and test each need at least 5 purchases and 5 non-purchases after filtering.');
  }
  const started = performance.now();
  const trainFeatures = train.map(({ features }) => features);
  const preprocessing = fitPreprocessing(trainFeatures);
  const model = fitLogisticRegression(
    trainFeatures.map((row) => preprocess(row, preprocessing)),
    train.map(({ target }) => target)
  );
  const trainingMs = performance.now() - started;
  const predict = (features: number[]) => predictProbability(model, preprocess(features, preprocessing));
  const actual = test.map(({ target }) => target);
  const prevalence = counts.train.positives / counts.train.total;
  // Classify at the unrounded training prevalence. No test scores choose this threshold.
  const threshold = prevalence;
  return {
    model,
    predict,
    threshold,
    prevalence,
    trainingMs,
    metrics: evaluate(
      actual,
      test.map(({ features }) => predict(features)),
      threshold
    ),
    baseline: evaluate(
      actual,
      test.map(() => prevalence),
      threshold
    ),
  };
}
