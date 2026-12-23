import { PanelPlugin } from '@grafana/data';
import { DEFAULT_UNFOLD_OPTIONS, UnfoldOptions } from './types';
import { UnfoldPanel } from './components/UnfoldPanel';

export const plugin = new PanelPlugin<UnfoldOptions>(UnfoldPanel).setPanelOptions((builder) => {
  return builder
    .addSelect({
      path: 'mode',
      name: 'Panel mode',
      defaultValue: DEFAULT_UNFOLD_OPTIONS.mode,
      settings: {
        options: [
          { label: 'Sequential funnel', value: 'funnel' },
          { label: 'Purchase prediction', value: 'prediction' },
          { label: 'Scenario Lab', value: 'scenario' },
        ],
      },
    })
    .addColorPicker({
      path: 'accentColor',
      name: 'Accent color',
      description: 'Highlight color for funnel bars, stage badges, and completion metrics.',
      defaultValue: DEFAULT_UNFOLD_OPTIONS.accentColor,
    })
    .addSliderInput({
      path: 'dropoffWarningThreshold',
      name: 'Drop-off warning threshold',
      showIf: (options) => !options.mode || options.mode === 'funnel',
      description: 'Percentage threshold (%) above which stage transitions are flagged as warnings.',
      defaultValue: DEFAULT_UNFOLD_OPTIONS.dropoffWarningThreshold,
      settings: {
        min: 0,
        max: 100,
        step: 1,
      },
    })
    .addBooleanSwitch({
      path: 'showReliability',
      name: 'Show statistical reliability',
      description: 'Show 95% Wilson intervals for observed proportions.',
      defaultValue: DEFAULT_UNFOLD_OPTIONS.showReliability,
      showIf: (options) => options.mode !== 'prediction',
    })
    .addNumberInput({
      path: 'lowSampleSizeThreshold',
      name: 'Low sample size threshold',
      description: 'Flag observed denominators below this positive whole number.',
      defaultValue: DEFAULT_UNFOLD_OPTIONS.lowSampleSizeThreshold,
      settings: { min: 1, step: 1, integer: true },
      showIf: (options) => options.mode !== 'prediction' && options.showReliability !== false,
    });
});
