import { createDataFrame, FieldType } from '@grafana/data';
import { analyzeProcessDataFrames, clampThreshold, formatCount, formatPercent } from './processAnalytics';

function makeStageFrame(rows: Array<{ stage_order: unknown; stage_name: unknown; entry_count: unknown }>) {
  return createDataFrame({
    fields: [
      { name: 'stage_order', type: FieldType.number, values: rows.map((r) => r.stage_order) },
      { name: 'stage_name', type: FieldType.string, values: rows.map((r) => r.stage_name) },
      { name: 'entry_count', type: FieldType.number, values: rows.map((r) => r.entry_count) },
    ],
  });
}

describe('analyzeProcessDataFrames', () => {
  it('sorts stages dynamically by stage_order and calculates KPIs, transition rates, drop-offs, and largest drop-off', () => {
    const frame = makeStageFrame([
      { stage_order: 3, stage_name: 'Verification', entry_count: 680 },
      { stage_order: 1, stage_name: 'Intake', entry_count: 1000 },
      { stage_order: 4, stage_name: 'Completion', entry_count: 540 },
      { stage_order: 2, stage_name: 'Screening', entry_count: 900 },
    ]);

    const result = analyzeProcessDataFrames([frame], 20);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    expect(result.stages.map((s) => s.stageName)).toEqual(['Intake', 'Screening', 'Verification', 'Completion']);

    expect(result.overview.totalEntries).toBe(1000);
    expect(result.overview.completedCases).toBe(540);
    expect(result.overview.completionRate).toBeCloseTo(54, 4);
    expect(result.overview.overallDropoffRate).toBeCloseTo(46, 4);
    expect(result.overview.totalDropoffCount).toBe(460);
    expect(result.overview.stageCount).toBe(4);
    expect(result.overview.largestDropoffFromStageName).toBe('Screening');
    expect(result.overview.largestDropoffStageName).toBe('Verification');
    expect(result.overview.largestDropoffRate).toBeCloseTo(24.4444, 3);
    expect(result.overview.warningStageCount).toBe(2); // Screening->Verification (~24.4%) and Verification->Completion (~20.6%)

    const [s1, s2, s3, s4] = result.stages;
    expect(s1.shareOfTotal).toBe(100);
    expect(s1.transitionRateFromPrev).toBeNull();
    expect(s1.isLargestDropoff).toBe(false);

    expect(s2.transitionRateFromPrev).toBeCloseTo(90, 4);
    expect(s2.dropoffFromPrevCount).toBe(100);
    expect(s2.dropoffRateFromPrev).toBeCloseTo(10, 4);
    expect(s2.exceedsWarningThreshold).toBe(false);

    expect(s3.transitionRateFromPrev).toBeCloseTo(75.5556, 3);
    expect(s3.dropoffFromPrevCount).toBe(220);
    expect(s3.dropoffRateFromPrev).toBeCloseTo(24.4444, 3);
    expect(s3.isLargestDropoff).toBe(true);
    expect(s3.exceedsWarningThreshold).toBe(true);

    expect(s4.transitionRateFromPrev).toBeCloseTo(79.4118, 3);
    expect(s4.dropoffFromPrevCount).toBe(140);
    expect(s4.dropoffRateFromPrev).toBeCloseTo(20.5882, 3);
    expect(s4.isLargestDropoff).toBe(false);
    expect(s4.exceedsWarningThreshold).toBe(true);
  });

  it('supports single-stage and variable multi-stage processes with zero drop-off', () => {
    const single = makeStageFrame([{ stage_order: 1, stage_name: 'Only Stage', entry_count: 250 }]);
    const res1 = analyzeProcessDataFrames([single], 25);
    expect(res1.ok).toBe(true);
    if (res1.ok) {
      expect(res1.overview.completionRate).toBe(100);
      expect(res1.overview.overallDropoffRate).toBe(0);
      expect(res1.overview.largestDropoffRate).toBeNull();
      expect(res1.stages).toHaveLength(1);
    }

    const sixStages = makeStageFrame([
      { stage_order: 1, stage_name: 'S1', entry_count: 500 },
      { stage_order: 2, stage_name: 'S2', entry_count: 500 },
      { stage_order: 3, stage_name: 'S3', entry_count: 500 },
      { stage_order: 4, stage_name: 'S4', entry_count: 500 },
      { stage_order: 5, stage_name: 'S5', entry_count: 500 },
      { stage_order: 6, stage_name: 'S6', entry_count: 500 },
    ]);
    const res6 = analyzeProcessDataFrames([sixStages], 25);
    expect(res6.ok).toBe(true);
    if (res6.ok) {
      expect(res6.stages).toHaveLength(6);
      expect(res6.overview.largestDropoffRate).toBeNull();
      expect(res6.stages.every((s) => !s.isLargestDropoff)).toBe(true);
    }
  });

  it('matches trimmed case-insensitive column names from CSV inputs', () => {
    const frame = createDataFrame({
      fields: [
        { name: ' Stage_Order ', type: FieldType.number, values: [1, 2] },
        { name: 'STAGE_NAME', type: FieldType.string, values: ['Start', 'End'] },
        { name: ' entry_count ', type: FieldType.string, values: ['100', '75'] },
      ],
    });
    const result = analyzeProcessDataFrames([frame]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.overview.completionRate).toBe(75);
    }
  });

  it('handles empty data frames and empty rows', () => {
    const emptySeries = analyzeProcessDataFrames([]);
    expect(emptySeries.ok).toBe(false);
    if (!emptySeries.ok) {
      expect(emptySeries.error.code).toBe('EMPTY_DATA');
    }

    const zeroRows = analyzeProcessDataFrames([makeStageFrame([])]);
    expect(zeroRows.ok).toBe(false);
    if (!zeroRows.ok) {
      expect(zeroRows.error.code).toBe('EMPTY_DATA');
    }
  });

  it('reports missing required fields clearly', () => {
    const frame = createDataFrame({
      fields: [
        { name: 'stage_order', type: FieldType.number, values: [1] },
        { name: 'stage_name', type: FieldType.string, values: ['Step 1'] },
      ],
    });
    const result = analyzeProcessDataFrames([frame]);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('MISSING_FIELDS');
      expect(result.error.message).toContain('entry_count');
    }
  });

  it('rejects invalid numeric values and empty stage names', () => {
    const badCount = makeStageFrame([
      { stage_order: 1, stage_name: 'Start', entry_count: 'not-a-number' },
    ]);
    const res1 = analyzeProcessDataFrames([badCount]);
    expect(res1.ok).toBe(false);
    if (!res1.ok) {
      expect(res1.error.code).toBe('INVALID_NUMERIC_VALUE');
    }

    const nanOrder = makeStageFrame([
      { stage_order: Number.NaN, stage_name: 'Start', entry_count: 100 },
    ]);
    const res2 = analyzeProcessDataFrames([nanOrder]);
    expect(res2.ok).toBe(false);
    if (!res2.ok) {
      expect(res2.error.code).toBe('INVALID_NUMERIC_VALUE');
    }

    const blankName = makeStageFrame([
      { stage_order: 1, stage_name: '   ', entry_count: 100 },
    ]);
    const res3 = analyzeProcessDataFrames([blankName]);
    expect(res3.ok).toBe(false);
    if (!res3.ok) {
      expect(res3.error.code).toBe('INVALID_STAGE_NAME');
    }
  });

  it('rejects negative counts', () => {
    const frame = makeStageFrame([
      { stage_order: 1, stage_name: 'Start', entry_count: 100 },
      { stage_order: 2, stage_name: 'Next', entry_count: -5 },
    ]);
    const result = analyzeProcessDataFrames([frame]);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('NEGATIVE_COUNT');
    }
  });

  it('rejects invalid and duplicate stage ordering', () => {
    const duplicate = makeStageFrame([
      { stage_order: 1, stage_name: 'Start', entry_count: 100 },
      { stage_order: 1, stage_name: 'Duplicate', entry_count: 80 },
    ]);
    const resDup = analyzeProcessDataFrames([duplicate]);
    expect(resDup.ok).toBe(false);
    if (!resDup.ok) {
      expect(resDup.error.code).toBe('DUPLICATE_STAGE_ORDER');
    }

    const negativeOrder = makeStageFrame([
      { stage_order: -1, stage_name: 'Invalid', entry_count: 100 },
    ]);
    const resNeg = analyzeProcessDataFrames([negativeOrder]);
    expect(resNeg.ok).toBe(false);
    if (!resNeg.ok) {
      expect(resNeg.error.code).toBe('INVALID_STAGE_ORDER');
    }

    const decimalOrder = makeStageFrame([
      { stage_order: 1.5, stage_name: 'Decimal', entry_count: 100 },
    ]);
    const resDec = analyzeProcessDataFrames([decimalOrder]);
    expect(resDec.ok).toBe(false);
    if (!resDec.ok) {
      expect(resDec.error.code).toBe('INVALID_STAGE_ORDER');
    }
  });

  it('rejects increasing stage counts that violate sequential funnel assumption', () => {
    const frame = makeStageFrame([
      { stage_order: 1, stage_name: 'Intake', entry_count: 100 },
      { stage_order: 2, stage_name: 'Review', entry_count: 120 },
    ]);
    const result = analyzeProcessDataFrames([frame]);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('NON_MONOTONIC_COUNTS');
    }
  });

  it('prevents division by zero when starting stage is 0 or an intermediate stage reaches 0', () => {
    const zeroStart = makeStageFrame([
      { stage_order: 1, stage_name: 'Intake', entry_count: 0 },
      { stage_order: 2, stage_name: 'Complete', entry_count: 0 },
    ]);
    const resZeroStart = analyzeProcessDataFrames([zeroStart]);
    expect(resZeroStart.ok).toBe(false);
    if (!resZeroStart.ok) {
      expect(resZeroStart.error.code).toBe('DIVISION_BY_ZERO');
    }

    const zeroMid = makeStageFrame([
      { stage_order: 1, stage_name: 'Intake', entry_count: 100 },
      { stage_order: 2, stage_name: 'Review', entry_count: 0 },
      { stage_order: 3, stage_name: 'Complete', entry_count: 0 },
    ]);
    const resZeroMid = analyzeProcessDataFrames([zeroMid], 25);
    expect(resZeroMid.ok).toBe(true);
    if (resZeroMid.ok) {
      expect(resZeroMid.overview.hasZeroIntermediateDenominator).toBe(true);
      expect(resZeroMid.stages[1].dropoffRateFromPrev).toBe(100);
      expect(resZeroMid.stages[2].isZeroDenominator).toBe(true);
      expect(resZeroMid.stages[2].transitionRateFromPrev).toBeNull();
      expect(resZeroMid.stages[2].dropoffRateFromPrev).toBeNull();
    }
  });

  it('clamps warning threshold and formats values safely', () => {
    expect(clampThreshold(-10)).toBe(0);
    expect(clampThreshold(150)).toBe(100);
    expect(clampThreshold(Number.NaN)).toBe(25);
    expect(formatPercent(null)).toBe('N/A');
    expect(formatPercent(42.345)).toBe('42.3%');
    expect(formatCount(1200)).toBe('1,200');
  });
});
