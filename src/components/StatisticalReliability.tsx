import React from 'react';
import { css } from '@emotion/css';
import { GrafanaTheme2 } from '@grafana/data';
import { Icon, Tooltip, useStyles2 } from '@grafana/ui';
import { ProcessOverview, StageAnalysis } from '../types';
import { formatCount, formatPercent } from '../utils/processAnalytics';
import { observedProportion } from '../utils/reliability';

const getStyles = (theme: GrafanaTheme2) => ({
  section: css`
    min-width: 0;
    overflow-wrap: anywhere;
    background: var(--unfold-surface);
    border-block: 1px solid var(--unfold-rule);
    padding: 8px 10px;
    summary {
      cursor: pointer;
      font-weight: 600;
    }
    p {
      margin: 8px 0;
      color: var(--unfold-muted);
      font-size: 11px;
    }
  `,
  row: css`
    border-top: 1px solid var(--unfold-rule);
    padding-block: 5px;
    h3 {
      font-size: 13px;
      margin: 0 0 4px;
    }
  `,
  measures: css`
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 5px 12px;
    margin: 0;
    @container unfold (max-width: 355px) {
      grid-template-columns: minmax(0, 1fr);
    }
    dt {
      font-size: 12px;
      color: var(--unfold-muted);
    }
    dd {
      margin: 0;
      font-variant-numeric: tabular-nums;
      font-size: 11px;
    }
  `,
  interval: css`
    display: block;
    position: relative;
    margin: 4px 3px;
    height: 8px;
    &::before {
      content: '';
      position: absolute;
      inset: 3px 0;
      background: var(--unfold-track);
    }
    span {
      position: absolute;
      top: 2px;
      height: 4px;
      background: var(--unfold-accent);
    }
    i {
      position: absolute;
      top: 1px;
      width: 6px;
      height: 6px;
      background: var(--unfold-ink);
      border-radius: 50%;
      transform: translateX(-50%);
    }
  `,
  help: css`
    background: transparent;
    color: inherit;
    border: none;
    padding: 0 4px;
    vertical-align: middle;
  `,
  warning: css`
    color: ${theme.colors.warning.text};
  `,
});

interface MeasureProps {
  label: string;
  successes: number;
  trials: number;
  threshold: number;
  explanation: string;
  styles: ReturnType<typeof getStyles>;
}

function ObservedMeasure({ label, successes, trials, threshold, explanation, styles }: MeasureProps) {
  const { estimate, interval, lowSample } = observedProportion(successes, trials, threshold);
  return (
    <div>
      <dt>
        {label}
        <Tooltip content={explanation}>
          <button type="button" aria-label={`About ${label.toLowerCase()}`} className={styles.help}>
            <Icon name="info-circle" />
          </button>
        </Tooltip>
      </dt>
      <dd>
        {formatCount(successes)} / {formatCount(trials)} ·{' '}
        {estimate === null ? 'Rate unavailable' : formatPercent(100 * estimate, 2)}
      </dd>
      <dd>
        {interval
          ? `95% CI ${formatPercent(100 * interval.lower, 2)}–${formatPercent(100 * interval.upper, 2)}`
          : trials === 0
            ? 'No observations in the denominator'
            : '95% CI requires whole-number case counts'}
        {interval && (
          <span className={styles.interval} aria-hidden="true">
            <span style={{ left: `${100 * interval.lower}%`, width: `${100 * (interval.upper - interval.lower)}%` }} />
            <i style={{ left: `${100 * interval.estimate}%` }} />
          </span>
        )}
      </dd>
      {lowSample && <dd className={styles.warning}>Low sample size (n &lt; {formatCount(threshold)})</dd>}
    </div>
  );
}

export function StatisticalReliability({
  overview,
  stages,
  threshold,
}: {
  overview: ProcessOverview;
  stages: StageAnalysis[];
  threshold: number;
}) {
  const styles = useStyles2(getStyles);
  return (
    <details className={styles.section}>
      <summary>Statistical reliability · Observed rates</summary>
      <p>
        On each 0–100% scale, the dot marks the observed rate and the band marks its 95% Wilson interval. Repeat
        sessions from the same user can violate the binomial independence assumption and make intervals too narrow. The
        low-sample flag uses the denominator as a heuristic.
      </p>
      <div className={styles.row}>
        <dl className={styles.measures}>
          <ObservedMeasure
            label="Overall completion"
            successes={overview.completedCases}
            trials={overview.totalEntries}
            explanation="Cases reaching the final sequential stage divided by cases entering the first stage."
            threshold={threshold}
            styles={styles}
          />
        </dl>
      </div>
      {stages.slice(1).map((stage) => {
        const trials = stage.previousEntryCount ?? 0;
        return (
          <div className={styles.row} key={stage.stageOrder}>
            <h3>
              {stage.previousStageName} → {stage.stageName}
            </h3>
            <dl className={styles.measures}>
              <ObservedMeasure
                label="Transition rate"
                successes={stage.entryCount}
                trials={trials}
                explanation="Cases reaching this stage divided by cases that reached the preceding stage."
                threshold={threshold}
                styles={styles}
              />
              <ObservedMeasure
                label="Stage drop-off rate"
                successes={stage.dropoffFromPrevCount}
                trials={trials}
                explanation="Cases that reached the preceding stage but did not reach this stage in sequence, divided by the preceding stage count."
                threshold={threshold}
                styles={styles}
              />
            </dl>
          </div>
        );
      })}
    </details>
  );
}
