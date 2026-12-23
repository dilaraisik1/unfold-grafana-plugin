import { StageAnalysis } from '../types';

export function baselineProbability(stage: StageAnalysis): number | null {
  return stage.previousEntryCount ? stage.entryCount / stage.previousEntryCount : null;
}

export function parseScenarioRate(input: string): number | null {
  const percent = Number(input);
  return input.trim() && Number.isFinite(percent) && percent >= 0 && percent <= 100 ? percent / 100 : null;
}

export function projectScenario(stages: StageAnalysis[], adjustments: ReadonlyMap<number, number>) {
  const initial = stages[0]?.entryCount ?? 0;
  const actualCompleted = stages.at(-1)?.entryCount ?? 0;
  const counts: Array<number | null> = [];
  for (const [index, stage] of stages.entries()) {
    if (index === 0) {
      counts.push(initial);
      continue;
    }

    const baseline = baselineProbability(stage);
    const adjustment = adjustments.get(stage.stageOrder);
    if (
      adjustment !== undefined &&
      (baseline === null || !Number.isFinite(adjustment) || adjustment < 0 || adjustment > 1)
    ) {
      throw new RangeError('Adjustments require an observed baseline and a probability between 0 and 1.');
    }

    const previous = counts[index - 1];
    const rate = adjustment ?? baseline;
    if (previous === 0 || rate === 0) {
      counts.push(0);
    } else if (previous === null || rate === null) {
      counts.push(null);
    } else if (rate === baseline && previous === stage.previousEntryCount) {
      // Retain the exact observed count on an unchanged path.
      counts.push(stage.entryCount);
    } else {
      counts.push(previous * rate);
    }
  }

  const projectedCompleted = counts.at(-1) ?? null;
  const change = projectedCompleted === null ? null : projectedCompleted - actualCompleted;
  return {
    counts,
    actualCompleted,
    projectedCompleted,
    actualRate: initial > 0 ? (100 * actualCompleted) / initial : null,
    projectedRate: initial > 0 && projectedCompleted !== null ? (100 * projectedCompleted) / initial : null,
    change,
    percentagePoints: initial > 0 && change !== null ? (100 * change) / initial : null,
    relativeChange: actualCompleted > 0 && change !== null ? (100 * change) / actualCompleted : null,
  };
}
