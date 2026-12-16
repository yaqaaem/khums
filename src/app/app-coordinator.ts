import { immutableCopy } from '../core/immutable.js';
import {
  ExactRational,
  P0WorkspaceService,
  type AssetLot,
  type CalculationSnapshot,
  type CurrencyUnit,
  type EvaluationLineInput,
  type ExchangeRateRecord,
  type FactStatus,
  type FactValue,
  type InstallmentWindowItem,
  type InterchangeDocumentKind,
  type MixedPoolWithdrawalResult,
  type MoneyAmount,
  type SelectedMarjaId,
  type SyntheticEvaluationRequest,
  type SyntheticMarjaPack,
  type VerifyImportedReportOptions,
  type WorkspaceImportOptions,
  type WorkspaceResult,
  type WorkspaceServiceError,
  type WorkspaceVerificationResult,
  type WorkspaceViewSnapshot,
  decodeInterchangeJson,
  estimatedAllowedFact,
  isSupportedCurrencyUnit,
  knownFact,
  parseMoneyInput,
  unknownFact,
} from '../core/index.js';
import {
  type AppPlatformAdapters,
  type FormattedCalendarDate,
  type SyntheticSampleTemplate,
  createIntlCalendarAdapter,
  createSequentialIdFactory,
  createSyntheticPackCatalogAdapter,
  createSystemClockAdapter,
} from '../platform/index.js';
import {
  type AssetLotDraft,
  type CaseDraftBundle,
  type CaseMetaDraft,
  type DeductionDraft,
  type ExchangeRateDraft,
  type ExternalSettlementLineDraft,
  type InstallmentWindowLineDraft,
  type LineDraft,
  type MixedPoolLineDraft,
  type SimpleShareLineDraft,
  type TransferDraft,
  createDefaultExternalSettlementDraft,
  createDefaultInstallmentWindowDraft,
  createDefaultMixedPoolDraft,
  createDefaultSimpleShareDraft,
  createInitialCaseDraftBundle,
  createMetaDraftFromRequest,
} from './draft-types.js';

export type CoordinatorErrorCode =
  | WorkspaceServiceError['code']
  | 'CASE_NOT_FOUND'
  | 'DRAFT_VALIDATION_FAILED'
  | 'TEMPLATE_NOT_FOUND';

export interface CoordinatorError {
  readonly code: CoordinatorErrorCode;
  readonly messageFa: string;
  readonly detailCode?: string;
  readonly path?: string;
  readonly field?: string;
}

export type CoordinatorResult<T> =
  | ({ readonly ok: true } & T)
  | { readonly ok: false; readonly error: CoordinatorError };

export interface CaseCatalogSummary {
  readonly caseId: string;
  readonly titleFa: string;
  readonly primaryMarjaId?: SelectedMarjaId;
  readonly lineCount: number;
  readonly snapshotCount: number;
  readonly hasActiveSnapshot: boolean;
  readonly hasPendingRecalculation: boolean;
  readonly importedSnapshotCount: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ActiveCaseSnapshot {
  readonly caseId: string;
  readonly titleFa: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly workspace: WorkspaceViewSnapshot;
  readonly drafts: CaseDraftBundle;
  readonly lastMixedPoolCheck?: MixedPoolWithdrawalResult;
  readonly lastExport?: {
    readonly documentKind: InterchangeDocumentKind;
    readonly exportedAt: string;
    readonly json: string;
    readonly isEncryptedOrSigned: false;
  };
  readonly lastReportText?: {
    readonly snapshotId: string;
    readonly reportFa: string;
  };
}

export interface AppCoordinatorState {
  readonly version: number;
  readonly cases: readonly CaseCatalogSummary[];
  readonly activeCaseId?: string;
  readonly activeCase?: ActiveCaseSnapshot;
  readonly sampleTemplates: readonly SyntheticSampleTemplate[];
  readonly lastError?: CoordinatorError;
  readonly lastNoticeFa?: string;
}

interface CaseSlot {
  caseId: string;
  titleFa: string;
  createdAt: string;
  updatedAt: string;
  service: P0WorkspaceService;
  drafts: CaseDraftBundle;
  lastMixedPoolCheck?: MixedPoolWithdrawalResult;
  lastExport?: {
    readonly documentKind: InterchangeDocumentKind;
    readonly exportedAt: string;
    readonly json: string;
    readonly isEncryptedOrSigned: false;
  };
  lastReportText?: {
    readonly snapshotId: string;
    readonly reportFa: string;
  };
}

function failCoordinator<T>(
  code: CoordinatorErrorCode,
  messageFa: string,
  extra?: { readonly detailCode?: string; readonly path?: string; readonly field?: string }
): CoordinatorResult<T> {
  return {
    ok: false,
    error: {
      code,
      messageFa,
      ...(extra?.detailCode !== undefined ? { detailCode: extra.detailCode } : {}),
      ...(extra?.path !== undefined ? { path: extra.path } : {}),
      ...(extra?.field !== undefined ? { field: extra.field } : {}),
    },
  };
}

function fromWorkspaceError<T>(error: WorkspaceServiceError): CoordinatorResult<T> {
  return failCoordinator(error.code, error.messageFa, {
    ...(error.detailCode !== undefined ? { detailCode: error.detailCode } : {}),
    ...(error.path !== undefined ? { path: error.path } : {}),
  });
}

function parseMoneyDraft(
  rawAmount: string,
  unit: CurrencyUnit | '',
  fieldPrefix: string
): CoordinatorResult<{ readonly money: MoneyAmount }> {
  if (!unit || !isSupportedCurrencyUnit(unit)) {
    return failCoordinator(
      'DRAFT_VALIDATION_FAILED',
      'واحد پول باید صریحاً انتخاب شود (ریال، تومان، دینار عراق، دلار یا یورو).',
      { field: `${fieldPrefix}.unit` }
    );
  }
  const parsed = parseMoneyInput(rawAmount, unit);
  if (!parsed.ok) {
    return failCoordinator('DRAFT_VALIDATION_FAILED', parsed.messageFa, {
      detailCode: parsed.code,
      field: `${fieldPrefix}.rawAmount`,
    });
  }
  return { ok: true, money: parsed.value };
}

function buildMoneyFactFromDraft(params: {
  readonly status: FactStatus;
  readonly rawAmount: string;
  readonly unit: CurrencyUnit | '';
  readonly basisNoteFa: string;
  readonly ruleRef: string;
  readonly unknownReasonFa: string;
  readonly fieldPrefix: string;
}): CoordinatorResult<{ readonly fact: FactValue<MoneyAmount> }> {
  if (params.status === 'unknown') {
    const reason =
      params.unknownReasonFa.trim().length > 0
        ? params.unknownReasonFa.trim()
        : 'مبلغ این ردیف در فرم نامعلوم ثبت شده است (به صفر تبدیل نمی‌شود).';
    return { ok: true, fact: unknownFact(reason) };
  }

  const parsed = parseMoneyDraft(params.rawAmount, params.unit, params.fieldPrefix);
  if (!parsed.ok) {
    return parsed;
  }

  if (params.status === 'known') {
    return { ok: true, fact: knownFact(parsed.money) };
  }

  const basis = params.basisNoteFa.trim();
  const ruleRef = params.ruleRef.trim();
  if (basis.length === 0 || ruleRef.length === 0) {
    return failCoordinator(
      'DRAFT_VALIDATION_FAILED',
      'برای وضعیت «تخمین مجاز» باید مبنای تخمین و ارجاع قاعده مجوز تخمین هر دو وارد شوند.',
      { field: `${params.fieldPrefix}.basisNoteFa` }
    );
  }

  return {
    ok: true,
    fact: estimatedAllowedFact(parsed.money, basis, ruleRef),
  };
}

function buildBooleanFactFromDraft(params: {
  readonly status: FactStatus;
  readonly value: 'true' | 'false' | '';
  readonly basisNoteFa: string;
  readonly ruleRef: string;
  readonly unknownReasonFa: string;
  readonly fieldPrefix: string;
}): CoordinatorResult<{ readonly fact: FactValue<boolean> }> {
  if (params.status === 'unknown') {
    const reason =
      params.unknownReasonFa.trim().length > 0
        ? params.unknownReasonFa.trim()
        : 'وضعیت شمول این ردیف نامعلوم ثبت شده است (به false تبدیل نمی‌شود).';
    return { ok: true, fact: unknownFact(reason) };
  }

  if (params.value !== 'true' && params.value !== 'false') {
    return failCoordinator(
      'DRAFT_VALIDATION_FAILED',
      'برای وضعیت معلوم یا تخمینی باید پاسخ بله/خیر صریح انتخاب شود.',
      { field: `${params.fieldPrefix}.value` }
    );
  }
  const boolVal = params.value === 'true';

  if (params.status === 'known') {
    return { ok: true, fact: knownFact(boolVal) };
  }

  const basis = params.basisNoteFa.trim();
  const ruleRef = params.ruleRef.trim();
  if (basis.length === 0 || ruleRef.length === 0) {
    return failCoordinator(
      'DRAFT_VALIDATION_FAILED',
      'برای تخمین مجاز وضعیت شمول باید مبنای تخمین و ارجاع قاعده وارد شوند.',
      { field: `${params.fieldPrefix}.basisNoteFa` }
    );
  }
  return {
    ok: true,
    fact: estimatedAllowedFact(boolVal, basis, ruleRef),
  };
}

function buildRationalFactFromDraft(params: {
  readonly status: FactStatus;
  readonly rawText: string;
  readonly basisNoteFa: string;
  readonly ruleRef: string;
  readonly unknownReasonFa: string;
  readonly fieldPrefix: string;
}): CoordinatorResult<{ readonly fact: FactValue<ExactRational> }> {
  if (params.status === 'unknown') {
    const reason =
      params.unknownReasonFa.trim().length > 0
        ? params.unknownReasonFa.trim()
        : 'ضریب تعدیل آزمایشی نامعلوم ثبت شده است (هیچ نرخ تورمی حدس زده نمی‌شود).';
    return { ok: true, fact: unknownFact(reason) };
  }

  const parsed = ExactRational.parse(params.rawText);
  if (!parsed.ok) {
    return failCoordinator('DRAFT_VALIDATION_FAILED', parsed.messageFa, {
      detailCode: parsed.code,
      field: `${params.fieldPrefix}.rawText`,
    });
  }
  if (!parsed.value.isPositive()) {
    return failCoordinator(
      'DRAFT_VALIDATION_FAILED',
      'ضریب تعدیل آزمایشی باید عدد مثبت بزرگ‌تر از صفر باشد.',
      { field: `${params.fieldPrefix}.rawText` }
    );
  }

  if (params.status === 'known') {
    return { ok: true, fact: knownFact(parsed.value) };
  }

  const basis = params.basisNoteFa.trim();
  const ruleRef = params.ruleRef.trim();
  if (basis.length === 0 || ruleRef.length === 0) {
    return failCoordinator(
      'DRAFT_VALIDATION_FAILED',
      'برای تخمین مجاز ضریب باید مبنای تخمین و ارجاع قاعده وارد شوند.',
      { field: `${params.fieldPrefix}.basisNoteFa` }
    );
  }
  return {
    ok: true,
    fact: estimatedAllowedFact(parsed.value, basis, ruleRef),
  };
}

/**
 * In-memory multi-case coordinator for KhumsYar P1-A.
 *
 * STRICT P1-A GUARDRAILS:
 * - Zero persistence (no localStorage, sessionStorage, IndexedDB, SQLite, or file storage).
 * - Complete case isolation: every case owns an independent P0WorkspaceService and draft bundle.
 * - Zero parallel calculation/fiqh/FX logic: all domain actions delegate to P0WorkspaceService.
 */
export class KhumsYarAppCoordinator {
  private readonly adapters: AppPlatformAdapters;
  private readonly slots = new Map<string, CaseSlot>();
  private readonly caseOrder: string[] = [];
  private activeCaseId: string | undefined = undefined;
  private lastError: CoordinatorError | undefined = undefined;
  private lastNoticeFa: string | undefined = undefined;
  private stateVersion = 0;
  private cachedSnapshot: AppCoordinatorState | undefined = undefined;
  private readonly listeners = new Set<() => void>();

  public constructor(partialAdapters: Partial<AppPlatformAdapters> = {}) {
    this.adapters = {
      clock: partialAdapters.clock ?? createSystemClockAdapter(),
      ids: partialAdapters.ids ?? createSequentialIdFactory('SYNTH'),
      calendar: partialAdapters.calendar ?? createIntlCalendarAdapter(),
      catalog: partialAdapters.catalog ?? createSyntheticPackCatalogAdapter(),
    };
  }

  public subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private emit(): void {
    this.stateVersion += 1;
    this.cachedSnapshot = undefined;
    for (const listener of this.listeners) {
      listener();
    }
  }

  private setFeedback(error: CoordinatorError | undefined, noticeFa?: string): void {
    this.lastError = error;
    this.lastNoticeFa = noticeFa;
  }

  public clearFeedback(): void {
    if (this.lastError !== undefined || this.lastNoticeFa !== undefined) {
      this.lastError = undefined;
      this.lastNoticeFa = undefined;
      this.emit();
    }
  }

  public formatDate(
    isoDate: string,
    calendarSystem: 'jalali' | 'hijri_lunar' | 'gregorian'
  ): FormattedCalendarDate {
    return this.adapters.calendar.formatIsoDate(isoDate, calendarSystem);
  }

  public getState = (): AppCoordinatorState => {
    if (this.cachedSnapshot) {
      return this.cachedSnapshot;
    }

    const cases: CaseCatalogSummary[] = [];
    for (const id of this.caseOrder) {
      const slot = this.slots.get(id);
      if (!slot) continue;
      const view = slot.service.getState();
      cases.push({
        caseId: slot.caseId,
        titleFa: slot.titleFa,
        ...(view.caseInput
          ? { primaryMarjaId: view.caseInput.taqlidContext.primaryMarjaId }
          : {}),
        lineCount: view.caseInput?.lines.length ?? 0,
        snapshotCount: view.snapshotHistory.length,
        hasActiveSnapshot: view.activeSnapshot !== undefined,
        hasPendingRecalculation: view.hasPendingRecalculation,
        importedSnapshotCount: view.importedReport.snapshots.length,
        createdAt: slot.createdAt,
        updatedAt: slot.updatedAt,
      });
    }

    let activeCase: ActiveCaseSnapshot | undefined;
    if (this.activeCaseId !== undefined) {
      const slot = this.slots.get(this.activeCaseId);
      if (slot) {
        activeCase = {
          caseId: slot.caseId,
          titleFa: slot.titleFa,
          createdAt: slot.createdAt,
          updatedAt: slot.updatedAt,
          workspace: slot.service.getState(),
          drafts: slot.drafts,
          ...(slot.lastMixedPoolCheck
            ? { lastMixedPoolCheck: slot.lastMixedPoolCheck }
            : {}),
          ...(slot.lastExport ? { lastExport: slot.lastExport } : {}),
          ...(slot.lastReportText ? { lastReportText: slot.lastReportText } : {}),
        };
      }
    }

    const snapshot: AppCoordinatorState = {
      version: this.stateVersion,
      cases,
      ...(this.activeCaseId !== undefined ? { activeCaseId: this.activeCaseId } : {}),
      ...(activeCase !== undefined ? { activeCase } : {}),
      sampleTemplates: this.adapters.catalog.getSampleTemplates(),
      ...(this.lastError !== undefined ? { lastError: this.lastError } : {}),
      ...(this.lastNoticeFa !== undefined ? { lastNoticeFa: this.lastNoticeFa } : {}),
    };
    this.cachedSnapshot = immutableCopy(snapshot);
    return this.cachedSnapshot;
  };

  private getSlot(caseId: string): CaseSlot | undefined {
    return this.slots.get(caseId);
  }

  private createFreshService(packs?: readonly SyntheticMarjaPack[]): P0WorkspaceService {
    return new P0WorkspaceService({
      initialPacks: packs ?? this.adapters.catalog.getDefaultSyntheticPacks(),
      createSnapshotId: (params) => this.adapters.ids.nextSnapshotId(params),
    });
  }

  // ---------------------------------------------------------------------------
  // Multi-Case Catalog Management (Strictly Isolated In-Memory Slots)
  // ---------------------------------------------------------------------------

  public createCase(params: {
    readonly titleFa: string;
    readonly primaryMarjaId?: SelectedMarjaId;
    readonly calendarSystem?: 'jalali' | 'hijri_lunar' | 'gregorian';
    readonly periodStartDate?: string;
    readonly periodEndDate?: string;
  }): CoordinatorResult<{ readonly caseId: string }> {
    const title = params.titleFa.trim();
    if (title.length === 0) {
      const err = failCoordinator<{ readonly caseId: string }>(
        'DRAFT_VALIDATION_FAILED',
        'عنوان پرونده آزمایشی نمی‌تواند خالی باشد.',
        { field: 'titleFa' }
      );
      if (!err.ok) this.setFeedback(err.error);
      this.emit();
      return err;
    }

    const now = this.adapters.clock.nowIsoTimestamp();
    const today = this.adapters.clock.todayIsoDate();
    const caseId = this.adapters.ids.nextCaseId();
    if (this.slots.has(caseId)) return failCoordinator('CASE_ALREADY_EXISTS', 'شناسه تولیدشده تکراری است؛ پرونده قبلی حفظ شد.');
    const service = this.createFreshService();

    const startDate = params.periodStartDate ?? '2025-03-21';
    const endDate = params.periodEndDate ?? '2026-03-21';

    const request: SyntheticEvaluationRequest = {
      caseId,
      evaluatedAt: now,
      taqlidContext: {
        primaryMarjaId: params.primaryMarjaId ?? 'khamenei',
        effectiveDate: today,
        periodPolicy: {
          periodId: `${caseId}-PERIOD-1`,
          periodMode: 'single_annual',
          calendarSystem: params.calendarSystem ?? 'jalali',
          periodStartDate: startDate,
          periodEndDate: endDate,
        },
      },
      lines: [],
    };

    const created = service.createCase(request);
    if (!created.ok) {
      const res = fromWorkspaceError<{ readonly caseId: string }>(created.error);
      if (!res.ok) this.setFeedback(res.error);
      this.emit();
      return res;
    }

    const slot: CaseSlot = {
      caseId,
      titleFa: title,
      createdAt: now,
      updatedAt: now,
      service,
      drafts: createInitialCaseDraftBundle(created.caseInput),
    };

    this.slots.set(caseId, slot);
    this.caseOrder.push(caseId);
    this.activeCaseId = caseId;
    this.setFeedback(
      undefined,
      `پرونده مصنوعی «${title}» (${caseId}) در حافظه موقت ایجاد شد.`
    );
    this.emit();
    return { ok: true, caseId };
  }

  public createSampleCase(
    templateId: string
  ): CoordinatorResult<{ readonly caseId: string }> {
    const template = this.adapters.catalog
      .getSampleTemplates()
      .find((t) => t.templateId === templateId);
    if (!template) {
      const err = failCoordinator<{ readonly caseId: string }>(
        'TEMPLATE_NOT_FOUND',
        `الگوی آزمایشی «${templateId}» یافت نشد.`
      );
      if (!err.ok) this.setFeedback(err.error);
      this.emit();
      return err;
    }

    const now = this.adapters.clock.nowIsoTimestamp();
    const caseId = this.adapters.ids.nextCaseId();
    if (this.slots.has(caseId)) return failCoordinator('CASE_ALREADY_EXISTS', 'شناسه تولیدشده تکراری است؛ پرونده قبلی حفظ شد.');
    const service = this.createFreshService();
    const request = template.buildRequest({ caseId, evaluatedAt: now });
    const created = service.createCase(request);
    if (!created.ok) {
      const res = fromWorkspaceError<{ readonly caseId: string }>(created.error);
      if (!res.ok) this.setFeedback(res.error);
      this.emit();
      return res;
    }

    if (template.buildInitialLots) {
      for (const lot of template.buildInitialLots()) {
        const added = service.addAssetLot(lot);
        if (!added.ok) {
          const res = fromWorkspaceError<{ readonly caseId: string }>(added.error);
          if (!res.ok) this.setFeedback(res.error);
          this.emit();
          return res;
        }
      }
    }

    const slot: CaseSlot = {
      caseId,
      titleFa: template.titleFa,
      createdAt: now,
      updatedAt: now,
      service,
      drafts: createInitialCaseDraftBundle(created.caseInput),
    };

    this.slots.set(caseId, slot);
    this.caseOrder.push(caseId);
    this.activeCaseId = caseId;
    this.setFeedback(
      undefined,
      `پرونده نمونه مصنوعی «${template.titleFa}» (${caseId}) در حافظه موقت بارگذاری شد.`
    );
    this.emit();
    return { ok: true, caseId };
  }

  public selectCase(caseId: string): CoordinatorResult<{ readonly caseId: string }> {
    const slot = this.getSlot(caseId);
    if (!slot) {
      const err = failCoordinator<{ readonly caseId: string }>(
        'CASE_NOT_FOUND',
        `پرونده با شناسه «${caseId}» در حافظه یافت نشد.`
      );
      if (!err.ok) this.setFeedback(err.error);
      this.emit();
      return err;
    }
    this.activeCaseId = caseId;
    this.setFeedback(undefined, undefined);
    this.emit();
    return { ok: true, caseId };
  }

  public renameCase(
    caseId: string,
    nextTitleFa: string
  ): CoordinatorResult<{ readonly caseId: string; readonly titleFa: string }> {
    const slot = this.getSlot(caseId);
    if (!slot) {
      const err = failCoordinator<{ readonly caseId: string; readonly titleFa: string }>(
        'CASE_NOT_FOUND',
        `پرونده «${caseId}» یافت نشد.`
      );
      if (!err.ok) this.setFeedback(err.error);
      this.emit();
      return err;
    }
    const trimmed = nextTitleFa.trim();
    if (trimmed.length === 0) {
      const err = failCoordinator<{ readonly caseId: string; readonly titleFa: string }>(
        'DRAFT_VALIDATION_FAILED',
        'عنوان جدید پرونده نمی‌تواند خالی باشد.',
        { field: 'titleFa' }
      );
      if (!err.ok) this.setFeedback(err.error);
      this.emit();
      return err;
    }
    slot.titleFa = trimmed;
    slot.updatedAt = this.adapters.clock.nowIsoTimestamp();
    this.setFeedback(undefined, `عنوان پرونده به «${trimmed}» تغییر یافت.`);
    this.emit();
    return { ok: true, caseId, titleFa: trimmed };
  }

  public deleteCase(caseId: string): CoordinatorResult<{ readonly deletedCaseId: string }> {
    const slot = this.getSlot(caseId);
    if (!slot) {
      const err = failCoordinator<{ readonly deletedCaseId: string }>(
        'CASE_NOT_FOUND',
        `پرونده «${caseId}» برای حذف یافت نشد.`
      );
      if (!err.ok) this.setFeedback(err.error);
      this.emit();
      return err;
    }

    this.slots.delete(caseId);
    const idx = this.caseOrder.indexOf(caseId);
    if (idx !== -1) {
      this.caseOrder.splice(idx, 1);
    }

    if (this.activeCaseId === caseId) {
      this.activeCaseId = this.caseOrder[0];
    }

    this.setFeedback(undefined, `پرونده مصنوعی «${slot.titleFa}» از حافظه حذف شد.`);
    this.emit();
    return { ok: true, deletedCaseId: caseId };
  }

  // ---------------------------------------------------------------------------
  // Draft Buffers (Strictly Separated From Valid Core State)
  // ---------------------------------------------------------------------------

  public updateMetaDraft(caseId: string, patch: Partial<CaseMetaDraft>): void {
    const slot = this.getSlot(caseId);
    if (!slot) return;
    slot.drafts = {
      ...slot.drafts,
      meta: { ...slot.drafts.meta, ...patch },
    };
    this.emit();
  }

  public setLineDraft(caseId: string, nextDraft: LineDraft): void {
    const slot = this.getSlot(caseId);
    if (!slot) return;
    slot.drafts = { ...slot.drafts, lineDraft: immutableCopy(nextDraft) };
    this.emit();
  }

  public switchLineDraftKind(
    caseId: string,
    kind: LineDraft['kind']
  ): void {
    const slot = this.getSlot(caseId);
    if (!slot) return;
    const defaultDue = slot.drafts.meta.periodEndDate || '2026-03-26';
    let nextDraft: LineDraft;
    if (kind === 'synthetic_simple_share') {
      nextDraft = createDefaultSimpleShareDraft();
    } else if (kind === 'synthetic_external_settlement_estimate') {
      nextDraft = createDefaultExternalSettlementDraft();
    } else if (kind === 'synthetic_installment_window_5d') {
      nextDraft = createDefaultInstallmentWindowDraft(defaultDue);
    } else {
      nextDraft = createDefaultMixedPoolDraft();
    }
    slot.drafts = { ...slot.drafts, lineDraft: nextDraft };
    this.emit();
  }

  public loadLineIntoDraft(caseId: string, lineId: string): void {
    const slot = this.getSlot(caseId);
    if (!slot) return;
    const caseInput = slot.service.getCaseInput();
    const line = caseInput?.lines.find((l) => l.lineId === lineId);
    if (!line) return;

    let draft: LineDraft;
    if (line.kind === 'synthetic_simple_share') {
      const amtFact = line.amountFact;
      const amtStatus: FactStatus = amtFact ? amtFact.status : 'known';
      const amtVal =
        amtFact && amtFact.status !== 'unknown' ? amtFact.value : undefined;
      draft = {
        kind: 'synthetic_simple_share',
        editingLineId: line.lineId,
        labelFa: line.labelFa,
        amountStatus: amtStatus,
        rawAmount:
          line.rawAmount ??
          amtVal?.rawInput ??
          amtVal?.amount.toExactDisplayString() ??
          '',
        unit: line.unit ?? amtVal?.unit ?? '',
        amountBasisNoteFa:
          amtFact?.status === 'estimated_allowed' ? amtFact.basisNoteFa : '',
        amountRuleRef:
          amtFact?.status === 'estimated_allowed' ? amtFact.ruleAllowingEstimateRef : '',
        amountUnknownReasonFa: amtFact?.status === 'unknown' ? amtFact.reasonFa : '',
        shareRatioText: line.syntheticShareRatio.toFractionString(),
        subjectStatus: line.subjectEligibleFact.status,
        subjectEligible:
          line.subjectEligibleFact.status === 'unknown'
            ? ''
            : line.subjectEligibleFact.value
              ? 'true'
              : 'false',
        subjectBasisNoteFa:
          line.subjectEligibleFact.status === 'estimated_allowed'
            ? line.subjectEligibleFact.basisNoteFa
            : '',
        subjectRuleRef:
          line.subjectEligibleFact.status === 'estimated_allowed'
            ? line.subjectEligibleFact.ruleAllowingEstimateRef
            : '',
        subjectUnknownReasonFa:
          line.subjectEligibleFact.status === 'unknown'
            ? line.subjectEligibleFact.reasonFa
            : '',
      };
    } else if (line.kind === 'synthetic_external_settlement_estimate') {
      const bf = line.baseAmountFact;
      const ff = line.adjustmentFactorFact;
      draft = {
        kind: 'synthetic_external_settlement_estimate',
        editingLineId: line.lineId,
        labelFa: line.labelFa,
        scenarioKind: line.scenarioKind,
        baseAmountStatus: bf.status,
        baseRawAmount:
          bf.status === 'unknown'
            ? ''
            : bf.value.rawInput ?? bf.value.amount.toExactDisplayString(),
        baseUnit: bf.status === 'unknown' ? '' : bf.value.unit,
        baseBasisNoteFa: bf.status === 'estimated_allowed' ? bf.basisNoteFa : '',
        baseRuleRef: bf.status === 'estimated_allowed' ? bf.ruleAllowingEstimateRef : '',
        baseUnknownReasonFa: bf.status === 'unknown' ? bf.reasonFa : '',
        factorStatus: ff.status,
        factorText: ff.status === 'unknown' ? '' : ff.value.toExactDisplayString(),
        factorBasisNoteFa: ff.status === 'estimated_allowed' ? ff.basisNoteFa : '',
        factorRuleRef: ff.status === 'estimated_allowed' ? ff.ruleAllowingEstimateRef : '',
        factorUnknownReasonFa: ff.status === 'unknown' ? ff.reasonFa : '',
        totalInstallments: String(line.installmentPlan?.totalInstallments ?? 12),
        areInstallmentsEqual: line.installmentPlan?.areInstallmentsEqual ?? true,
        doubtfulInstallmentCount: String(
          line.installmentPlan?.doubtfulInstallmentCount ?? 1
        ),
      };
    } else if (line.kind === 'synthetic_installment_window_5d') {
      draft = {
        kind: 'synthetic_installment_window_5d',
        editingLineId: line.lineId,
        labelFa: line.labelFa,
        yearEndRawAmount:
          line.yearEndBalance.rawInput ??
          line.yearEndBalance.amount.toExactDisplayString(),
        yearEndUnit: line.yearEndBalance.unit,
        installments: line.installments.map((inst) => ({
          installmentId: inst.installmentId,
          labelFa: inst.labelFa,
          dueDate: inst.dueDate,
          rawAmount: inst.amount.rawInput ?? inst.amount.amount.toExactDisplayString(),
          unit: inst.amount.unit,
        })),
      };
    } else {
      draft = {
        kind: 'synthetic_mixed_pool',
        editingLineId: line.lineId,
        labelFa: line.labelFa,
        accountId: line.accountId,
        distinctOriginsText: line.distinctOrigins.join(', '),
        explicitAllocationRuleRef: line.explicitAllocationRuleRef ?? '',
      };
    }

    slot.drafts = { ...slot.drafts, lineDraft: draft };
    this.emit();
  }

  public updateExchangeRateDraft(caseId: string, patch: Partial<ExchangeRateDraft>): void {
    const slot = this.getSlot(caseId);
    if (!slot) return;
    slot.drafts = {
      ...slot.drafts,
      exchangeRate: { ...slot.drafts.exchangeRate, ...patch },
    };
    this.emit();
  }

  public updateAssetLotDraft(caseId: string, patch: Partial<AssetLotDraft>): void {
    const slot = this.getSlot(caseId);
    if (!slot) return;
    slot.drafts = {
      ...slot.drafts,
      assetLot: { ...slot.drafts.assetLot, ...patch },
    };
    this.emit();
  }

  public updateTransferDraft(caseId: string, patch: Partial<TransferDraft>): void {
    const slot = this.getSlot(caseId);
    if (!slot) return;
    slot.drafts = {
      ...slot.drafts,
      transfer: { ...slot.drafts.transfer, ...patch },
    };
    this.emit();
  }

  public updateDeductionDraft(caseId: string, patch: Partial<DeductionDraft>): void {
    const slot = this.getSlot(caseId);
    if (!slot) return;
    slot.drafts = {
      ...slot.drafts,
      deduction: { ...slot.drafts.deduction, ...patch },
    };
    this.emit();
  }

  public updateMixedPoolCheckDraft(
    caseId: string,
    patch: Partial<{ readonly accountId: string; readonly explicitAllocationRuleRef: string }>
  ): void {
    const slot = this.getSlot(caseId);
    if (!slot) return;
    slot.drafts = {
      ...slot.drafts,
      mixedPoolCheck: { ...slot.drafts.mixedPoolCheck, ...patch },
    };
    this.emit();
  }

  public updateImportJsonText(caseId: string, text: string): void {
    const slot = this.getSlot(caseId);
    if (!slot) return;
    slot.drafts = { ...slot.drafts, importJsonText: text };
    this.emit();
  }

  // ---------------------------------------------------------------------------
  // Core-Bound Operations (Direct Delegation to P0WorkspaceService)
  // ---------------------------------------------------------------------------

  public applyCaseMetaAndPeriod(
    caseId: string
  ): CoordinatorResult<{ readonly invalidatedSnapshot?: CalculationSnapshot }> {
    const slot = this.getSlot(caseId);
    if (!slot) {
      return failCoordinator('CASE_NOT_FOUND', `پرونده «${caseId}» یافت نشد.`);
    }
    const current = slot.service.getCaseInput();
    if (!current) {
      const err = failCoordinator<{ readonly invalidatedSnapshot?: CalculationSnapshot }>(
        'NO_ACTIVE_CASE',
        'این فضا فاقد ورودی پرونده فعال است (ممکن است فقط گزارش واردشده داشته باشد).'
      );
      if (!err.ok) this.setFeedback(err.error);
      this.emit();
      return err;
    }

    const meta = slot.drafts.meta;
    const nextRequest: SyntheticEvaluationRequest = {
      ...current,
      taqlidContext: {
        primaryMarjaId: meta.primaryMarjaId,
        ...(meta.baqaPermissionMarjaId !== ''
          ? { baqaPermissionMarjaId: meta.baqaPermissionMarjaId }
          : {}),
        ...(meta.precautionFallbackMarjaId !== ''
          ? { precautionFallbackMarjaId: meta.precautionFallbackMarjaId }
          : {}),
        effectiveDate: meta.effectiveDate.trim(),
        periodPolicy: {
          periodId: meta.periodId.trim(),
          periodMode: meta.periodMode,
          calendarSystem: meta.calendarSystem,
          periodStartDate: meta.periodStartDate.trim(),
          periodEndDate: meta.periodEndDate.trim(),
        },
      },
    };

    const updated = slot.service.updateCaseInput(nextRequest);
    if (!updated.ok) {
      const res = fromWorkspaceError<{ readonly invalidatedSnapshot?: CalculationSnapshot }>(
        updated.error
      );
      if (!res.ok) this.setFeedback(res.error);
      this.emit();
      return res;
    }

    slot.updatedAt = this.adapters.clock.nowIsoTimestamp();
    slot.drafts = {
      ...slot.drafts,
      meta: createMetaDraftFromRequest(updated.caseInput),
    };
    this.setFeedback(
      undefined,
      updated.invalidatedSnapshot
        ? 'زمینه تقلید/دوره اعمال شد و نتیجه محاسبه قبلی منقضی گردید (محاسبه مجدد لازم است).'
        : 'زمینه تقلید و سیاست دوره در حافظه موقت به‌روزرسانی شد.'
    );
    this.emit();
    return {
      ok: true,
      ...(updated.invalidatedSnapshot
        ? { invalidatedSnapshot: updated.invalidatedSnapshot }
        : {}),
    };
  }

  public commitLineDraft(
    caseId: string
  ): CoordinatorResult<{
    readonly lineId: string;
    readonly invalidatedSnapshot?: CalculationSnapshot;
  }> {
    const slot = this.getSlot(caseId);
    if (!slot) {
      return failCoordinator('CASE_NOT_FOUND', `پرونده «${caseId}» یافت نشد.`);
    }
    const current = slot.service.getCaseInput();
    if (!current) {
      const err = failCoordinator<{
        readonly lineId: string;
        readonly invalidatedSnapshot?: CalculationSnapshot;
      }>('NO_ACTIVE_CASE', 'ورودی پرونده فعالی برای افزودن ردیف وجود ندارد.');
      if (!err.ok) this.setFeedback(err.error);
      this.emit();
      return err;
    }

    const draft = slot.drafts.lineDraft;
    const built = this.compileLineDraft(draft);
    if (!built.ok) {
      this.setFeedback(built.error);
      this.emit();
      return built;
    }

    const line = built.line;
    const existingIndex = current.lines.findIndex((item) => item.lineId === line.lineId);
    const nextLines =
      existingIndex === -1
        ? [...current.lines, line]
        : current.lines.map((item, idx) => (idx === existingIndex ? line : item));

    const updated = slot.service.updateCaseInput({
      ...current,
      lines: nextLines,
    });
    if (!updated.ok) {
      const res = fromWorkspaceError<{
        readonly lineId: string;
        readonly invalidatedSnapshot?: CalculationSnapshot;
      }>(updated.error);
      if (!res.ok) this.setFeedback(res.error);
      this.emit();
      return res;
    }

    slot.updatedAt = this.adapters.clock.nowIsoTimestamp();
    // Reset line draft cleanly after successful commit into P0WorkspaceService
    const defaultDue = slot.drafts.meta.periodEndDate || '2026-03-26';
    slot.drafts = {
      ...slot.drafts,
      lineDraft:
        draft.kind === 'synthetic_simple_share'
          ? createDefaultSimpleShareDraft()
          : draft.kind === 'synthetic_external_settlement_estimate'
            ? createDefaultExternalSettlementDraft()
            : draft.kind === 'synthetic_installment_window_5d'
              ? createDefaultInstallmentWindowDraft(defaultDue)
              : createDefaultMixedPoolDraft(),
    };

    this.setFeedback(
      undefined,
      updated.invalidatedSnapshot
        ? `ردیف «${line.labelFa}» در حافظه موقت ثبت شد و نتیجه محاسبه قبلی منقضی گردید.`
        : `ردیف «${line.labelFa}» (${line.lineId}) در حافظه موقت اعمال شد.`
    );
    this.emit();
    return {
      ok: true,
      lineId: line.lineId,
      ...(updated.invalidatedSnapshot
        ? { invalidatedSnapshot: updated.invalidatedSnapshot }
        : {}),
    };
  }

  private compileLineDraft(
    draft: LineDraft
  ): CoordinatorResult<{ readonly line: EvaluationLineInput }> {
    const labelFa = draft.labelFa.trim();
    if (labelFa.length === 0) {
      return failCoordinator(
        'DRAFT_VALIDATION_FAILED',
        'عنوان فارسی ردیف ورودی باید وارد شود.',
        { field: 'line.labelFa' }
      );
    }

    const lineId = draft.editingLineId ?? this.adapters.ids.nextLineId();

    if (draft.kind === 'synthetic_simple_share') {
      return this.compileSimpleShareDraft(lineId, labelFa, draft);
    }
    if (draft.kind === 'synthetic_external_settlement_estimate') {
      return this.compileExternalSettlementDraft(lineId, labelFa, draft);
    }
    if (draft.kind === 'synthetic_installment_window_5d') {
      return this.compileInstallmentWindowDraft(lineId, labelFa, draft);
    }
    return this.compileMixedPoolDraft(lineId, labelFa, draft);
  }

  private compileSimpleShareDraft(
    lineId: string,
    labelFa: string,
    draft: SimpleShareLineDraft
  ): CoordinatorResult<{ readonly line: EvaluationLineInput }> {
    const ratioParsed = ExactRational.parse(draft.shareRatioText);
    if (!ratioParsed.ok) {
      return failCoordinator('DRAFT_VALIDATION_FAILED', ratioParsed.messageFa, {
        detailCode: ratioParsed.code,
        field: 'line.shareRatioText',
      });
    }
    if (ratioParsed.value.isNegative()) {
      return failCoordinator(
        'DRAFT_VALIDATION_FAILED',
        'نسبت سهم مصنوعی نمی‌تواند منفی باشد.',
        { field: 'line.shareRatioText' }
      );
    }

    const subjectFactRes = buildBooleanFactFromDraft({
      status: draft.subjectStatus,
      value: draft.subjectEligible,
      basisNoteFa: draft.subjectBasisNoteFa,
      ruleRef: draft.subjectRuleRef,
      unknownReasonFa: draft.subjectUnknownReasonFa,
      fieldPrefix: 'line.subject',
    });
    if (!subjectFactRes.ok) {
      return subjectFactRes;
    }

    if (draft.amountStatus === 'known') {
      const parsedMoney = parseMoneyDraft(draft.rawAmount, draft.unit, 'line.amount');
      if (!parsedMoney.ok) {
        return parsedMoney;
      }
      return {
        ok: true,
        line: {
          kind: 'synthetic_simple_share',
          lineId,
          labelFa,
          rawAmount: draft.rawAmount,
          unit: parsedMoney.money.unit,
          syntheticShareRatio: ratioParsed.value,
          subjectEligibleFact: subjectFactRes.fact,
        },
      };
    }

    const amountFactRes = buildMoneyFactFromDraft({
      status: draft.amountStatus,
      rawAmount: draft.rawAmount,
      unit: draft.unit,
      basisNoteFa: draft.amountBasisNoteFa,
      ruleRef: draft.amountRuleRef,
      unknownReasonFa: draft.amountUnknownReasonFa,
      fieldPrefix: 'line.amount',
    });
    if (!amountFactRes.ok) {
      return amountFactRes;
    }

    return {
      ok: true,
      line: {
        kind: 'synthetic_simple_share',
        lineId,
        labelFa,
        amountFact: amountFactRes.fact,
        syntheticShareRatio: ratioParsed.value,
        subjectEligibleFact: subjectFactRes.fact,
      },
    };
  }

  private compileExternalSettlementDraft(
    lineId: string,
    labelFa: string,
    draft: ExternalSettlementLineDraft
  ): CoordinatorResult<{ readonly line: EvaluationLineInput }> {
    const baseFactRes = buildMoneyFactFromDraft({
      status: draft.baseAmountStatus,
      rawAmount: draft.baseRawAmount,
      unit: draft.baseUnit,
      basisNoteFa: draft.baseBasisNoteFa,
      ruleRef: draft.baseRuleRef,
      unknownReasonFa: draft.baseUnknownReasonFa,
      fieldPrefix: 'line.baseAmount',
    });
    if (!baseFactRes.ok) {
      return baseFactRes;
    }

    const factorFactRes = buildRationalFactFromDraft({
      status: draft.factorStatus,
      rawText: draft.factorText,
      basisNoteFa: draft.factorBasisNoteFa,
      ruleRef: draft.factorRuleRef,
      unknownReasonFa: draft.factorUnknownReasonFa,
      fieldPrefix: 'line.factor',
    });
    if (!factorFactRes.ok) {
      return factorFactRes;
    }

    if (draft.scenarioKind === 'twelve_equal_installments_synthetic_1_120') {
      const total = Number.parseInt(draft.totalInstallments.trim(), 10);
      const doubtful = Number.parseInt(draft.doubtfulInstallmentCount.trim(), 10);
      if (!Number.isInteger(total) || total <= 0) {
        return failCoordinator(
          'DRAFT_VALIDATION_FAILED',
          'تعداد کل اقساط باید عدد صحیح مثبت باشد.',
          { field: 'line.totalInstallments' }
        );
      }
      if (!Number.isInteger(doubtful) || doubtful < 0) {
        return failCoordinator(
          'DRAFT_VALIDATION_FAILED',
          'تعداد اقساط مشکوک باید عدد صحیح نامنفی باشد.',
          { field: 'line.doubtfulInstallmentCount' }
        );
      }
      return {
        ok: true,
        line: {
          kind: 'synthetic_external_settlement_estimate',
          lineId,
          labelFa,
          scenarioKind: draft.scenarioKind,
          baseAmountFact: baseFactRes.fact,
          adjustmentFactorFact: factorFactRes.fact,
          installmentPlan: {
            totalInstallments: total,
            areInstallmentsEqual: draft.areInstallmentsEqual,
            doubtfulInstallmentCount: doubtful,
          },
        },
      };
    }

    return {
      ok: true,
      line: {
        kind: 'synthetic_external_settlement_estimate',
        lineId,
        labelFa,
        scenarioKind: draft.scenarioKind,
        baseAmountFact: baseFactRes.fact,
        adjustmentFactorFact: factorFactRes.fact,
      },
    };
  }

  private compileInstallmentWindowDraft(
    lineId: string,
    labelFa: string,
    draft: InstallmentWindowLineDraft
  ): CoordinatorResult<{ readonly line: EvaluationLineInput }> {
    const balanceRes = parseMoneyDraft(
      draft.yearEndRawAmount,
      draft.yearEndUnit,
      'line.yearEndBalance'
    );
    if (!balanceRes.ok) {
      return balanceRes;
    }
    if (draft.installments.length === 0) {
      return failCoordinator(
        'DRAFT_VALIDATION_FAILED',
        'حداقل یک قسط باید برای ردیف پنجره ۵ روزه ثبت شود.',
        { field: 'line.installments' }
      );
    }

    const items: InstallmentWindowItem[] = [];
    for (let i = 0; i < draft.installments.length; i++) {
      const row = draft.installments[i]!;
      if (row.installmentId.trim().length === 0 || row.labelFa.trim().length === 0) {
        return failCoordinator(
          'DRAFT_VALIDATION_FAILED',
          `شناسه و عنوان قسط شماره ${i + 1} باید وارد شوند.`,
          { field: `line.installments.${i}` }
        );
      }
      const amtRes = parseMoneyDraft(
        row.rawAmount,
        row.unit || draft.yearEndUnit,
        `line.installments.${i}`
      );
      if (!amtRes.ok) {
        return amtRes;
      }
      items.push({
        installmentId: row.installmentId.trim(),
        labelFa: row.labelFa.trim(),
        dueDate: row.dueDate.trim(),
        amount: amtRes.money,
      });
    }

    return {
      ok: true,
      line: {
        kind: 'synthetic_installment_window_5d',
        lineId,
        labelFa,
        yearEndBalance: balanceRes.money,
        installments: items,
      },
    };
  }

  private compileMixedPoolDraft(
    lineId: string,
    labelFa: string,
    draft: MixedPoolLineDraft
  ): CoordinatorResult<{ readonly line: EvaluationLineInput }> {
    const accountId = draft.accountId.trim();
    if (accountId.length === 0) {
      return failCoordinator(
        'DRAFT_VALIDATION_FAILED',
        'شناسه حساب برای ردیف منشأ مختلط باید وارد شود.',
        { field: 'line.accountId' }
      );
    }
    const origins = draft.distinctOriginsText
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
    if (origins.length === 0) {
      return failCoordinator(
        'DRAFT_VALIDATION_FAILED',
        'حداقل یک برچسب منشأ باید وارد شود (مثلاً khumsed, un_khumsed).',
        { field: 'line.distinctOriginsText' }
      );
    }
    const ruleRef = draft.explicitAllocationRuleRef.trim();
    return {
      ok: true,
      line: {
        kind: 'synthetic_mixed_pool',
        lineId,
        labelFa,
        accountId,
        distinctOrigins: origins,
        ...(ruleRef.length > 0 ? { explicitAllocationRuleRef: ruleRef } : {}),
      },
    };
  }

  public removeLine(
    caseId: string,
    lineId: string
  ): CoordinatorResult<{ readonly invalidatedSnapshot?: CalculationSnapshot }> {
    const slot = this.getSlot(caseId);
    if (!slot) {
      return failCoordinator('CASE_NOT_FOUND', `پرونده «${caseId}» یافت نشد.`);
    }
    const current = slot.service.getCaseInput();
    if (!current) {
      return failCoordinator('NO_ACTIVE_CASE', 'ورودی پرونده فعالی وجود ندارد.');
    }

    const updated = slot.service.updateCaseInput({
      ...current,
      lines: current.lines.filter((line) => line.lineId !== lineId),
    });
    if (!updated.ok) {
      const res = fromWorkspaceError<{ readonly invalidatedSnapshot?: CalculationSnapshot }>(
        updated.error
      );
      if (!res.ok) this.setFeedback(res.error);
      this.emit();
      return res;
    }

    slot.updatedAt = this.adapters.clock.nowIsoTimestamp();
    this.setFeedback(
      undefined,
      updated.invalidatedSnapshot
        ? 'ردیف حذف شد و نتیجه محاسبه قبلی منقضی گردید.'
        : 'ردیف از پرونده در حافظه موقت حذف شد.'
    );
    this.emit();
    return {
      ok: true,
      ...(updated.invalidatedSnapshot
        ? { invalidatedSnapshot: updated.invalidatedSnapshot }
        : {}),
    };
  }

  public addExchangeRateFromDraft(
    caseId: string
  ): CoordinatorResult<{ readonly rateId: string }> {
    const slot = this.getSlot(caseId);
    if (!slot) {
      return failCoordinator('CASE_NOT_FOUND', `پرونده «${caseId}» یافت نشد.`);
    }
    const current = slot.service.getCaseInput();
    if (!current) {
      return failCoordinator('NO_ACTIVE_CASE', 'ورودی پرونده فعالی وجود ندارد.');
    }

    const draft = slot.drafts.exchangeRate;
    if (!draft.fromUnit || !draft.toUnit) {
      const err = failCoordinator<{ readonly rateId: string }>(
        'DRAFT_VALIDATION_FAILED',
        'ارز مبدأ و ارز مقصد هر دو باید صریح انتخاب شوند.',
        { field: 'exchangeRate.unit' }
      );
      if (!err.ok) this.setFeedback(err.error);
      this.emit();
      return err;
    }
    const parsedRate = ExactRational.parse(draft.rateText);
    if (!parsedRate.ok || !parsedRate.value.isPositive()) {
      const err = failCoordinator<{ readonly rateId: string }>(
        'DRAFT_VALIDATION_FAILED',
        parsedRate.ok
          ? 'نرخ تبدیل جهت‌دار باید عدد مثبت بزرگ‌تر از صفر باشد.'
          : parsedRate.messageFa,
        { field: 'exchangeRate.rateText' }
      );
      if (!err.ok) this.setFeedback(err.error);
      this.emit();
      return err;
    }

    const rateId = this.adapters.ids.nextRateId();
    const record: ExchangeRateRecord = {
      rateId,
      version: '1.0.0-synthetic',
      fromUnit: draft.fromUnit,
      toUnit: draft.toUnit,
      rate: parsedRate.value,
      effectiveDate: draft.effectiveDate.trim(),
      source: draft.source.trim() || 'SYNTHETIC-MANUAL',
      basis: draft.basis,
    };

    const updated = slot.service.updateCaseInput({
      ...current,
      exchangeRates: [...(current.exchangeRates ?? []), record],
    });
    if (!updated.ok) {
      const res = fromWorkspaceError<{ readonly rateId: string }>(updated.error);
      if (!res.ok) this.setFeedback(res.error);
      this.emit();
      return res;
    }

    slot.updatedAt = this.adapters.clock.nowIsoTimestamp();
    slot.drafts = {
      ...slot.drafts,
      exchangeRate: {
        ...slot.drafts.exchangeRate,
        rateText: '',
      },
    };
    this.setFeedback(
      undefined,
      updated.invalidatedSnapshot
        ? 'نرخ تبدیل جهت‌دار ثبت شد و نتیجه محاسبه قبلی منقضی گردید.'
        : 'نرخ تبدیل جهت‌دار در حافظه موقت ثبت شد.'
    );
    this.emit();
    return { ok: true, rateId };
  }

  public removeExchangeRate(
    caseId: string,
    rateId: string
  ): CoordinatorResult<{ readonly rateId: string }> {
    const slot = this.getSlot(caseId);
    if (!slot) {
      return failCoordinator('CASE_NOT_FOUND', `پرونده «${caseId}» یافت نشد.`);
    }
    const current = slot.service.getCaseInput();
    if (!current) {
      return failCoordinator('NO_ACTIVE_CASE', 'ورودی پرونده فعالی وجود ندارد.');
    }

    const updated = slot.service.updateCaseInput({
      ...current,
      exchangeRates: (current.exchangeRates ?? []).filter((r) => r.rateId !== rateId),
    });
    if (!updated.ok) {
      const res = fromWorkspaceError<{ readonly rateId: string }>(updated.error);
      if (!res.ok) this.setFeedback(res.error);
      this.emit();
      return res;
    }

    slot.updatedAt = this.adapters.clock.nowIsoTimestamp();
    this.setFeedback(
      undefined,
      updated.invalidatedSnapshot
        ? 'نرخ تبدیل حذف شد و نتیجه محاسبه قبلی منقضی گردید.'
        : 'نرخ تبدیل حذف شد.'
    );
    this.emit();
    return { ok: true, rateId };
  }

  public toggleMarjaPackCoverage(
    caseId: string,
    marjaId: SelectedMarjaId,
    mode: 'default_synthetic' | 'empty_not_covered'
  ): CoordinatorResult<{ readonly pack: SyntheticMarjaPack }> {
    const slot = this.getSlot(caseId);
    if (!slot) {
      return failCoordinator('CASE_NOT_FOUND', `پرونده «${caseId}» یافت نشد.`);
    }
    const pack =
      mode === 'empty_not_covered'
        ? this.adapters.catalog.getEmptySyntheticPack(marjaId)
        : this.adapters.catalog
            .getDefaultSyntheticPacks()
            .find((p) => p.marjaId === marjaId) ??
          this.adapters.catalog.getEmptySyntheticPack(marjaId);

    const registered = slot.service.registerPack(pack);
    if (!registered.ok) {
      const res = fromWorkspaceError<{ readonly pack: SyntheticMarjaPack }>(
        registered.error
      );
      if (!res.ok) this.setFeedback(res.error);
      this.emit();
      return res;
    }

    slot.updatedAt = this.adapters.clock.nowIsoTimestamp();
    this.setFeedback(
      undefined,
      registered.invalidatedSnapshot
        ? `بسته مصنوعی ${pack.packId} تغییر کرد و نتیجه قبلی منقضی شد.`
        : `بسته مصنوعی ${pack.packId} در رجیستری این پرونده ثبت شد.`
    );
    this.emit();
    return { ok: true, pack: registered.pack };
  }

  // ---------------------------------------------------------------------------
  // Ledgers (Asset Lots, Atomic Transfers, Deductions, Mixed Pool Guard)
  // ---------------------------------------------------------------------------

  public addAssetLotFromDraft(
    caseId: string
  ): CoordinatorResult<{ readonly lot: AssetLot }> {
    const slot = this.getSlot(caseId);
    if (!slot) {
      return failCoordinator('CASE_NOT_FOUND', `پرونده «${caseId}» یافت نشد.`);
    }
    const draft = slot.drafts.assetLot;
    if (draft.accountId.trim().length === 0 || draft.labelFa.trim().length === 0) {
      const err = failCoordinator<{ readonly lot: AssetLot }>(
        'DRAFT_VALIDATION_FAILED',
        'شناسه حساب و عنوان جزء دارایی هر دو باید وارد شوند.',
        { field: 'assetLot' }
      );
      if (!err.ok) this.setFeedback(err.error);
      this.emit();
      return err;
    }
    const moneyRes = parseMoneyDraft(draft.rawAmount, draft.unit, 'assetLot');
    if (!moneyRes.ok) {
      this.setFeedback(moneyRes.error);
      this.emit();
      return moneyRes;
    }

    const lot: AssetLot = {
      lotId: this.adapters.ids.nextLotId(),
      accountId: draft.accountId.trim(),
      labelFa: draft.labelFa.trim(),
      originStatus: draft.originStatus,
      initialAmount: moneyRes.money,
      remainingAmount: moneyRes.money,
    };

    const res = slot.service.addAssetLot(lot);
    if (!res.ok) {
      const err = fromWorkspaceError<{ readonly lot: AssetLot }>(res.error);
      if (!err.ok) this.setFeedback(err.error);
      this.emit();
      return err;
    }

    slot.updatedAt = this.adapters.clock.nowIsoTimestamp();
    slot.drafts = {
      ...slot.drafts,
      assetLot: { ...slot.drafts.assetLot, labelFa: '', rawAmount: '' },
    };
    this.setFeedback(
      undefined,
      res.invalidatedSnapshot
        ? `جزء دارایی «${res.lot.labelFa}» ثبت شد و نتیجه محاسبه قبلی منقضی گردید.`
        : `جزء دارایی «${res.lot.labelFa}» (${res.lot.lotId}) در دفتر دارایی ثبت شد.`
    );
    this.emit();
    return { ok: true, lot: res.lot };
  }

  public transferBetweenAccountsFromDraft(
    caseId: string
  ): CoordinatorResult<{ readonly eventId: string }> {
    const slot = this.getSlot(caseId);
    if (!slot) {
      return failCoordinator('CASE_NOT_FOUND', `پرونده «${caseId}» یافت نشد.`);
    }
    const draft = slot.drafts.transfer;
    const moneyRes = parseMoneyDraft(draft.rawAmount, draft.unit, 'transfer');
    if (!moneyRes.ok) {
      this.setFeedback(moneyRes.error);
      this.emit();
      return moneyRes;
    }

    const eventId = this.adapters.ids.nextEventId();
    const destinationLotId = this.adapters.ids.nextLotId();
    const res = slot.service.transferBetweenAccounts({
      eventId,
      occurredAt: this.adapters.clock.nowIsoTimestamp(),
      sourceLotId: draft.sourceLotId.trim(),
      fromAccountId: draft.fromAccountId.trim(),
      toAccountId: draft.toAccountId.trim(),
      destinationLotId,
      amount: moneyRes.money,
      ...(draft.labelFa.trim().length > 0 ? { labelFa: draft.labelFa.trim() } : {}),
    });

    if (!res.ok) {
      const err = fromWorkspaceError<{ readonly eventId: string }>(res.error);
      if (!err.ok) this.setFeedback(err.error);
      this.emit();
      return err;
    }

    slot.updatedAt = this.adapters.clock.nowIsoTimestamp();
    slot.drafts = {
      ...slot.drafts,
      transfer: { ...slot.drafts.transfer, rawAmount: '', labelFa: '' },
    };
    this.setFeedback(
      undefined,
      res.invalidatedSnapshot
        ? `انتقال اتمی (${eventId}) ثبت شد و نتیجه محاسبه قبلی منقضی گردید.`
        : `انتقال اتمی (${eventId}) بدون دوباره‌شماری در دفتر دارایی ثبت شد.`
    );
    this.emit();
    return { ok: true, eventId };
  }

  public applyDeductionFromDraft(
    caseId: string
  ): CoordinatorResult<{ readonly deductionId: string }> {
    const slot = this.getSlot(caseId);
    if (!slot) {
      return failCoordinator('CASE_NOT_FOUND', `پرونده «${caseId}» یافت نشد.`);
    }
    const draft = slot.drafts.deduction;
    const balanceRes = parseMoneyDraft(
      draft.currentBalanceRaw,
      draft.unit,
      'deduction.balance'
    );
    if (!balanceRes.ok) {
      this.setFeedback(balanceRes.error);
      this.emit();
      return balanceRes;
    }
    const amountRes = parseMoneyDraft(
      draft.deductionAmountRaw,
      draft.unit,
      'deduction.amount'
    );
    if (!amountRes.ok) {
      this.setFeedback(amountRes.error);
      this.emit();
      return amountRes;
    }

    const deductionId =
      draft.deductionId.trim().length > 0
        ? draft.deductionId.trim()
        : this.adapters.ids.nextDeductionId();

    const res = slot.service.applyDeduction({
      deductionId,
      targetLineId: draft.targetLineId.trim(),
      currentBalance: balanceRes.money,
      deductionAmount: amountRes.money,
      reasonFa: draft.reasonFa.trim(),
    });
    if (!res.ok) {
      const err = fromWorkspaceError<{ readonly deductionId: string }>(res.error);
      if (!err.ok) this.setFeedback(err.error);
      this.emit();
      return err;
    }

    slot.updatedAt = this.adapters.clock.nowIsoTimestamp();
    slot.drafts = {
      ...slot.drafts,
      deduction: {
        ...slot.drafts.deduction,
        deductionId: '',
        deductionAmountRaw: '',
        reasonFa: '',
      },
    };
    this.setFeedback(
      undefined,
      res.invalidatedSnapshot
        ? `کسر (${deductionId}) در دفتر کسور ثبت شد و نتیجه محاسبه قبلی منقضی گردید.`
        : `کسر (${deductionId}) در دفتر کسور ثبت شد.`
    );
    this.emit();
    return { ok: true, deductionId };
  }

  public checkMixedPoolWithdrawal(
    caseId: string
  ): CoordinatorResult<{ readonly result: MixedPoolWithdrawalResult }> {
    const slot = this.getSlot(caseId);
    if (!slot) {
      return failCoordinator('CASE_NOT_FOUND', `پرونده «${caseId}» یافت نشد.`);
    }
    const accountId = slot.drafts.mixedPoolCheck.accountId.trim();
    const ruleRef = slot.drafts.mixedPoolCheck.explicitAllocationRuleRef.trim();
    const result = slot.service.checkMixedPoolWithdrawal(
      accountId,
      ruleRef.length > 0 ? ruleRef : undefined
    );
    slot.lastMixedPoolCheck = result;
    this.setFeedback(
      undefined,
      result.ok
        ? 'بررسی حساب مختلط: برداشت مجاز با وضعیت روشن.'
        : result.messageFa
    );
    this.emit();
    return { ok: true, result };
  }

  // ---------------------------------------------------------------------------
  // Calculation, Report, JSON Export/Import & Imported Report Verification
  // ---------------------------------------------------------------------------

  public calculate(
    caseId: string
  ): CoordinatorResult<{
    readonly snapshot: CalculationSnapshot;
    readonly supersededPrevious?: CalculationSnapshot;
  }> {
    const slot = this.getSlot(caseId);
    if (!slot) {
      return failCoordinator('CASE_NOT_FOUND', `پرونده «${caseId}» یافت نشد.`);
    }

    const evaluatedAt = this.adapters.clock.nowIsoTimestamp();
    const res = slot.service.calculate({ evaluatedAt });
    if (!res.ok) {
      const err = fromWorkspaceError<{
        readonly snapshot: CalculationSnapshot;
        readonly supersededPrevious?: CalculationSnapshot;
      }>(res.error);
      if (!err.ok) this.setFeedback(err.error);
      this.emit();
      return err;
    }

    slot.updatedAt = evaluatedAt;
    const report = slot.service.renderPersianReport(res.snapshot.snapshotId);
    if (report.ok) {
      slot.lastReportText = {
        snapshotId: report.snapshotId,
        reportFa: report.reportFa,
      };
    }

    this.setFeedback(
      undefined,
      `محاسبه مصنوعی نسخه ${res.snapshot.version} (${res.snapshot.snapshotId}) در حافظه موقت اجرا شد.`
    );
    this.emit();
    return {
      ok: true,
      snapshot: res.snapshot,
      ...(res.supersededPrevious
        ? { supersededPrevious: res.supersededPrevious }
        : {}),
    };
  }

  public renderPersianReport(
    caseId: string,
    snapshotId?: string
  ): CoordinatorResult<{ readonly snapshotId: string; readonly reportFa: string }> {
    const slot = this.getSlot(caseId);
    if (!slot) {
      return failCoordinator('CASE_NOT_FOUND', `پرونده «${caseId}» یافت نشد.`);
    }
    const res = slot.service.renderPersianReport(snapshotId);
    if (!res.ok) {
      const err = fromWorkspaceError<{
        readonly snapshotId: string;
        readonly reportFa: string;
      }>(res.error);
      if (!err.ok) this.setFeedback(err.error);
      this.emit();
      return err;
    }
    slot.lastReportText = { snapshotId: res.snapshotId, reportFa: res.reportFa };
    this.setFeedback(undefined, `گزارش متنی فارسی برای ${res.snapshotId} آماده شد.`);
    this.emit();
    return { ok: true, snapshotId: res.snapshotId, reportFa: res.reportFa };
  }

  public exportJson(
    caseId: string,
    documentKind: InterchangeDocumentKind,
    options: {
      readonly pretty?: boolean;
      readonly includePacks?: boolean;
      readonly includeLedgers?: boolean;
      readonly includeSnapshots?: boolean;
      readonly includeSourceCaseInput?: boolean;
    } = {}
  ): CoordinatorResult<{ readonly json: string }> {
    const slot = this.getSlot(caseId);
    if (!slot) {
      return failCoordinator('CASE_NOT_FOUND', `پرونده «${caseId}» یافت نشد.`);
    }

    const exportedAt = this.adapters.clock.nowIsoTimestamp();
    let res: WorkspaceResult<{ readonly json: string }>;
    if (documentKind === 'synthetic_case_input') {
      res = slot.service.exportCaseInputJson({
        exportedAt,
        pretty: options.pretty ?? true,
        includePacks: options.includePacks ?? true,
        includeLedgers: options.includeLedgers ?? true,
        includeExpectedPackVersions: true,
      });
    } else if (documentKind === 'synthetic_calculation_report') {
      res = slot.service.exportCalculationReportJson({
        exportedAt,
        pretty: options.pretty ?? true,
        includeSourceCaseInput: options.includeSourceCaseInput ?? true,
      });
    } else {
      res = slot.service.exportWorkspaceBundleJson({
        exportedAt,
        pretty: options.pretty ?? true,
        includePacks: options.includePacks ?? true,
        includeLedgers: options.includeLedgers ?? true,
        includeSnapshots: options.includeSnapshots ?? true,
      });
    }

    if (!res.ok) {
      const err = fromWorkspaceError<{ readonly json: string }>(res.error);
      if (!err.ok) this.setFeedback(err.error);
      this.emit();
      return err;
    }

    slot.lastExport = {
      documentKind,
      exportedAt,
      json: res.json,
      isEncryptedOrSigned: false,
    };
    this.setFeedback(
      undefined,
      'خروجی JSON مصنوعی تولید شد. توجه: این متن غیررمزنگاری‌شده است و پشتیبان امن محسوب نمی‌شود.'
    );
    this.emit();
    return { ok: true, json: res.json };
  }

  public importJson(
    caseId: string,
    jsonText: string,
    options: WorkspaceImportOptions = {}
  ): CoordinatorResult<{
    readonly documentKind: InterchangeDocumentKind;
    readonly replacedWorkspace: boolean;
    readonly packsReplaced: boolean;
    readonly invalidatedSnapshot?: CalculationSnapshot;
    readonly warningsFa: readonly string[];
  }> {
    const slot = this.getSlot(caseId);
    if (!slot) {
      return failCoordinator('CASE_NOT_FOUND', `پرونده «${caseId}» یافت نشد.`);
    }

    if (options.onDifferentCaseId === 'replace_workspace') {
      const preDecoded = decodeInterchangeJson(jsonText, options.decodeOptions);
      if (preDecoded.ok) {
        const incomingId =
          preDecoded.envelope.documentKind === 'synthetic_calculation_report'
            ? preDecoded.envelope.payload.sourceCaseInput?.caseId ??
              preDecoded.envelope.payload.snapshots[0]!.caseId
            : preDecoded.envelope.payload.caseInput.caseId;
        if (incomingId !== slot.caseId && this.slots.has(incomingId)) {
          const err = failCoordinator<{
            readonly documentKind: InterchangeDocumentKind;
            readonly replacedWorkspace: boolean;
            readonly packsReplaced: boolean;
            readonly invalidatedSnapshot?: CalculationSnapshot;
            readonly warningsFa: readonly string[];
          }>(
            'CASE_ALREADY_EXISTS',
            `شناسه پرونده سند واردشده («${incomingId}») متعلق به پرونده دیگری در فهرست حافظه است؛ برای جلوگیری از اختلاط پرونده‌ها جایگزینی روی این پرونده مسدود شد.`
          );
          if (!err.ok) this.setFeedback(err.error);
          this.emit();
          return err;
        }
      }
    }

    const res = slot.service.importJson(jsonText, options);
    if (!res.ok) {
      const err = fromWorkspaceError<{
        readonly documentKind: InterchangeDocumentKind;
        readonly replacedWorkspace: boolean;
        readonly packsReplaced: boolean;
        readonly invalidatedSnapshot?: CalculationSnapshot;
        readonly warningsFa: readonly string[];
      }>(res.error);
      if (!err.ok) this.setFeedback(err.error);
      this.emit();
      return err;
    }

    const updatedInput = slot.service.getCaseInput();
    const importedReport = slot.service.getImportedReport();
    const resolvedId = updatedInput?.caseId ?? importedReport.snapshots[0]?.caseId ?? slot.caseId;
    {
      if (resolvedId !== slot.caseId) {
        // Explicit replace_workspace changed the caseId inside this slot: update index cleanly
        const oldId = slot.caseId;
        this.slots.delete(oldId);
        const orderIdx = this.caseOrder.indexOf(oldId);
        const targetId = resolvedId;
        slot.caseId = targetId;
        this.slots.set(targetId, slot);
        if (orderIdx !== -1) {
          this.caseOrder[orderIdx] = targetId;
        }
        if (this.activeCaseId === oldId) {
          this.activeCaseId = targetId;
        }
      }
      if (updatedInput) slot.drafts = {
        ...slot.drafts,
        meta: createMetaDraftFromRequest(updatedInput),
      };
    }
    if (res.replacedWorkspace) {
      const draftInput = updatedInput ?? importedReport.sourceCaseInput ?? {
        caseId: resolvedId, evaluatedAt: this.adapters.clock.nowIsoTimestamp(),
        taqlidContext: importedReport.snapshots[0]!.taqlidContext, lines: [],
      };
      slot.drafts = createInitialCaseDraftBundle(draftInput);
      slot.lastExport = undefined;
      slot.lastReportText = undefined;
      slot.lastMixedPoolCheck = undefined;
    }

    slot.updatedAt = this.adapters.clock.nowIsoTimestamp();
    const warningSuffix =
      res.warningsFa.length > 0 ? ` (${res.warningsFa.join(' | ')})` : '';
    this.setFeedback(
      undefined,
      `ورود JSON (${res.documentKind}) انجام شد.${warningSuffix}`
    );
    this.emit();
    return {
      ok: true,
      documentKind: res.documentKind,
      replacedWorkspace: res.replacedWorkspace,
      packsReplaced: res.packsReplaced,
      ...(res.invalidatedSnapshot
        ? { invalidatedSnapshot: res.invalidatedSnapshot }
        : {}),
      warningsFa: res.warningsFa,
    };
  }

  public importJsonAsNewCase(
    jsonText: string,
    titleFa: string,
    options: Pick<WorkspaceImportOptions, 'packPolicy' | 'decodeOptions'> = {}
  ): CoordinatorResult<{
    readonly caseId: string;
    readonly documentKind: InterchangeDocumentKind;
    readonly warningsFa: readonly string[];
  }> {
    const decoded = decodeInterchangeJson(jsonText, options.decodeOptions);
    if (!decoded.ok) {
      const err = failCoordinator<{
        readonly caseId: string;
        readonly documentKind: InterchangeDocumentKind;
        readonly warningsFa: readonly string[];
      }>('IMPORT_FAILED', decoded.error.messageFa, {
        detailCode: decoded.error.code,
        path: decoded.error.path,
      });
      if (!err.ok) this.setFeedback(err.error);
      this.emit();
      return err;
    }

    const incomingCaseId =
      decoded.envelope.documentKind === 'synthetic_calculation_report'
        ? decoded.envelope.payload.sourceCaseInput?.caseId ??
          decoded.envelope.payload.snapshots[0]!.caseId
        : decoded.envelope.payload.caseInput.caseId;

    if (this.slots.has(incomingCaseId)) {
      const err = failCoordinator<{
        readonly caseId: string;
        readonly documentKind: InterchangeDocumentKind;
        readonly warningsFa: readonly string[];
      }>(
        'CASE_ALREADY_EXISTS',
        `پرونده‌ای با شناسه «${incomingCaseId}» هم‌اکنون در فهرست حافظه وجود دارد؛ برای جلوگیری از تداخل پرونده‌ها، همان پرونده را انتخاب کرده و ورود را با سیاست صریح انجام دهید.`
      );
      if (!err.ok) this.setFeedback(err.error);
      this.emit();
      return err;
    }

    const service = this.createFreshService();
    const imported = service.importJson(jsonText, {
      onDifferentCaseId: 'reject',
      packPolicy: options.packPolicy ?? 'keep_current_reject_bundled',
      ...(options.decodeOptions ? { decodeOptions: options.decodeOptions } : {}),
    });
    if (!imported.ok) {
      const err = fromWorkspaceError<{
        readonly caseId: string;
        readonly documentKind: InterchangeDocumentKind;
        readonly warningsFa: readonly string[];
      }>(imported.error);
      if (!err.ok) this.setFeedback(err.error);
      this.emit();
      return err;
    }

    const now = this.adapters.clock.nowIsoTimestamp();
    const caseInput = service.getCaseInput();
    const fallbackRequest: SyntheticEvaluationRequest = caseInput ?? {
      caseId: incomingCaseId,
      evaluatedAt: now,
      taqlidContext: {
        primaryMarjaId: 'khamenei',
        effectiveDate: this.adapters.clock.todayIsoDate(),
        periodPolicy: {
          periodId: `${incomingCaseId}-PERIOD`,
          periodMode: 'single_annual',
          calendarSystem: 'jalali',
          periodStartDate: '2025-03-21',
          periodEndDate: '2026-03-21',
        },
      },
      lines: [],
    };

    const resolvedTitle =
      titleFa.trim().length > 0 ? titleFa.trim() : `پرونده واردشده (${incomingCaseId})`;

    const slot: CaseSlot = {
      caseId: incomingCaseId,
      titleFa: resolvedTitle,
      createdAt: now,
      updatedAt: now,
      service,
      drafts: createInitialCaseDraftBundle(fallbackRequest),
    };

    this.slots.set(incomingCaseId, slot);
    this.caseOrder.push(incomingCaseId);
    this.activeCaseId = incomingCaseId;
    this.setFeedback(
      undefined,
      `سند JSON در پرونده جدید «${resolvedTitle}» (${incomingCaseId}) در حافظه موقت وارد شد.`
    );
    this.emit();
    return {
      ok: true,
      caseId: incomingCaseId,
      documentKind: imported.documentKind,
      warningsFa: imported.warningsFa,
    };
  }

  public verifyImportedReport(
    caseId: string,
    options: VerifyImportedReportOptions = {}
  ): CoordinatorResult<{ readonly result: WorkspaceVerificationResult }> {
    const slot = this.getSlot(caseId);
    if (!slot) {
      return failCoordinator('CASE_NOT_FOUND', `پرونده «${caseId}» یافت نشد.`);
    }

    const res = slot.service.verifyImportedReport(options);
    if (!res.ok) {
      const err = fromWorkspaceError<{ readonly result: WorkspaceVerificationResult }>(
        res.error
      );
      if (!err.ok) this.setFeedback(err.error);
      this.emit();
      return err;
    }

    slot.updatedAt = this.adapters.clock.nowIsoTimestamp();
    this.setFeedback(
      undefined,
      res.result.verification.matched
        ? 'تطبیق فنی گزارش واردشده با بازمحاسبه مستقل مطابق بود. توجه: گزارش واردشده همچنان غیرفتوایی، غیرتأییدعلمی و غیرقبضی است.'
        : 'گزارش واردشده با بازمحاسبه مستقل تفاوت دارد (جزئیات مغایرت‌ها ثبت شد).'
    );
    this.emit();
    return { ok: true, result: res.result };
  }
}
