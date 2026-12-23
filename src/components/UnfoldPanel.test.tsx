import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { createDataFrame, createTheme, FieldType, LoadingState, PanelProps } from '@grafana/data';
import { ThemeContext } from '@grafana/ui';
import { UnfoldPanel } from './UnfoldPanel';
import { UnfoldOptions } from '../types';
import { FEATURES } from '../ml/sessionData';

function buildPanelProps(overrides: Partial<PanelProps<UnfoldOptions>> = {}): PanelProps<UnfoldOptions> {
  const defaultFrame = createDataFrame({
    fields: [
      { name: 'stage_order', type: FieldType.number, values: [2, 1, 3] },
      { name: 'stage_name', type: FieldType.string, values: ['Review', 'Submitted', 'Approved'] },
      { name: 'entry_count', type: FieldType.number, values: [700, 1000, 630] },
    ],
  });

  return {
    id: 1,
    data: {
      state: LoadingState.Done,
      series: [defaultFrame],
      timeRange: {} as PanelProps['data']['timeRange'],
    },
    timeRange: {} as PanelProps['timeRange'],
    timeZone: 'UTC',
    options: {
      accentColor: '#a3e635',
      dropoffWarningThreshold: 25,
    },
    transparent: false,
    width: 800,
    height: 600,
    fieldConfig: { defaults: {}, overrides: [] },
    renderCounter: 0,
    title: 'Unfold',
    eventBus: {
      subscribe: jest.fn(),
      publish: jest.fn(),
      getStream: jest.fn(),
      newScopedBus: jest.fn(),
      removeAllListeners: jest.fn(),
    } as unknown as PanelProps['eventBus'],
    replaceVariables: (v: string) => v,
    onOptionsChange: jest.fn(),
    onFieldConfigChange: jest.fn(),
    onChangeTimeRange: jest.fn(),
    ...overrides,
  };
}

function renderWithTheme(props: PanelProps<UnfoldOptions>, mode: 'dark' | 'light' = 'dark') {
  const theme = createTheme({ colors: { mode } });
  return render(
    <ThemeContext.Provider value={theme}>
      <UnfoldPanel {...props} />
    </ThemeContext.Provider>
  );
}

describe('UnfoldPanel', () => {
  it('trains in prediction mode and scores interactive features from a session table', async () => {
    const labels = Array.from({ length: 100 }, (_, i) => Number(i % 5 === 0));
    const props = buildPanelProps();
    props.options.mode = 'prediction';
    props.data.series = [
      createDataFrame({
        fields: [
          { name: 'case_id', values: labels.map((_, i) => `case-${i}`) },
          { name: 'user_id', values: labels.map((_, i) => `user-${i}`) },
          { name: 'cohort_started_at_us', values: labels.map((_, i) => i * 12 * 3_600_000_000) },
          { name: 'target_subsequent_purchase', values: labels },
          ...FEATURES.map(({ field }, i) => ({
            name: field,
            values: labels.map((label) => [1, label, 0, 0, 2 + label, 1 + label][i]),
          })),
        ],
      }),
    ];
    renderWithTheme(props);

    expect(screen.queryByTestId('unfold-funnel')).not.toBeInTheDocument();
    expect(screen.queryByText(/statistical reliability/i)).not.toBeInTheDocument();
    expect(screen.getByText('Developed by Dilara Işık')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Train Model' }));
    expect(await screen.findByText('Model trained')).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Held-out model and baseline metrics' })).toBeInTheDocument();
    const curve = screen.getByRole('img', { name: 'Held-out precision by recall with constant baseline' });
    fireEvent.keyDown(curve, { key: 'End' });
    expect(screen.getByText(/Recall 100.00% · Precision 20.00%/)).toBeInTheDocument();
    const output = screen.getByLabelText('Estimated purchase probability');
    const before = output.textContent;
    fireEvent.change(screen.getByLabelText('Total observed events'), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText('Product views'), { target: { value: '1' } });
    expect(output.textContent).not.toBe(before);
    fireEvent.change(screen.getByLabelText('Total observed events'), { target: { value: '1' } });
    expect(screen.queryByLabelText('Estimated purchase probability')).not.toBeInTheDocument();
    expect(screen.getByText(/total observed events must cover/i)).toBeInTheDocument();
  });

  it('applies multiple scenario adjustments and resets one transition or the entire scenario', () => {
    const props = buildPanelProps();
    props.options.mode = 'scenario';
    renderWithTheme(props, 'light');
    const completion = screen.getByTestId('scenario-completed');
    const rate = screen.getByLabelText('Scenario rate (%)');
    const apply = screen.getByRole('button', { name: 'Apply rate' });
    const transition = screen.getByLabelText('Transition');
    expect(completion).toHaveTextContent('630');

    fireEvent.change(rate, { target: { value: '101' } });
    expect(apply).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent('0 to 100%');
    expect(completion).toHaveTextContent('630');
    fireEvent.change(rate, { target: { value: '80' } });
    fireEvent.click(apply);
    expect(completion).toHaveTextContent('720');

    fireEvent.change(transition, { target: { value: '3' } });
    fireEvent.change(rate, { target: { value: '75' } });
    fireEvent.click(apply);
    expect(completion).toHaveTextContent('600');
    expect(within(screen.getByTestId('scenario-stage-2')).getByLabelText('Observed count')).toHaveTextContent('700');

    fireEvent.click(screen.getByRole('button', { name: 'Reset transition' }));
    expect(completion).toHaveTextContent('720');
    fireEvent.click(screen.getByRole('button', { name: 'Reset scenario' }));
    expect(completion).toHaveTextContent('630');
    fireEvent.change(transition, { target: { value: '2' } });
    fireEvent.change(screen.getByRole('slider', { name: 'Rate slider' }), { target: { value: '80' } });
    expect(rate).toHaveValue(80);
    fireEvent.click(apply);
    expect(completion).toHaveTextContent('720');
    expect(screen.getByText('Developed by Dilara Işık')).toBeInTheDocument();
  });

  it('exposes reliability for observed funnel counts with configurable low-sample warnings', () => {
    const props = buildPanelProps();
    props.options.lowSampleSizeThreshold = 800;
    renderWithTheme(props);
    fireEvent.click(screen.getByText('Statistical reliability · Observed rates'));
    expect(screen.getByText('630 / 1,000 · 63.00%')).toBeVisible();
    expect(screen.getByText('630 / 700 · 90.00%')).toBeVisible();
    expect(screen.getByText('70 / 700 · 10.00%')).toBeVisible();
    expect(screen.getAllByText(/low sample size \(n < 800\)/i)).toHaveLength(2);
  });

  it('shows unobserved intermediate rates and refuses to project newly arriving cases through them', () => {
    const props = buildPanelProps();
    props.options.mode = 'scenario';
    props.data.series[0].fields[2].values = [0, 1000, 0];
    renderWithTheme(props);
    expect(screen.getByTestId('scenario-completed')).toHaveTextContent('0');
    fireEvent.change(screen.getByLabelText('Scenario rate (%)'), { target: { value: '50' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply rate' }));
    expect(screen.getByTestId('scenario-completed')).toHaveTextContent('Unavailable');
    expect(screen.getByText(/projection stops/i)).toBeVisible();
    fireEvent.change(screen.getByLabelText('Transition'), { target: { value: '3' } });
    expect(screen.getByLabelText('Scenario rate (%)')).toBeDisabled();
    fireEvent.click(screen.getByText('Statistical reliability · Observed rates'));
    expect(screen.getAllByText('0 / 0 · Rate unavailable')).toHaveLength(2);
  });

  it('renders unfold. branding, KPI cards, sorted stages, and largest drop-off highlight', () => {
    renderWithTheme(buildPanelProps());

    expect(screen.getByRole('heading', { name: 'unfold.' })).toHaveTextContent('unfold.');
    expect(screen.getByText('Predictive Process Intelligence')).toBeInTheDocument();
    expect(screen.getByText('Developed by Dilara Işık')).toBeInTheDocument();
    expect(screen.getByText('MIS 233 — Fall 2026')).toBeInTheDocument();

    expect(screen.getByTestId('kpi-total-entries')).toHaveTextContent('1,000');
    expect(screen.getByTestId('kpi-completed-cases')).toHaveTextContent('630');
    expect(screen.getByTestId('kpi-completion-rate')).toHaveTextContent('63.0%');
    expect(screen.getByTestId('kpi-overall-dropoff')).toHaveTextContent('37.0%');

    expect(screen.getByTestId('stage-row-1')).toHaveTextContent('Submitted');
    expect(screen.getByTestId('stage-row-2')).toHaveTextContent('Review');
    expect(screen.getByTestId('stage-row-3')).toHaveTextContent('Approved');

    expect(screen.getByTestId('largest-dropoff-badge')).toBeInTheDocument();
    expect(screen.getByTestId('unfold-largest-dropoff-summary')).toHaveTextContent('Submitted → Review (30.0%)');
  });

  it('applies accentColor and dropoffWarningThreshold panel options to the rendered panel', () => {
    const props = buildPanelProps({
      options: {
        accentColor: '#38bdf8',
        dropoffWarningThreshold: 40,
      },
    });
    renderWithTheme(props, 'light');

    expect(screen.getByTestId('unfold-panel')).toHaveAttribute('data-accent-color', '#38bdf8');
    expect(screen.getByTestId('unfold-threshold-badge')).toHaveTextContent('40%');
    expect(screen.getByTestId('unfold-threshold-ok-summary')).toHaveTextContent('All transitions within 40% threshold');
    expect(screen.queryByTestId('warning-threshold-badge')).not.toBeInTheDocument();
  });

  it('updates stage inspector details on hover and keeps branding visible on validation errors', () => {
    const { unmount } = renderWithTheme(buildPanelProps());

    fireEvent.mouseEnter(screen.getByTestId('stage-row-2'));
    expect(screen.getByTestId('unfold-stage-inspector')).toHaveTextContent('Inspecting Review (Stage 2)');
    expect(screen.getByTestId('unfold-stage-inspector')).toHaveTextContent('70.0%');
    fireEvent.mouseLeave(screen.getByTestId('stage-row-2'));
    unmount();

    const emptyProps = buildPanelProps({
      data: {
        state: LoadingState.Done,
        series: [],
        timeRange: {} as PanelProps['data']['timeRange'],
      },
    });
    renderWithTheme(emptyProps);

    expect(screen.getByTestId('unfold-validation-state')).toHaveTextContent('No Process Data Available');
    expect(screen.getByText('Developed by Dilara Işık')).toBeInTheDocument();
  });

  it('distinguishes loading, query errors and an empty response in a compact panel', () => {
    const props = buildPanelProps({ width: 300, height: 200 });
    props.data.series = [];
    props.data.state = LoadingState.Loading;
    const { unmount } = renderWithTheme(props);
    expect(screen.getByRole('status')).toHaveTextContent('Loading observed stage counts');
    expect(screen.getByText('Developed by Dilara Işık')).toBeVisible();
    unmount();
    props.data.state = LoadingState.Error;
    renderWithTheme(props);
    expect(screen.getByRole('alert')).toHaveTextContent('Stage query failed');
  });
});
