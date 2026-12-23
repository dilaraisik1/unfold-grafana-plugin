import React, { useId, useState } from 'react';
import { css, cx } from '@emotion/css';
import { Button } from '@grafana/ui';
import { StageAnalysis } from '../types';
import { formatCount, formatPercent } from '../utils/processAnalytics';
import { baselineProbability, parseScenarioRate, projectScenario } from '../utils/scenarioAnalytics';

const styles = {
  split: css`
    display: grid;
    grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
    gap: 12px;
    align-items: stretch;
    @container unfold (max-width: 580px) {
      grid-template-columns: minmax(0, 1fr);
    }
  `,
  card: css`
    min-width: 0;
    background: var(--unfold-surface);
    border-top: 1px solid var(--unfold-rule);
    padding: 10px;
    h2 {
      font-size: 15px;
      margin: 0 0 5px;
    }
    p {
      margin: 0 0 5px;
    }
    p:last-child {
      margin: 0;
    }
  `,
  controls: css`
    display: grid;
    gap: 6px 9px;
    grid-template-columns: minmax(0, 1fr) minmax(0, 105px);
    margin-block: 7px;
    label {
      display: grid;
      min-width: 0;
      gap: 3px;
      font-size: 11px;
    }
    label:first-child {
      grid-column: 1 / -1;
    }
    select,
    input[type='number'] {
      min-width: 0;
      width: 100%;
      height: 30px;
      padding: 3px 6px;
      color: var(--unfold-ink);
      background: var(--unfold-bg);
      border: 1px solid var(--unfold-rule);
      border-radius: 2px;
    }
    input[type='range'] {
      min-width: 0;
      width: 100%;
      height: 30px;
      accent-color: var(--unfold-accent);
    }
  `,
  actions: css`
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
    grid-column: 1 / -1;
  `,
  metrics: css`
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px 10px;
    margin: 0 0 8px;
    dt {
      color: var(--unfold-muted);
      font-size: 11px;
    }
    dd {
      margin: 0;
      font-size: clamp(17px, 3.6cqw, 27px);
      font-weight: 750;
      line-height: 1.15;
    }
    small {
      color: var(--unfold-muted);
      font-size: 10px;
    }
  `,
  changes: css`
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
    padding-top: 5px;
    border-top: 1px solid var(--unfold-rule);
    font-size: 11px;
    color: var(--unfold-muted);
    strong {
      color: var(--unfold-ink);
    }
  `,
  projection: css`
    color: var(--unfold-accent);
  `,
  pair: css`
    display: grid;
    grid-template-columns: minmax(0, 0.85fr) repeat(2, minmax(0, 1fr));
    gap: 5px 10px;
    align-items: center;
    font-size: 11px;
    > * {
      min-width: 0;
    }
    h3 {
      font-size: 12px;
      margin: 0;
    }
    @container unfold (max-width: 380px) {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      h3 {
        grid-column: 1 / -1;
      }
      [data-stage-heading] {
        display: none;
      }
    }
  `,
  stage: css`
    padding-block: 4px;
    border-top: 1px solid var(--unfold-rule);
  `,
  track: css`
    display: block;
    height: 4px;
    margin-top: 3px;
    background: var(--unfold-track);
    span {
      display: block;
      height: 100%;
    }
  `,
  error: css`
    color: var(--unfold-error);
  `,
  notes: css`
    color: var(--unfold-muted);
    font-size: 11px;
  `,
};

const countLabel = (value: number | null) => (value === null ? 'Unavailable' : formatCount(value));
const rateLabel = (value: number | null) => (value === null ? 'Unavailable' : formatPercent(value, 2));
const signed = (value: number | null, format: (amount: number) => string) =>
  value === null ? 'Unavailable' : `${value > 0 ? '+' : ''}${format(value)}`;

export function ScenarioLab({ stages }: { stages: StageAnalysis[] }) {
  const errorId = useId();
  const transitions = stages.slice(1);
  const [selectedOrder, setSelectedOrder] = useState(transitions[0]?.stageOrder);
  const [adjustments, setAdjustments] = useState<ReadonlyMap<number, number>>(() => new Map());
  const [draft, setDraft] = useState<string>();
  const selected = transitions.find(({ stageOrder }) => stageOrder === selectedOrder);
  const baseline = selected ? baselineProbability(selected) : null;
  const applied = selected ? adjustments.get(selected.stageOrder) : undefined;
  const candidate = draft === undefined ? null : parseScenarioRate(draft);
  const invalid = draft !== undefined && draft !== '' && candidate === null;
  const projection = projectScenario(stages, adjustments);
  const initial = stages[0].entryCount;

  function resetTransition() {
    if (selected) {
      const next = new Map(adjustments);
      next.delete(selected.stageOrder);
      setAdjustments(next);
    }
    setDraft(undefined);
  }

  return (
    <>
      <div className={styles.split}>
        <section className={styles.card}>
          <h2>Transition adjustments</h2>
          {selected ? (
            <form
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                if (baseline !== null && candidate !== null) {
                  const next = new Map(adjustments);
                  if (candidate === baseline) {
                    next.delete(selected.stageOrder);
                  } else {
                    next.set(selected.stageOrder, candidate);
                  }
                  setAdjustments(next);
                  setDraft(undefined);
                }
              }}
            >
              <div className={styles.controls}>
                <label>
                  Transition
                  <select
                    value={selected.stageOrder}
                    onChange={(event) => {
                      setSelectedOrder(Number(event.target.value));
                      setDraft(undefined);
                    }}
                  >
                    {transitions.map((stage) => (
                      <option key={stage.stageOrder} value={stage.stageOrder}>
                        {stage.previousStageName} → {stage.stageName}
                        {adjustments.has(stage.stageOrder) && ' (adjusted)'}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Rate slider
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={0.1}
                    disabled={baseline === null}
                    value={100 * (candidate ?? applied ?? baseline ?? 0)}
                    aria-valuetext={rateLabel(baseline === null ? null : 100 * (candidate ?? applied ?? baseline))}
                    onChange={(event) => setDraft(event.target.value)}
                  />
                </label>
                <label>
                  Scenario rate (%)
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="any"
                    value={draft ?? (applied === undefined ? '' : String(Number((100 * applied).toPrecision(15))))}
                    placeholder={baseline === null ? 'Unavailable' : formatPercent(100 * baseline, 2)}
                    disabled={baseline === null}
                    aria-invalid={invalid}
                    aria-describedby={invalid ? errorId : undefined}
                    onChange={(event) => setDraft(event.target.validity.badInput ? 'invalid' : event.target.value)}
                  />
                </label>
                <div className={styles.actions}>
                  <Button
                    type="submit"
                    size="sm"
                    className="unfold-primary"
                    disabled={candidate === null || baseline === null}
                  >
                    Apply rate
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={applied === undefined && draft === undefined}
                    onClick={resetTransition}
                  >
                    Reset transition
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={!adjustments.size && draft === undefined}
                    onClick={() => {
                      setAdjustments(new Map());
                      setDraft(undefined);
                    }}
                  >
                    Reset scenario
                  </Button>
                </div>
              </div>
              {invalid && (
                <p role="alert" id={errorId} className={styles.error}>
                  Enter a transition rate from 0 to 100%.
                </p>
              )}
              <p className={styles.notes} role="status">
                {baseline === null
                  ? 'Observed rate unavailable because no cases reached the preceding stage.'
                  : `Observed rate ${formatPercent(100 * baseline, 2)}. Applied scenario rate ${formatPercent(100 * (applied ?? baseline), 2)}.`}{' '}
                <strong>
                  {adjustments.size} {adjustments.size === 1 ? 'transition adjusted' : 'transitions adjusted'}.
                </strong>
              </p>
            </form>
          ) : (
            <p>This process has one stage and no transitions to adjust.</p>
          )}
        </section>
        <section className={styles.card} aria-label="Scenario completion metrics">
          <h2>End-to-end estimate</h2>
          <dl className={styles.metrics}>
            <div>
              <dt>Projected completion rate</dt>
              <dd className={styles.projection}>{rateLabel(projection.projectedRate)}</dd>
              <small>Actual completion rate {rateLabel(projection.actualRate)}</small>
            </div>
            <div>
              <dt>Expected completed cases</dt>
              <dd className={styles.projection} data-testid="scenario-completed">
                {countLabel(projection.projectedCompleted)}
              </dd>
              <small>Actual completed cases {countLabel(projection.actualCompleted)}</small>
            </div>
          </dl>
          <p className={styles.changes}>
            <span>
              <strong>{signed(projection.change, formatCount)}</strong> completed cases
            </span>
            <span>
              <strong>{signed(projection.percentagePoints, (value) => `${value.toFixed(2)} pp`)}</strong>{' '}
              percentage-point change
            </span>
            <span>
              <strong>{signed(projection.relativeChange, (value) => formatPercent(value, 2))}</strong> relative change
            </span>
          </p>
          <p className={styles.notes}>
            Scenario estimates assume that all other transition rates remain unchanged. These estimates are not causal
            predictions or guaranteed outcomes.
          </p>
        </section>
      </div>

      <section className={styles.card} aria-label="Observed and projected funnel">
        <h2>Stage counts</h2>
        <p className={styles.notes}>
          Both funnels use the initial cohort of {formatCount(initial)} cases as the bar scale.
        </p>
        <div className={styles.pair}>
          <strong data-stage-heading>Stage</strong>
          <strong>Observed baseline</strong>
          <strong className={styles.projection}>Scenario estimate</strong>
        </div>
        {stages.map(({ stageOrder, stageName, entryCount }, index) => (
          <div key={stageOrder} className={cx(styles.stage, styles.pair)} data-testid={`scenario-stage-${stageOrder}`}>
            <h3>{stageName}</h3>
            {[entryCount, projection.counts[index]].map((count, column) => (
              <div key={column} aria-label={column === 0 ? 'Observed count' : 'Projected count'}>
                <strong>{countLabel(count)}</strong>
                {count !== null && (
                  <div className={styles.track} aria-hidden="true">
                    <span
                      style={{
                        width: `${(100 * count) / initial}%`,
                        background: column === 0 ? 'var(--unfold-muted)' : 'var(--unfold-accent)',
                      }}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        ))}
        {projection.projectedCompleted === null && (
          <p role="status">
            Projection stops where a transition has no observed rate and the scenario sends cases to it.
          </p>
        )}
      </section>
    </>
  );
}
