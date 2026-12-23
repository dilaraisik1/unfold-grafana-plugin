import React, { useState } from 'react';
import { css, cx } from '@emotion/css';
import { ProcessOverview, StageAnalysis } from '../types';
import { formatCount, formatPercent } from '../utils/processAnalytics';

const section = css`
  h2 {
    margin: 0;
    font-size: 16px;
    letter-spacing: -0.025em;
  }
`;
const summary = css`
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 4px 12px;
  align-items: baseline;
  margin-bottom: 6px;
  font-size: 11px;
  color: var(--unfold-muted);
`;
const rows = css`
  list-style: none;
  padding: 0;
  margin: 0;
  border-bottom: 1px solid var(--unfold-rule);
`;
const row = css`
  border-top: 1px solid var(--unfold-rule);
  padding: 6px 7px;
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr) minmax(0, 1.65fr);
  gap: 5px 12px;
  align-items: center;
  :hover,
  :focus {
    background: var(--unfold-surface);
  }
  @container unfold (max-width: 525px) {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  }
`;
const stage = css`
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: baseline;
  gap: 6px;
  span:first-child {
    font-size: 10px;
    color: var(--unfold-muted);
  }
  strong {
    font-size: 12px;
  }
`;
const reached = css`
  font-size: 11px;
  strong {
    color: var(--unfold-ink);
  }
  small {
    color: var(--unfold-muted);
    margin-inline-start: 5px;
  }
`;
const track = css`
  height: 4px;
  background: var(--unfold-track);
  display: block;
  margin-top: 3px;
  span {
    display: block;
    height: 100%;
    background: var(--unfold-funnel-bar, var(--unfold-accent));
  }
`;
const transition = css`
  min-width: 0;
  display: grid;
  gap: 1px;
  font-size: 10px;
  color: var(--unfold-muted);
  strong {
    color: var(--unfold-ink);
  }
  @container unfold (max-width: 525px) {
    grid-column: 1 / -1;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  }
`;
const rose = css`
  color: var(--unfold-rose);
  font-weight: 700;
`;
const warning = css`
  color: var(--unfold-warning);
  font-weight: 700;
`;
const bottleneck = css`
  --unfold-funnel-bar: var(--unfold-rose);
  box-shadow: inset 2px 0 var(--unfold-rose);
`;
const inspector = css`
  min-height: 2.4em;
  margin-top: 6px;
  font-size: 11px;
  color: var(--unfold-muted);
`;

export function DynamicFlowFunnel({
  stages,
  overview,
  warningThreshold,
}: {
  stages: StageAnalysis[];
  overview: ProcessOverview;
  warningThreshold: number;
}) {
  const [focused, setFocused] = useState<number>();
  const [hovered, setHovered] = useState<number>();
  const inspected = stages.find((stage) => stage.stageOrder === (hovered ?? focused));

  return (
    <section aria-label="Dynamic Flow Analysis" className={section} data-testid="unfold-funnel">
      <div className={summary}>
        <h2>Sequential funnel</h2>
        {overview.largestDropoffStageName && overview.largestDropoffRate !== null && (
          <span className={rose} data-testid="unfold-largest-dropoff-summary">
            Bottleneck · {overview.largestDropoffFromStageName} → {overview.largestDropoffStageName} (
            {formatPercent(overview.largestDropoffRate)})
          </span>
        )}
        {overview.warningStageCount > 0 ? (
          <span data-testid="unfold-warning-summary">
            {overview.warningStageCount} {overview.warningStageCount === 1 ? 'transition' : 'transitions'} at or above{' '}
            {warningThreshold.toFixed(0)}% drop-off
          </span>
        ) : (
          stages.length > 1 &&
          !overview.hasZeroIntermediateDenominator && (
            <span data-testid="unfold-threshold-ok-summary">
              All transitions within {warningThreshold.toFixed(0)}% threshold
            </span>
          )
        )}
      </div>
      <ol className={rows}>
        {stages.map((item) => {
          const { stageOrder, stageName, entryCount, shareOfTotal, previousEntryCount } = item;
          return (
            <li
              key={stageOrder}
              className={cx(row, item.isLargestDropoff && bottleneck)}
              tabIndex={0}
              aria-label={`Stage ${stageOrder} ${stageName}, ${formatCount(entryCount)} of ${formatCount(overview.totalEntries)} initial entries`}
              data-testid={`stage-row-${stageOrder}`}
              onMouseEnter={() => setHovered(stageOrder)}
              onMouseLeave={() => setHovered(undefined)}
              onFocus={() => setFocused(stageOrder)}
              onBlur={() => setFocused(undefined)}
            >
              <div className={stage}>
                <span>{String(stageOrder).padStart(2, '0')}</span>
                <strong>{stageName}</strong>
              </div>
              <div className={reached}>
                <strong>{formatCount(entryCount)}</strong>
                <small>{formatPercent(shareOfTotal, 2)} of entries</small>
                <span className={track} aria-hidden="true">
                  <span style={{ width: `${shareOfTotal}%` }} data-testid={`stage-bar-${stageOrder}`} />
                </span>
              </div>
              <div
                className={transition}
                data-testid={previousEntryCount === null ? undefined : `transition-to-${stageOrder}`}
              >
                {previousEntryCount === null ? (
                  'Initial cohort'
                ) : previousEntryCount === 0 ? (
                  <span>Transition and drop-off unavailable · 0 previous entries</span>
                ) : (
                  <>
                    <span>
                      <strong>{formatPercent(item.transitionRateFromPrev, 2)}</strong> advanced ·{' '}
                      {formatCount(entryCount)} / {formatCount(previousEntryCount)}
                    </span>
                    <span>
                      <strong>{formatPercent(item.dropoffRateFromPrev, 2)}</strong> drop-off ·{' '}
                      {formatCount(item.dropoffFromPrevCount)} / {formatCount(previousEntryCount)}
                    </span>
                  </>
                )}
                {item.isLargestDropoff && (
                  <span className={rose} data-testid="largest-dropoff-badge">
                    Largest drop-off
                  </span>
                )}
                {item.exceedsWarningThreshold && (
                  <span className={warning} data-testid="warning-threshold-badge">
                    Drop-off warning
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      <div className={inspector} data-testid="unfold-stage-inspector">
        {inspected ? (
          <>
            Inspecting <strong>{inspected.stageName}</strong> (Stage {inspected.stageOrder}) ·{' '}
            {formatPercent(inspected.shareOfTotal)} of initial entries ·{' '}
            {formatPercent(inspected.cumulativeDropoffRate)} cumulative drop-off
          </>
        ) : (
          'Bars share the initial cohort scale. Drop-off measures sequential non-completion.'
        )}
      </div>
    </section>
  );
}
