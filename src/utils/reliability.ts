import { DEFAULT_UNFOLD_OPTIONS } from '../types';

const Z_95 = 1.959963984540054;

export function lowSampleThreshold(value: unknown): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1
    ? value
    : DEFAULT_UNFOLD_OPTIONS.lowSampleSizeThreshold;
}

export function wilson95(successes: number, trials: number) {
  if (
    !Number.isSafeInteger(successes) ||
    !Number.isSafeInteger(trials) ||
    trials <= 0 ||
    successes < 0 ||
    successes > trials
  ) {
    return null;
  }
  const estimate = successes / trials;
  const zSquared = Z_95 ** 2;
  const denominator = 1 + zSquared / trials;
  const center = (estimate + zSquared / (2 * trials)) / denominator;
  const radius = (Z_95 / denominator) * Math.sqrt((estimate * (1 - estimate)) / trials + zSquared / (4 * trials ** 2));
  return {
    estimate,
    lower: successes === 0 ? 0 : Math.max(0, center - radius),
    upper: successes === trials ? 1 : Math.min(1, center + radius),
  };
}

export function observedProportion(successes: number, trials: number, threshold: number) {
  return {
    estimate: trials > 0 ? successes / trials : null,
    interval: wilson95(successes, trials),
    lowSample: Number.isSafeInteger(trials) && trials > 0 && trials < threshold,
  };
}
