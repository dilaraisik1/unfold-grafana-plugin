import React from 'react';
import { css } from '@emotion/css';
import { ProcessOverview } from '../types';
import { formatCount, formatPercent } from '../utils/processAnalytics';

const overviewLayout = css`
  background: var(--unfold-surface);
  border-block: 1px solid var(--unfold-rule);
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) repeat(3, minmax(0, 1fr));
  margin: 0;
  > div {
    padding: 8px 10px;
    min-width: 0;
  }
  > div + div {
    border-inline-start: 1px solid var(--unfold-rule);
  }
  dt {
    font-size: 11px;
    color: var(--unfold-muted);
  }
  dd {
    margin: 2px 0 0;
  }
  strong {
    display: block;
    font-size: 19px;
    font-weight: 700;
    line-height: 1.15;
  }
  small {
    display: block;
    color: var(--unfold-muted);
    font-size: 10px;
  }
  > div:first-child strong {
    font-size: 25px;
    color: var(--unfold-accent);
  }
  @container unfold (max-width: 470px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    > div:nth-child(n + 3) {
      border-top: 1px solid var(--unfold-rule);
    }
    > div:nth-child(3) {
      border-inline-start: 0;
    }
  }
`;

export function ProcessOverviewCards({
  overview,
  warningThreshold,
}: {
  overview: ProcessOverview;
  warningThreshold: number;
}) {
  const { totalEntries, completedCases, completionRate, overallDropoffRate, totalDropoffCount } = overview;
  return (
    <dl aria-label="Process Overview" className={overviewLayout} data-testid="unfold-overview">
      <div data-testid="kpi-completion-rate">
        <dt>Sequential completion</dt>
        <dd>
          <strong>{formatPercent(completionRate, completionRate > 0 && completionRate < 10 ? 2 : 1)}</strong>
        </dd>
      </div>
      <div data-testid="kpi-total-entries">
        <dt>Initial entries</dt>
        <dd>
          <strong>{formatCount(totalEntries)}</strong>
        </dd>
      </div>
      <div data-testid="kpi-completed-cases">
        <dt>Completed the sequence</dt>
        <dd>
          <strong>{formatCount(completedCases)}</strong>
        </dd>
      </div>
      <div data-testid="kpi-overall-dropoff">
        <dt>Sequential non-completion</dt>
        <dd>
          <strong style={{ color: overallDropoffRate >= warningThreshold ? 'var(--unfold-warning)' : undefined }}>
            {formatPercent(overallDropoffRate)}
          </strong>
          <small>
            {formatCount(totalDropoffCount)} of {formatCount(totalEntries)} entries
          </small>
        </dd>
      </div>
    </dl>
  );
}
