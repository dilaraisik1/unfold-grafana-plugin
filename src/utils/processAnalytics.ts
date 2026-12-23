import { DataFrame, Field } from '@grafana/data';
import { DEFAULT_UNFOLD_OPTIONS, ProcessAnalysisResult, ProcessOverview, StageAnalysis } from '../types';

const REQUIRED_COLUMNS = ['stage_order', 'stage_name', 'entry_count'] as const;

interface ParsedStageRow {
  stageOrder: number;
  stageName: string;
  entryCount: number;
}

export function clampThreshold(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return DEFAULT_UNFOLD_OPTIONS.dropoffWarningThreshold;
  }
  return Math.min(100, Math.max(0, value));
}

function normalizeFieldName(name: string): string {
  return name.trim().toLowerCase();
}

function findField(frame: DataFrame, expectedName: string): Field | undefined {
  return frame.fields.find((field) => normalizeFieldName(field.name) === expectedName);
}

function parseStrictFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      return null;
    }
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function formatRawValue(value: unknown): string {
  if (value === null) {
    return 'null';
  }
  if (value === undefined) {
    return 'undefined';
  }
  if (typeof value === 'string' && value.trim() === '') {
    return '(empty)';
  }
  return String(value);
}

function selectTargetFrame(series: DataFrame[]): DataFrame | null {
  if (!series || series.length === 0) {
    return null;
  }
  const nonEmptyFrame = series.find((frame) => frame.length > 0);
  return nonEmptyFrame ?? series[0];
}

export function analyzeProcessDataFrames(
  series: DataFrame[],
  dropoffWarningThreshold: number = DEFAULT_UNFOLD_OPTIONS.dropoffWarningThreshold
): ProcessAnalysisResult {
  const threshold = clampThreshold(dropoffWarningThreshold);
  const frame = selectTargetFrame(series);

  if (!frame) {
    return {
      ok: false,
      error: {
        code: 'EMPTY_DATA',
        title: 'No Process Data Available',
        message: 'No data frames were returned by the query.',
        details: ['Provide stage data with columns: stage_order, stage_name, entry_count.'],
      },
    };
  }

  const orderField = findField(frame, 'stage_order');
  const nameField = findField(frame, 'stage_name');
  const countField = findField(frame, 'entry_count');

  const missingColumns: string[] = [];
  if (!orderField) {
    missingColumns.push('stage_order');
  }
  if (!nameField) {
    missingColumns.push('stage_name');
  }
  if (!countField) {
    missingColumns.push('entry_count');
  }

  if (missingColumns.length > 0) {
    const foundColumns = frame.fields.map((f) => f.name.trim()).filter(Boolean);
    return {
      ok: false,
      error: {
        code: 'MISSING_FIELDS',
        title: 'Missing Required Columns',
        message: `Required columns missing: ${missingColumns.join(', ')}.`,
        details: [
          `Expected columns: ${REQUIRED_COLUMNS.join(', ')}.`,
          foundColumns.length > 0
            ? `Found columns: ${foundColumns.join(', ')}.`
            : 'No columns were found in the frame.',
        ],
      },
    };
  }

  if (frame.length === 0) {
    return {
      ok: false,
      error: {
        code: 'EMPTY_DATA',
        title: 'Empty Dataset',
        message: 'The query returned 0 stage rows.',
        details: ['Add at least one row containing stage_order, stage_name, and entry_count.'],
      },
    };
  }

  const parsedRows: ParsedStageRow[] = [];
  const seenOrders = new Set<number>();

  for (let i = 0; i < frame.length; i++) {
    const rowNumber = i + 1;
    const rawOrder = orderField!.values[i];
    const rawName = nameField!.values[i];
    const rawCount = countField!.values[i];

    const stageName = rawName === null || rawName === undefined ? '' : String(rawName).trim();
    if (stageName.length === 0) {
      return {
        ok: false,
        error: {
          code: 'INVALID_STAGE_NAME',
          title: 'Invalid Stage Name',
          message: `Row ${rowNumber} is missing a valid stage_name.`,
          details: ['Every row must have a non-empty string in stage_name.'],
        },
      };
    }

    const parsedOrder = parseStrictFiniteNumber(rawOrder);
    if (parsedOrder === null) {
      return {
        ok: false,
        error: {
          code: 'INVALID_NUMERIC_VALUE',
          title: 'Invalid Numeric Value',
          message: `Row ${rowNumber} ("${stageName}") has a non-numeric stage_order: ${formatRawValue(rawOrder)}.`,
          details: ['stage_order must be a valid non-negative integer (e.g. 1, 2, 3).'],
        },
      };
    }

    if (!Number.isInteger(parsedOrder) || parsedOrder < 0) {
      return {
        ok: false,
        error: {
          code: 'INVALID_STAGE_ORDER',
          title: 'Invalid Stage Ordering',
          message: `Row ${rowNumber} ("${stageName}") has an invalid stage_order: ${parsedOrder}.`,
          details: ['stage_order must be a whole number greater than or equal to 0.'],
        },
      };
    }

    if (seenOrders.has(parsedOrder)) {
      return {
        ok: false,
        error: {
          code: 'DUPLICATE_STAGE_ORDER',
          title: 'Duplicate Stage Order',
          message: `Duplicate stage_order (${parsedOrder}) detected at row ${rowNumber} ("${stageName}").`,
          details: ['Each stage must have a unique stage_order value to define an unambiguous sequence.'],
        },
      };
    }
    seenOrders.add(parsedOrder);

    const parsedCount = parseStrictFiniteNumber(rawCount);
    if (parsedCount === null) {
      return {
        ok: false,
        error: {
          code: 'INVALID_NUMERIC_VALUE',
          title: 'Invalid Numeric Value',
          message: `Row ${rowNumber} ("${stageName}") has an invalid entry_count: ${formatRawValue(rawCount)}.`,
          details: ['entry_count must be a finite non-negative number.'],
        },
      };
    }

    if (parsedCount < 0) {
      return {
        ok: false,
        error: {
          code: 'NEGATIVE_COUNT',
          title: 'Negative Entry Count',
          message: `Row ${rowNumber} ("${stageName}") has a negative entry_count (${parsedCount}).`,
          details: ['Case counts in a process funnel cannot be negative.'],
        },
      };
    }

    parsedRows.push({
      stageOrder: parsedOrder,
      stageName,
      entryCount: parsedCount,
    });
  }

  const sortedRows = [...parsedRows].sort((a, b) => a.stageOrder - b.stageOrder);

  for (let i = 1; i < sortedRows.length; i++) {
    const prev = sortedRows[i - 1];
    const curr = sortedRows[i];
    if (curr.entryCount > prev.entryCount) {
      return {
        ok: false,
        error: {
          code: 'NON_MONOTONIC_COUNTS',
          title: 'Sequential Funnel Assumption Violated',
          message: `Stage "${curr.stageName}" (order ${curr.stageOrder}: ${formatCount(curr.entryCount)}) has more entries than preceding stage "${prev.stageName}" (order ${prev.stageOrder}: ${formatCount(prev.entryCount)}).`,
          details: [
            'In a sequential process funnel, each stage entry_count must be less than or equal to the previous stage.',
          ],
        },
      };
    }
  }

  const totalEntries = sortedRows[0].entryCount;
  const completedCases = sortedRows[sortedRows.length - 1].entryCount;

  if (totalEntries === 0) {
    return {
      ok: false,
      error: {
        code: 'DIVISION_BY_ZERO',
        title: 'Cannot Compute Rates from Zero Entries',
        message: `Starting stage "${sortedRows[0].stageName}" has 0 entries.`,
        details: [
          'Completion rate, overall drop-off rate, and stage share percentages require a non-zero initial entry_count to avoid division by zero.',
        ],
      },
    };
  }

  const stages: StageAnalysis[] = sortedRows.map((row, idx) => {
    const shareOfTotal = (row.entryCount / totalEntries) * 100;
    const cumulativeDropoffCount = totalEntries - row.entryCount;
    const cumulativeDropoffRate = (cumulativeDropoffCount / totalEntries) * 100;

    if (idx === 0) {
      return {
        stageOrder: row.stageOrder,
        stageName: row.stageName,
        entryCount: row.entryCount,
        shareOfTotal,
        cumulativeDropoffCount,
        cumulativeDropoffRate,
        previousStageName: null,
        previousEntryCount: null,
        transitionRateFromPrev: null,
        dropoffFromPrevCount: 0,
        dropoffRateFromPrev: null,
        isZeroDenominator: false,
        isLargestDropoff: false,
        exceedsWarningThreshold: false,
      };
    }

    const prev = sortedRows[idx - 1];
    if (prev.entryCount === 0) {
      return {
        stageOrder: row.stageOrder,
        stageName: row.stageName,
        entryCount: row.entryCount,
        shareOfTotal,
        cumulativeDropoffCount,
        cumulativeDropoffRate,
        previousStageName: prev.stageName,
        previousEntryCount: prev.entryCount,
        transitionRateFromPrev: null,
        dropoffFromPrevCount: 0,
        dropoffRateFromPrev: null,
        isZeroDenominator: true,
        isLargestDropoff: false,
        exceedsWarningThreshold: false,
      };
    }

    const transitionRateFromPrev = (row.entryCount / prev.entryCount) * 100;
    const dropoffFromPrevCount = prev.entryCount - row.entryCount;
    const dropoffRateFromPrev = (dropoffFromPrevCount / prev.entryCount) * 100;

    return {
      stageOrder: row.stageOrder,
      stageName: row.stageName,
      entryCount: row.entryCount,
      shareOfTotal,
      cumulativeDropoffCount,
      cumulativeDropoffRate,
      previousStageName: prev.stageName,
      previousEntryCount: prev.entryCount,
      transitionRateFromPrev,
      dropoffFromPrevCount,
      dropoffRateFromPrev,
      isZeroDenominator: false,
      isLargestDropoff: false,
      exceedsWarningThreshold: dropoffRateFromPrev >= threshold,
    };
  });

  let maxDropoffRate = 0;
  let largestStage: StageAnalysis | null = null;
  for (const stage of stages) {
    if (stage.dropoffRateFromPrev !== null && stage.dropoffRateFromPrev > maxDropoffRate) {
      maxDropoffRate = stage.dropoffRateFromPrev;
      largestStage = stage;
    }
  }

  if (maxDropoffRate > 0 && largestStage !== null) {
    for (const stage of stages) {
      if (stage.dropoffRateFromPrev === maxDropoffRate) {
        stage.isLargestDropoff = true;
      }
    }
  }

  const completionRate = (completedCases / totalEntries) * 100;
  const totalDropoffCount = totalEntries - completedCases;
  const overallDropoffRate = (totalDropoffCount / totalEntries) * 100;
  const warningStageCount = stages.filter((s) => s.exceedsWarningThreshold).length;
  const hasZeroIntermediateDenominator = stages.some((s) => s.isZeroDenominator);

  const overview: ProcessOverview = {
    totalEntries,
    completedCases,
    completionRate,
    overallDropoffRate,
    totalDropoffCount,
    stageCount: stages.length,
    largestDropoffStageName: maxDropoffRate > 0 && largestStage ? largestStage.stageName : null,
    largestDropoffFromStageName: maxDropoffRate > 0 && largestStage ? largestStage.previousStageName : null,
    largestDropoffRate: maxDropoffRate > 0 ? maxDropoffRate : null,
    warningStageCount,
    hasZeroIntermediateDenominator,
  };

  return {
    ok: true,
    overview,
    stages,
  };
}

export function formatCount(value: number): string {
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: Number.isInteger(value) ? 0 : 2,
  }).format(value);
}

export function formatPercent(value: number | null, digits = 1): string {
  if (value === null || !Number.isFinite(value)) {
    return 'N/A';
  }
  return `${value.toFixed(digits)}%`;
}
