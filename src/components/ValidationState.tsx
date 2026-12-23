import React, { ReactNode } from 'react';
import { css } from '@emotion/css';
import { ProcessValidationError } from '../types';

const notice = css`
  border-top: 1px solid var(--unfold-rule);
  border-left: 3px solid var(--unfold-accent);
  background: var(--unfold-surface);
  padding: 14px;
  &[role='alert'] {
    border-left-color: var(--unfold-error);
  }
  h2 {
    margin: 0 0 4px;
    font-size: 15px;
  }
  p,
  ul {
    margin: 0 0 5px;
  }
  ul {
    padding-inline-start: 18px;
  }
  code {
    overflow-wrap: anywhere;
    color: var(--unfold-muted);
  }
`;

export function PanelNotice({
  title,
  children,
  tone = 'info',
}: {
  title: string;
  children?: ReactNode;
  tone?: 'info' | 'error';
}) {
  return (
    <section className={notice} role={tone === 'error' ? 'alert' : 'status'}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

export function ValidationState({ error }: { error: ProcessValidationError }) {
  return (
    <div data-testid="unfold-validation-state">
      <PanelNotice title={error.title} tone={error.code === 'EMPTY_DATA' ? 'info' : 'error'}>
        <p>{error.message}</p>
        {!!error.details?.length && (
          <ul>
            {error.details.map((detail) => (
              <li key={detail}>{detail}</li>
            ))}
          </ul>
        )}
        {(error.code === 'EMPTY_DATA' || error.code === 'MISSING_FIELDS') && (
          <code>stage_order (number), stage_name (string), entry_count (number)</code>
        )}
      </PanelNotice>
    </div>
  );
}
