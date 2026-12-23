import { lowSampleThreshold, observedProportion, wilson95 } from './reliability';

describe('95% Wilson interval', () => {
  it('agrees with reference bounds and preserves the observed estimate', () => {
    const interval = wilson95(20, 100)!;
    expect(interval.estimate).toBe(0.2);
    expect(interval.lower).toBeCloseTo(0.13337, 5);
    expect(interval.upper).toBeCloseTo(0.28883, 5);
    expect(wilson95(80, 100)?.lower).toBeCloseTo(1 - interval.upper, 12);
    expect(wilson95(80, 100)?.upper).toBeCloseTo(1 - interval.lower, 12);
  });

  it('has valid bounds at zero and full observed success', () => {
    const none = wilson95(0, 10)!;
    const all = wilson95(10, 10)!;
    expect(none.lower).toBe(0);
    expect(none.upper).toBeCloseTo(0.27753, 5);
    expect(all.lower).toBeCloseTo(0.72247, 5);
    expect(all.upper).toBe(1);
  });

  it('withholds intervals for zero denominators and non-binomial counts', () => {
    expect(observedProportion(0, 0, 30)).toEqual({ estimate: null, interval: null, lowSample: false });
    expect(wilson95(1, 0)).toBeNull();
    expect(wilson95(11, 10)).toBeNull();
    expect(wilson95(0.5, 10)).toBeNull();
    expect(wilson95(0, 10.5)).toBeNull();
  });

  it('uses a configurable, strict denominator threshold', () => {
    expect(observedProportion(5, 29, 30).lowSample).toBe(true);
    expect(observedProportion(5, 30, 30).lowSample).toBe(false);
    expect(observedProportion(1, 50, 30).lowSample).toBe(false);
    expect(lowSampleThreshold(100)).toBe(100);
    expect(lowSampleThreshold(0)).toBe(30);
    expect(lowSampleThreshold(10.5)).toBe(30);
  });
});
