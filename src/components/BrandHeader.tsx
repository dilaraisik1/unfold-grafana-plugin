import React from 'react';
import { css } from '@emotion/css';

interface BrandHeaderProps {
  warningThreshold?: number;
  stageCount?: number;
}

const header = css`
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px 16px;
  padding: 10px var(--unfold-gutter);
  border-bottom: 1px solid var(--unfold-rule);
  background: var(--unfold-surface);
  flex-shrink: 0;
  @container unfold (max-height: 240px) {
    padding-block: 5px;
  }
`;
const brand = css`
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 9px;
  h1 {
    font-size: 23px;
    font-weight: 800;
    letter-spacing: -0.065em;
    line-height: 1;
    margin: 0;
  }
  p {
    margin: 3px 0 0;
    font-size: 10px;
    letter-spacing: 0.025em;
    color: var(--unfold-muted);
  }
  @container unfold (min-width: 280px) {
    p {
      white-space: nowrap;
    }
  }
`;
const meta = css`
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  color: var(--unfold-muted);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  @container unfold (max-width: 330px) {
    padding-left: 41px;
  }
`;

export function BrandHeader({ warningThreshold, stageCount }: BrandHeaderProps) {
  return (
    <header className={header} data-testid="unfold-header">
      <div className={brand}>
        <span className="unfold-brand-mark" aria-hidden="true" />
        <div>
          <h1 aria-label="unfold.">
            unfold<span style={{ color: 'var(--unfold-accent)' }}>.</span>
          </h1>
          <p>Predictive Process Intelligence</p>
        </div>
      </div>
      {(stageCount !== undefined || warningThreshold !== undefined) && (
        <div className={meta}>
          {stageCount !== undefined && (
            <span data-testid="unfold-stage-count-badge">
              {stageCount} {stageCount === 1 ? 'stage' : 'stages'}
            </span>
          )}
          {warningThreshold !== undefined && (
            <span data-testid="unfold-threshold-badge">Drop-off alert ≥ {warningThreshold.toFixed(0)}%</span>
          )}
        </div>
      )}
    </header>
  );
}
