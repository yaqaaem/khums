import type {
  AssetLot,
  CalendarSystem,
  SelectedMarjaId,
  SyntheticEvaluationRequest,
  SyntheticMarjaPack,
} from '../core/index.js';

export interface ClockAdapter {
  nowIsoTimestamp(): string;
  todayIsoDate(): string;
}

export interface IdFactoryAdapter {
  nextCaseId(): string;
  nextLineId(): string;
  nextLotId(): string;
  nextEventId(): string;
  nextDeductionId(): string;
  nextRateId(): string;
  nextSnapshotId(params: { readonly caseId: string; readonly version: number }): string;
}

export interface FormattedCalendarDate {
  readonly isoDate: string;
  readonly calendarSystem: CalendarSystem;
  readonly calendarLabelFa: string;
  readonly formattedFa: string;
  readonly caveatFa?: string;
}

export interface CalendarAdapter {
  formatIsoDate(isoDate: string, calendarSystem: CalendarSystem): FormattedCalendarDate;
}

export interface SyntheticSampleTemplate {
  readonly templateId: string;
  readonly titleFa: string;
  readonly summaryFa: string;
  readonly buildRequest: (params: {
    readonly caseId: string;
    readonly evaluatedAt: string;
  }) => SyntheticEvaluationRequest;
  readonly buildInitialLots?: () => readonly AssetLot[];
}

export interface SyntheticPackCatalogAdapter {
  getDefaultSyntheticPacks(): readonly SyntheticMarjaPack[];
  getEmptySyntheticPack(marjaId: SelectedMarjaId): SyntheticMarjaPack;
  getSampleTemplates(): readonly SyntheticSampleTemplate[];
}

export interface AppPlatformAdapters {
  readonly clock: ClockAdapter;
  readonly ids: IdFactoryAdapter;
  readonly calendar: CalendarAdapter;
  readonly catalog: SyntheticPackCatalogAdapter;
}
