import type { DataFrame } from '@grafana/data';

export const FEATURES = [
  { field: 'page_view_count', label: 'Page views' },
  { field: 'product_view_count', label: 'Product views' },
  { field: 'add_to_cart_count', label: 'Add-to-cart events' },
  { field: 'checkout_event_count', label: 'Checkout events' },
  { field: 'total_event_count', label: 'Total observed events' },
  { field: 'highest_sequential_stage', label: 'Highest sequential stage' },
] as const;

export const STAGES = ['None', 'Session start', 'Product view', 'Add to cart', 'Checkout'];

const METADATA = ['case_id', 'user_id', 'cohort_started_at_us', 'target_subsequent_purchase'];

export interface Session {
  caseId: string;
  userId: string;
  startedAtUs: number;
  target: 0 | 1;
  features: number[];
}

export function validateFeatures(features: number[]): string | undefined {
  if (
    features.length !== FEATURES.length ||
    features.some((value) => !Number.isSafeInteger(value) || value < 0 || value > 2147483647)
  ) {
    return 'Enter a valid non-negative whole number for each feature.';
  }
  const [page, product, cart, checkout, total, stage] = features;
  if (
    stage >= STAGES.length ||
    (stage >= 2 && product === 0) ||
    (stage >= 3 && cart === 0) ||
    (stage >= 4 && checkout === 0)
  ) {
    return 'The selected stage requires the corresponding product view, cart, and checkout events.';
  }
  if (total < page + product + cart + checkout + 1) {
    return 'Total observed events must cover the listed counts and the session-start event.';
  }
  return undefined;
}

export function parseSessionFrames(frames: DataFrame[]): Session[] {
  const required = [...METADATA, ...FEATURES.map(({ field }) => field)];
  const sessions: Session[] = [];
  const seen = new Set<string>();
  let found = false;
  for (const frame of frames) {
    const columns = new Map(frame.fields.map(({ name, values }) => [name, values]));
    if (!required.every((name) => columns.has(name))) {
      continue;
    }
    found = true;
    const [cases, users, times, targets, ...featureColumns] = required.map((name) => columns.get(name)!);
    if (required.some((name) => columns.get(name)!.length !== frame.length)) {
      throw new Error('The session query returned columns of different lengths.');
    }
    for (let i = 0; i < frame.length; i++) {
      const caseId: unknown = cases[i];
      const userId: unknown = users[i];
      const startedAtUs: unknown = times[i];
      const target: unknown = targets[i];
      const features = featureColumns.map((values) => values[i]);
      if (
        typeof caseId !== 'string' ||
        !caseId.trim() ||
        typeof userId !== 'string' ||
        !userId.trim() ||
        typeof startedAtUs !== 'number' ||
        !Number.isSafeInteger(startedAtUs) ||
        (target !== 0 && target !== 1) ||
        validateFeatures(features)
      ) {
        throw new Error(
          `Invalid session query data at row ${i + 1}. Check the IDs, timestamp, label and feature counts.`
        );
      }
      if (seen.has(caseId)) {
        throw new Error('The session query returned duplicate case IDs. Return one row per eligible session.');
      }
      seen.add(caseId);
      sessions.push({ caseId, userId, startedAtUs, target, features });
    }
  }
  if (!found) {
    throw new Error('No session-level DataFrame was returned. Use the Predictive Intelligence PostgreSQL table query.');
  }
  if (!sessions.length) {
    throw new Error('The selected time range contains no eligible sessions.');
  }
  return sessions;
}

const SECOND_US = 1_000_000;
const OBSERVATION_US = 24 * 60 * 60 * SECOND_US;

export function splitSessions(sessions: Session[]) {
  const ordered = [...sessions].sort((a, b) => {
    const time = a.startedAtUs - b.startedAtUs;
    return time || (a.caseId < b.caseId ? -1 : Number(a.caseId > b.caseId));
  });
  const target = ordered.length * 0.7;
  let boundary = 0;
  for (let i = 1; i < ordered.length; i++) {
    if (
      ordered[i - 1].startedAtUs !== ordered[i].startedAtUs &&
      (boundary === 0 || Math.abs(i - target) < Math.abs(boundary - target))
    ) {
      boundary = i;
    }
  }
  if (boundary === 0) {
    throw new Error('At least two distinct session timestamps are required for a chronological split.');
  }

  const earlier = ordered.slice(0, boundary);
  // At the first test decision, every retained training label is already observable.
  const firstTestDecision = ordered[boundary].startedAtUs + 60 * SECOND_US;
  const train = earlier.filter(({ startedAtUs }) => startedAtUs + OBSERVATION_US <= firstTestDecision);
  const trainUsers = new Set(train.map(({ userId }) => userId));
  const later = ordered.slice(boundary);
  const test = later.filter(({ userId }) => !trainUsers.has(userId));
  return { train, test, embargoed: earlier.length - train.length, overlapping: later.length - test.length };
}

export function fitPreprocessing(rows: number[][]) {
  const transformed = rows.map(transformFeatures);
  const means = FEATURES.map((_, i) => transformed.reduce((sum, row) => sum + row[i], 0) / rows.length);
  const scales = means.map((mean, i) => {
    if (transformed.every((row) => row[i] === transformed[0][i])) {
      return 0;
    }
    return Math.sqrt(transformed.reduce((sum, row) => sum + (row[i] - mean) ** 2, 0) / rows.length);
  });
  return { means, scales };
}

function transformFeatures(features: number[]) {
  return features.map((value, i) => (i === FEATURES.length - 1 ? value : Math.log1p(value)));
}

export function preprocess(features: number[], { means, scales }: ReturnType<typeof fitPreprocessing>) {
  return transformFeatures(features).map((value, i) => (scales[i] ? (value - means[i]) / scales[i] : 0));
}
