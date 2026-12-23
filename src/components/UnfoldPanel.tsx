import React, { CSSProperties, useMemo } from 'react';
import { css } from '@emotion/css';
import { GrafanaTheme2, LoadingState, PanelProps } from '@grafana/data';
import { useStyles2, useTheme2 } from '@grafana/ui';
import { DEFAULT_UNFOLD_OPTIONS, UnfoldOptions } from '../types';
import { analyzeProcessDataFrames, clampThreshold } from '../utils/processAnalytics';
import { getReadableAccentForText } from '../utils/color';
import { lowSampleThreshold } from '../utils/reliability';
import { BrandFooter } from './BrandFooter';
import { BrandHeader } from './BrandHeader';
import { DynamicFlowFunnel } from './DynamicFlowFunnel';
import { ProcessOverviewCards } from './ProcessOverviewCards';
import { PredictionPanel } from './PredictionPanel';
import { ScenarioLab } from './ScenarioLab';
import { StatisticalReliability } from './StatisticalReliability';
import { PanelNotice, ValidationState } from './ValidationState';
import './unfold.css';

interface Props extends PanelProps<UnfoldOptions> {}

const getStyles = (theme: GrafanaTheme2) => {
  return {
    root: css`
      --unfold-bg: ${theme.isDark ? '#131619' : theme.colors.background.primary};
      --unfold-surface: ${theme.isDark ? '#191d20' : theme.colors.background.secondary};
      --unfold-ink: ${theme.isDark ? '#e5e7eb' : '#20262b'};
      --unfold-muted: ${theme.isDark ? '#acb6bd' : '#505c65'};
      --unfold-rule: ${theme.isDark ? '#363e44' : '#cfd7db'};
      --unfold-track: ${theme.isDark ? '#31393e' : '#dce3e7'};
      --unfold-rose: ${theme.isDark ? '#dd7896' : '#983755'};
      --unfold-warning: ${theme.colors.warning.text};
      --unfold-error: ${theme.colors.error.text};
      --unfold-gutter: 14px;
      container: unfold / size;
      display: flex;
      flex-direction: column;
      font-family: 'Unfold Jakarta', ${theme.typography.fontFamily};
      font-variant-numeric: tabular-nums;
      background: var(--unfold-bg);
      color: var(--unfold-ink);
      overflow: hidden;
      :focus-visible {
        outline: 2px solid var(--unfold-accent);
        outline-offset: 2px;
      }
      .unfold-primary:not(:disabled) {
        background: var(--unfold-accent);
        border-color: var(--unfold-accent);
        color: var(--unfold-bg);
      }
      .unfold-primary:not(:disabled):hover {
        box-shadow: inset 0 0 0 1px var(--unfold-bg);
      }
    `,
    body: css`
      flex: 1 1 auto;
      min-height: 0;
      overflow-y: auto;
      padding: var(--unfold-gutter);
      overflow-wrap: anywhere;
      display: flex;
      flex-direction: column;
      gap: 14px;
      @container unfold (max-width: 360px) {
        --unfold-gutter: 9px;
        gap: 10px;
      }
    `,
  };
};

export const UnfoldPanel: React.FC<Props> = ({ options, data, width, height }) => {
  const theme = useTheme2();
  const styles = useStyles2(getStyles);

  const warningThreshold = clampThreshold(options?.dropoffWarningThreshold);
  const rawAccent = options?.accentColor?.trim() || DEFAULT_UNFOLD_OPTIONS.accentColor;
  const resolvedAccent = theme.visualization.getColorByName(rawAccent);
  const predictionMode = options?.mode === 'prediction';
  const scenarioMode = options?.mode === 'scenario';
  const showReliability = options?.showReliability ?? DEFAULT_UNFOLD_OPTIONS.showReliability;

  const analysis = useMemo(
    () => (predictionMode ? undefined : analyzeProcessDataFrames(data.series, warningThreshold)),
    [data.series, warningThreshold, predictionMode]
  );

  return (
    <div
      className={styles.root}
      style={
        {
          width,
          height,
          '--unfold-accent': getReadableAccentForText(resolvedAccent, theme.isDark),
        } as CSSProperties
      }
      data-testid="unfold-panel"
      data-accent-color={resolvedAccent}
    >
      <BrandHeader
        warningThreshold={predictionMode || scenarioMode ? undefined : warningThreshold}
        stageCount={analysis?.ok ? analysis.overview.stageCount : undefined}
      />

      <main className={styles.body}>
        {!analysis ? (
          <PredictionPanel data={data} />
        ) : data.state === LoadingState.Error ? (
          <PanelNotice title="Stage query failed" tone="error">
            Check the data source and stage query.
          </PanelNotice>
        ) : (data.state === LoadingState.Loading || data.state === LoadingState.NotStarted) && !analysis.ok ? (
          <PanelNotice title="Loading observed stage counts" />
        ) : analysis.ok ? (
          <>
            {scenarioMode ? (
              <ScenarioLab
                key={JSON.stringify(
                  analysis.stages.map(({ stageOrder, stageName, entryCount }) => [stageOrder, stageName, entryCount])
                )}
                stages={analysis.stages}
              />
            ) : (
              <>
                <ProcessOverviewCards overview={analysis.overview} warningThreshold={warningThreshold} />
                <DynamicFlowFunnel
                  stages={analysis.stages}
                  overview={analysis.overview}
                  warningThreshold={warningThreshold}
                />
              </>
            )}
            {showReliability && (
              <StatisticalReliability
                overview={analysis.overview}
                stages={analysis.stages}
                threshold={lowSampleThreshold(options?.lowSampleSizeThreshold)}
              />
            )}
          </>
        ) : (
          <ValidationState error={analysis.error} />
        )}
      </main>

      <BrandFooter />
    </div>
  );
};
