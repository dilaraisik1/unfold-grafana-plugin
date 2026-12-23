export interface UnfoldOptions {
  mode?: 'funnel' | 'prediction' | 'scenario';
  showReliability?: boolean;
  lowSampleSizeThreshold?: number;
  accentColor: string;
  dropoffWarningThreshold: number;
}

export const DEFAULT_UNFOLD_OPTIONS: Required<UnfoldOptions> = {
  mode: 'funnel',
  accentColor: '#b5ed65',
  dropoffWarningThreshold: 25,
  showReliability: true,
  lowSampleSizeThreshold: 30,
};

export type ValidationErrorCode =
  | 'EMPTY_DATA'
  | 'MISSING_FIELDS'
  | 'INVALID_NUMERIC_VALUE'
  | 'INVALID_STAGE_NAME'
  | 'NEGATIVE_COUNT'
  | 'INVALID_STAGE_ORDER'
  | 'DUPLICATE_STAGE_ORDER'
  | 'NON_MONOTONIC_COUNTS'
  | 'DIVISION_BY_ZERO';

export interface ProcessValidationError {
  code: ValidationErrorCode;
  title: string;
  message: string;
  details?: string[];
}

export interface StageAnalysis {
  stageOrder: number;
  stageName: string;
  entryCount: number;
  shareOfTotal: number;
  cumulativeDropoffCount: number;
  cumulativeDropoffRate: number;
  previousStageName: string | null;
  previousEntryCount: number | null;
  transitionRateFromPrev: number | null;
  dropoffFromPrevCount: number;
  dropoffRateFromPrev: number | null;
  isZeroDenominator: boolean;
  isLargestDropoff: boolean;
  exceedsWarningThreshold: boolean;
}

export interface ProcessOverview {
  totalEntries: number;
  completedCases: number;
  completionRate: number;
  overallDropoffRate: number;
  totalDropoffCount: number;
  stageCount: number;
  largestDropoffStageName: string | null;
  largestDropoffFromStageName: string | null;
  largestDropoffRate: number | null;
  warningStageCount: number;
  hasZeroIntermediateDenominator: boolean;
}

export type ProcessAnalysisResult =
  | {
      ok: true;
      overview: ProcessOverview;
      stages: StageAnalysis[];
    }
  | {
      ok: false;
      error: ProcessValidationError;
    };
