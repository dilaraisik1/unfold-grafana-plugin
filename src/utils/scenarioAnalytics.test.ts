import { createDataFrame } from '@grafana/data';
import { analyzeProcessDataFrames } from './processAnalytics';
import { baselineProbability, parseScenarioRate, projectScenario } from './scenarioAnalytics';

function stagesFor(counts: number[]) {
  const result = analyzeProcessDataFrames([
    createDataFrame({
      fields: [
        { name: 'stage_order', values: counts.map((_, index) => 2 * index + 1) },
        { name: 'stage_name', values: counts.map((_, index) => `Stage ${index + 1}`) },
        { name: 'entry_count', values: counts },
      ],
    }),
  ]);
  if (!result.ok) {
    throw new Error(result.error.message);
  }
  return result.stages;
}

describe('Scenario Lab projections', () => {
  it('reproduces the observed GA4 baseline exactly using conditional transition rates', () => {
    const actual = [10000, 2122, 648, 226, 122];
    const stages = stagesFor(actual);
    expect(stages.map(baselineProbability)).toEqual([null, 2122 / 10000, 648 / 2122, 226 / 648, 122 / 226]);
    expect(projectScenario(stages, new Map())).toEqual({
      counts: actual,
      actualCompleted: 122,
      projectedCompleted: 122,
      actualRate: 1.22,
      projectedRate: 1.22,
      change: 0,
      percentagePoints: 0,
      relativeChange: 0,
    });
  });

  it('changes one transition and propagates unrounded counts through the observed downstream rates', () => {
    const result = projectScenario(stagesFor([100, 30, 10, 7]), new Map([[3, 0.42]]));
    expect(result.counts.slice(0, 3)).toEqual([100, 42, 14]);
    expect(result.counts[3]).toBeCloseTo(9.8);
    expect(result.change).toBeCloseTo(2.8);
    expect(result.percentagePoints).toBeCloseTo(2.8);
    expect(result.relativeChange).toBeCloseTo(40);
  });

  it('applies multiple rates independently and supports a single stage or a longer sequence', () => {
    expect(
      projectScenario(
        stagesFor([100, 50, 25, 10, 5, 1]),
        new Map([
          [3, 0.8],
          [7, 0.75],
        ])
      ).counts
    ).toEqual([100, 80, 40, 30, 15, 3]);
    expect(projectScenario(stagesFor([100]), new Map())).toMatchObject({
      counts: [100],
      actualRate: 100,
      projectedRate: 100,
    });
  });

  it('preserves observed zero flows and stops projecting where a new flow has no baseline rate', () => {
    const stages = stagesFor([100, 0, 0, 0]);
    expect(baselineProbability(stages[1])).toBe(0);
    expect(baselineProbability(stages[2])).toBeNull();
    expect(projectScenario(stages, new Map())).toMatchObject({ counts: [100, 0, 0, 0], relativeChange: null });
    expect(projectScenario(stages, new Map([[3, 0.5]]))).toMatchObject({
      counts: [100, 50, null, null],
      projectedCompleted: null,
      projectedRate: null,
      change: null,
    });
    expect(() => projectScenario(stages, new Map([[5, 0.5]]))).toThrow(RangeError);
  });

  it('rejects invalid rates and permits both boundary rates', () => {
    for (const invalid of ['', ' ', '-0.1', '100.01', 'abc', 'Infinity']) {
      expect(parseScenarioRate(invalid)).toBeNull();
    }
    expect(parseScenarioRate('0')).toBe(0);
    expect(parseScenarioRate('100')).toBe(1);
    expect(parseScenarioRate('25.125')).toBe(0.25125);
    expect(() => projectScenario(stagesFor([100, 30]), new Map([[3, NaN]]))).toThrow(RangeError);
    expect(() => projectScenario(stagesFor([100, 30]), new Map([[3, 1.01]]))).toThrow(RangeError);
  });
});
