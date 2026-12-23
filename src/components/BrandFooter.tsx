import React from 'react';
import { css } from '@emotion/css';

const footer = css`
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 3px 16px;
  padding: 7px var(--unfold-gutter);
  border-top: 1px solid var(--unfold-rule);
  background: var(--unfold-surface);
  font-size: 10px;
  color: var(--unfold-muted);
  flex-shrink: 0;
  @container unfold (max-height: 240px) {
    padding-block: 4px;
  }
  strong {
    color: var(--unfold-ink);
    font-weight: 600;
  }
`;

export function BrandFooter() {
  return (
    <footer className={footer} data-testid="unfold-footer">
      <strong>Developed by Dilara Işık</strong>
      <span>MIS 233 — Fall 2026</span>
    </footer>
  );
}
