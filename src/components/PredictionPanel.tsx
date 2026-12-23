import React, { useEffect, useId, useMemo, useState } from 'react';
import { css } from '@emotion/css';
import { LoadingState, PanelData } from '@grafana/data';
import { Button } from '@grafana/ui';
import { prepareDataset, trainPurchaseModel } from '../ml/purchaseModel';
import { FEATURES, parseSessionFrames, STAGES, validateFeatures } from '../ml/sessionData';
import { formatCount } from '../utils/processAnalytics';
import { PanelNotice } from './ValidationState';

type Dataset = ReturnType<typeof prepareDataset>;
type Result = ReturnType<typeof trainPurchaseModel>;

type TrainingRun = { dataset: Dataset } & (
  { state: 'training' } | { state: 'complete'; result: Result } | { state: 'error'; message: string }
);

const styles = {
  layout: css`
    display: grid;
    gap: 14px;
    min-width: 0;
    h2 {
      font-size: 15px;
      margin: 0 0 6px;
      letter-spacing: -0.025em;
    }
    p {
      margin: 0 0 7px;
    }
    p:last-child {
      margin-bottom: 0;
    }
  `,
  intro: css`
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr);
    gap: 14px;
    align-items: start;
    border-bottom: 1px solid var(--unfold-rule);
    padding-bottom: 10px;
    @container unfold (max-width: 560px) {
      grid-template-columns: minmax(0, 1fr);
    }
  `,
  objective: css`
    & h2 {
      font-size: clamp(18px, 3cqw, 25px);
      line-height: 1.15;
      font-weight: 750;
    }
    p {
      max-width: 46ch;
    }
  `,
  controls: css`
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 10px;
    > [role='status'] {
      font-size: 11px;
      font-weight: 700;
      color: var(--unfold-accent);
    }
  `,
  split: css`
    display: grid;
    grid-template-columns: minmax(0, 1.28fr) minmax(0, 1fr);
    gap: 14px;
    align-items: start;
    @container unfold (max-width: 595px) {
      grid-template-columns: minmax(0, 1fr);
    }
  `,
  section: css`
    min-width: 0;
    border-top: 1px solid var(--unfold-rule);
    background: var(--unfold-surface);
    padding: 10px;
  `,
  notes: css`
    color: var(--unfold-muted);
    font-size: 11px;
  `,
  table: css`
    width: 100%;
    border-collapse: collapse;
    font-size: 11px;
    th,
    td {
      text-align: right;
      padding: 3px;
      border-bottom: 1px solid var(--unfold-rule);
    }
    th:first-child {
      text-align: left;
    }
    th {
      font-weight: 600;
    }
    thead {
      color: var(--unfold-muted);
    }
  `,
  primaryMetrics: css`
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0;
    background: var(--unfold-surface);
    border-block: 1px solid var(--unfold-rule);
    margin: 0;
    > div {
      min-width: 0;
      padding: 7px 10px;
    }
    > div + div {
      border-inline-start: 1px solid var(--unfold-rule);
    }
    dt,
    small {
      font-size: 11px;
      color: var(--unfold-muted);
    }
    dd {
      margin: 0;
    }
    strong {
      display: block;
      font-size: clamp(15px, 3.1cqw, 26px);
      color: var(--unfold-accent);
      font-weight: 750;
    }
    @container unfold (max-width: 285px) {
      grid-template-columns: minmax(0, 1fr);
      > div + div {
        border-inline-start: 0;
        border-top: 1px solid var(--unfold-rule);
      }
    }
  `,
  distribution: css`
    display: grid;
    gap: 5px;
    margin: 0 0 5px;
    > div {
      display: grid;
      grid-template-columns: minmax(64px, 0.7fr) minmax(0, 2.2fr);
      gap: 6px;
      align-items: baseline;
    }
    dt {
      font-weight: 650;
      font-size: 11px;
    }
    dd {
      margin: 0;
      font-size: 10px;
      color: var(--unfold-muted);
    }
  `,
  prevalence: css`
    margin-top: 3px;
    display: block;
    height: 4px;
    width: 100%;
    background: var(--unfold-track);
    span {
      height: 100%;
      display: block;
      background: var(--unfold-accent);
    }
  `,
  predictGrid: css`
    display: grid;
    grid-template-columns: minmax(0, 1.55fr) minmax(0, 0.85fr);
    gap: 10px;
    align-items: start;
    @container unfold (max-width: 450px) {
      grid-template-columns: minmax(0, 1fr);
    }
  `,
  inputs: css`
    display: grid;
    gap: 6px 8px;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    label {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 3px;
      min-width: 0;
      font-size: 11px;
    }
    input,
    select {
      min-width: 0;
      width: 100%;
      min-height: 30px;
      padding: 3px 5px;
      color: var(--unfold-ink);
      background: var(--unfold-bg);
      border: 1px solid var(--unfold-rule);
      border-radius: 2px;
    }
  `,
  probability: css`
    border-left: 2px solid var(--unfold-accent);
    padding: 5px 8px;
    font-size: 11px;
    color: var(--unfold-muted);
    output {
      display: block;
    }
    strong {
      display: block;
      color: var(--unfold-accent);
      font-size: clamp(22px, 4cqw, 40px);
      line-height: 1.05;
      letter-spacing: -0.05em;
    }
  `,
  chart: css`
    display: block;
    width: 100%;
    max-height: 260px;
    color: var(--unfold-muted);
    overflow: visible;
  `,
  chartReadout: css`
    min-height: 2.6em;
    font-size: 11px;
    color: var(--unfold-muted);
  `,
  coefficients: css`
    display: grid;
    gap: 4px;
    margin: 6px 0;
    > div {
      display: grid;
      grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr) 5ch;
      gap: 5px;
      align-items: center;
    }
    dt,
    dd {
      margin: 0;
      font-size: 10px;
      min-width: 0;
    }
    dd:last-child {
      text-align: right;
    }
  `,
  diverging: css`
    position: relative;
    height: 9px;
    ::before {
      content: '';
      position: absolute;
      left: 50%;
      width: 1px;
      height: 100%;
      background: var(--unfold-muted);
    }
    span {
      position: absolute;
      height: 5px;
      top: 2px;
    }
  `,
};

const percent = (value: number) => `${(value * 100).toFixed(2)}%`;
const metric = (value: number | null) => (value === null ? 'Unavailable' : value.toFixed(4));

function PrecisionRecallChart({ result }: { result: Result }) {
  const helpId = useId();
  const [active, setActive] = useState<number>();
  const points = result.metrics.curve;
  const point = active === undefined ? undefined : points[active];
  const x = (recall: number) => 42 + 345 * recall;
  const y = (precision: number) => 138 - 123 * precision;
  const path = points
    .slice(1)
    .map(({ recall, precision }) => `V${y(precision)}H${x(recall)}`)
    .join(' ');
  const baselineY = y(result.baseline.averagePrecision ?? 0);

  return (
    <>
      <svg
        className={styles.chart}
        viewBox="0 0 402 178"
        role="img"
        aria-label="Held-out precision by recall with constant baseline"
        aria-describedby={helpId}
        tabIndex={0}
        onPointerMove={(event) => {
          const svg = event.currentTarget;
          const transform = svg.getScreenCTM();
          if (!transform) {
            return;
          }
          const pointer = new DOMPoint(event.clientX, event.clientY).matrixTransform(transform.inverse());
          let closest = 0;
          let distance = Infinity;
          points.forEach(({ recall, precision }, i) => {
            const candidate = (x(recall) - pointer.x) ** 2 + (y(precision) - pointer.y) ** 2;
            if (candidate < distance) {
              closest = i;
              distance = candidate;
            }
          });
          setActive(closest);
        }}
        onPointerLeave={() => setActive(undefined)}
        onBlur={() => setActive(undefined)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
            event.preventDefault();
            setActive((index) =>
              Math.min(points.length - 1, Math.max(0, (index ?? 0) + (event.key === 'ArrowRight' ? 1 : -1)))
            );
          } else if (event.key === 'Home' || event.key === 'End') {
            event.preventDefault();
            setActive(event.key === 'Home' ? 0 : points.length - 1);
          }
        }}
      >
        {[0, 0.25, 0.5, 0.75, 1].map((tick) => (
          <g key={tick} fill="currentColor" fontSize="10">
            <path d={`M42 ${y(tick)}H387`} stroke="var(--unfold-rule)" />
            <text x="37" y={y(tick) + 3} textAnchor="end">
              {tick * 100}%
            </text>
            <text x={x(tick)} y="153" textAnchor="middle">
              {tick * 100}%
            </text>
          </g>
        ))}
        <text x="214" y="172" fill="currentColor" textAnchor="middle" fontSize="11">
          Recall
        </text>
        <text x="9" y="76" fill="currentColor" textAnchor="middle" fontSize="11" transform="rotate(-90 9 76)">
          Precision
        </text>
        <path d={`M42 ${baselineY}H387`} stroke="currentColor" strokeDasharray="4 3" />
        <path d={`M42 15 ${path}`} stroke="var(--unfold-accent)" strokeWidth="2" fill="none" />
        {point && (
          <g>
            <path d={`M${x(point.recall)} 15V138`} stroke="currentColor" opacity=".65" strokeDasharray="2 3" />
            <circle
              cx={x(point.recall)}
              cy={y(point.precision)}
              r="4"
              fill="var(--unfold-accent)"
              stroke="var(--unfold-bg)"
            />
          </g>
        )}
      </svg>
      <div className={styles.chartReadout} id={helpId} aria-live="polite">
        {point
          ? `Recall ${percent(point.recall)} · Precision ${percent(point.precision)}${active === 0 ? ' · No positive predictions at this endpoint' : ''}`
          : 'Hover or use the left and right arrow keys to explore the curve.'}{' '}
        Dashed line · held-out purchase rate {percent(result.baseline.averagePrecision ?? 0)}.
      </div>
    </>
  );
}

function PredictionInputs({ result }: { result: Result }) {
  const [values, setValues] = useState(['1', '0', '0', '0', '2', '1']);
  const errorId = useId();
  const update = (index: number, value: string) =>
    setValues((previous) => previous.map((item, i) => (i === index ? value : item)));
  const features = values.map((value) => (value === '' ? NaN : Number(value)));
  const error = validateFeatures(features);
  const probability = error ? undefined : result.predict(features);
  return (
    <section className={styles.section}>
      <h2>Predict a later purchase</h2>
      <p className={styles.notes}>
        Enter activity from the first 60 seconds of a session with no purchase by that point.
      </p>
      <div className={styles.predictGrid}>
        <div
          className={styles.inputs}
          aria-describedby={error ? errorId : undefined}
          role="group"
          aria-label="Early session inputs"
        >
          {FEATURES.map(({ field, label }, i) => (
            <label key={field}>
              {label}
              {field === 'highest_sequential_stage' ? (
                <select value={values[i]} onChange={(event) => update(i, event.target.value)}>
                  {STAGES.map((stage, index) => (
                    <option key={stage} value={index}>
                      {stage}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="number"
                  min={0}
                  max={2147483647}
                  step={1}
                  value={values[i]}
                  aria-invalid={
                    values[i] === '' ||
                    !Number.isSafeInteger(features[i]) ||
                    features[i] < 0 ||
                    features[i] > 2147483647
                  }
                  onChange={(event) => update(i, event.target.value)}
                />
              )}
            </label>
          ))}
        </div>
        <div className={styles.probability}>
          <p>Purchase by 24 hours</p>
          {probability === undefined ? (
            <p role="status" id={errorId}>
              {error}
            </p>
          ) : (
            <output aria-label="Estimated purchase probability">
              <strong>{percent(probability)}</strong>
              {probability >= result.threshold ? 'At or above' : 'Below'} the {percent(result.threshold)} threshold
            </output>
          )}
        </div>
      </div>
    </section>
  );
}

function Performance({ result }: { result: Result }) {
  const primary = [
    ['ROC-AUC', result.metrics.rocAuc, result.baseline.rocAuc],
    ['Average precision', result.metrics.averagePrecision, result.baseline.averagePrecision],
    ['Brier score ↓', result.metrics.brier, result.baseline.brier],
  ] as const;
  const secondary = [
    ['Precision', result.metrics.precision, result.baseline.precision],
    ['Recall', result.metrics.recall, result.baseline.recall],
    ['F1 score', result.metrics.f1, result.baseline.f1],
  ] as const;
  const scale = Math.max(...result.model.coefficients.map(Math.abs)) || 1;
  return (
    <>
      <dl className={styles.primaryMetrics} aria-label="Primary held-out metrics">
        {primary.map(([label, value, baseline]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              <strong>{metric(value)}</strong>
              <small>Baseline {metric(baseline)}</small>
            </dd>
          </div>
        ))}
      </dl>
      <div className={styles.split}>
        <section className={styles.section}>
          <h2>Precision–recall curve</h2>
          <PrecisionRecallChart result={result} />
        </section>
        <section className={styles.section}>
          <h2>Held-out classification</h2>
          <p className={styles.notes}>
            Training {result.trainingMs.toFixed(1)} ms · Constant baseline {percent(result.prevalence)} · Shared
            threshold ≥ {percent(result.threshold)}.
          </p>
          <table aria-label="Held-out model and baseline metrics" className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Metric</th>
                <th scope="col">Model</th>
                <th scope="col">Baseline</th>
              </tr>
            </thead>
            <tbody>
              {secondary.map(([label, model, baseline]) => (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  <td>{metric(model)}</td>
                  <td>{metric(baseline)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <table aria-label="Held-out confusion matrix" className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Prediction</th>
                <th scope="col">Model</th>
                <th scope="col">Baseline</th>
              </tr>
            </thead>
            <tbody>
              {(['tp', 'fp', 'tn', 'fn'] as const).map((key, index) => (
                <tr key={key}>
                  <th scope="row">
                    {['True positives', 'False positives', 'True negatives', 'False negatives'][index]}
                  </th>
                  <td>{formatCount(result.metrics.confusion[key])}</td>
                  <td>{formatCount(result.baseline.confusion[key])}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!result.model.converged && (
            <p role="alert">The optimizer stopped before reaching its convergence tolerance.</p>
          )}
        </section>
      </div>
      <div className={styles.split}>
        <PredictionInputs result={result} />
        <section className={styles.section}>
          <h2>Feature coefficients</h2>
          <dl className={styles.coefficients} aria-label="Signed model coefficients">
            {FEATURES.map(({ field, label }, i) => {
              const value = result.model.coefficients[i];
              const extent = (50 * Math.abs(value)) / scale;
              return (
                <div key={field}>
                  <dt>{label}</dt>
                  <dd aria-hidden="true" className={styles.diverging}>
                    <span
                      style={{
                        left: `${value < 0 ? 50 - extent : 50}%`,
                        width: `${extent}%`,
                        background: value < 0 ? 'var(--unfold-rose)' : 'var(--unfold-accent)',
                      }}
                    />
                  </dd>
                  <dd>
                    {value > 0 ? '+' : ''}
                    {value.toFixed(3)}
                  </dd>
                </div>
              );
            })}
          </dl>
          <p className={styles.notes}>
            Bars show changes in log-odds per training standard deviation, holding other inputs fixed. Counts use log(1
            + count). The coefficients describe associations, not causal effects.
          </p>
        </section>
      </div>
    </>
  );
}

export function PredictionPanel({ data }: { data: PanelData }) {
  const parsed = useMemo(() => {
    try {
      return { dataset: prepareDataset(parseSessionFrames(data.series)) };
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'The session dataset could not be prepared.' };
    }
  }, [data.series]);

  const [run, setRun] = useState<TrainingRun>();
  const activeRun = parsed.dataset && run?.dataset === parsed.dataset ? run : undefined;
  useEffect(() => {
    if (activeRun?.state !== 'training') {
      return;
    }
    const { dataset } = activeRun;
    // Give the panel a paint before the bounded training job runs on the main thread.
    const timeout = window.setTimeout(() => {
      try {
        setRun({ dataset, state: 'complete', result: trainPurchaseModel(dataset) });
      } catch (error) {
        setRun({ dataset, state: 'error', message: error instanceof Error ? error.message : 'Training failed.' });
      }
    }, 50);
    return () => window.clearTimeout(timeout);
  }, [activeRun]);

  const dataset = parsed.dataset;
  if (data.state === LoadingState.Loading || data.state === LoadingState.NotStarted) {
    return <PanelNotice title="Loading eligible GA4 sessions" />;
  }
  if (data.state === LoadingState.Error) {
    return (
      <PanelNotice title="PostgreSQL query failed" tone="error">
        Check the data source and the 60-second feature view migration.
      </PanelNotice>
    );
  }
  if (!dataset) {
    return (
      <PanelNotice title="Session data unavailable" tone="error">
        {parsed.error}
      </PanelNotice>
    );
  }

  return (
    <div className={styles.layout}>
      <div className={styles.intro}>
        <section className={styles.objective}>
          <h2>Can the first 60 seconds predict a purchase?</h2>
          <p className={styles.notes}>
            Predict a later GA4 purchase within 24 hours of session start. Eligible sessions have an observable outcome
            window and no purchase by 60 seconds.
          </p>
          <div className={styles.controls}>
            <Button
              size="sm"
              className="unfold-primary"
              disabled={dataset.insufficient || activeRun?.state === 'training'}
              onClick={() => setRun({ dataset, state: 'training' })}
            >
              Train Model
            </Button>
            <span role="status">
              {activeRun?.state === 'training'
                ? 'Training logistic regression…'
                : activeRun?.state === 'complete'
                  ? 'Model trained'
                  : activeRun?.state === 'error'
                    ? 'Training failed'
                    : dataset.insufficient
                      ? 'Insufficient class counts'
                      : 'Ready to train'}
            </span>
          </div>
          {activeRun?.state === 'error' && <p role="alert">{activeRun.message}</p>}
          {dataset.insufficient && (
            <p role="alert">
              Training and test each need at least 5 purchases and 5 non-purchases. Try a wider time range.
            </p>
          )}
        </section>
        <section>
          <h2>Dataset distribution</h2>
          <dl className={styles.distribution}>
            {(['eligible', 'train', 'test'] as const).map((key) => {
              const { total, positives, negatives } = dataset.counts[key];
              const share = total ? positives / total : 0;
              return (
                <div key={key}>
                  <dt>{{ eligible: 'Eligible', train: 'Training', test: 'Held-out test' }[key]}</dt>
                  <dd>
                    <strong>{formatCount(total)}</strong> sessions · {formatCount(positives)} purchases ·{' '}
                    {formatCount(negatives)} non-purchases
                    {total > 0 && (
                      <>
                        {' '}
                        · {percent(share)}
                        <span className={styles.prevalence} aria-hidden="true">
                          <span style={{ width: `${share * 100}%` }} />
                        </span>
                      </>
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>
          <p className={styles.notes}>
            Chronological 70/30 target · {formatCount(dataset.embargoed)} training sessions with overlapping label
            windows and {formatCount(dataset.overlapping)} test sessions from training users removed.
          </p>
        </section>
      </div>
      {activeRun?.state === 'complete' && <Performance result={activeRun.result} />}
    </div>
  );
}
