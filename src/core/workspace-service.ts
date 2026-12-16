/**
 * Standalone, purely in-memory coordinator service for the KhumsYar P0 synthetic core.
 *
 * Orchestrates existing P0 core modules (engine, pack registry, asset/deduction ledgers,
 * Persian text reporter, and JSON interchange) with strict atomicity, explicit
 * dependencies, deterministic execution, and complete object-ownership isolation.
 *
 * STRICT GUARDRAILS:
 * - Zero UI, DOM, browser, React, Capacitor, filesystem, network, DB, or encryption logic.
 * - Zero system clock calls, zero randomness, zero global mutable state.
 * - Zero new fiqh rules; never coerces unknown facts to 0 or false; never borrows rules
 *   across maraji.
 * - Imported calculation reports remain unverified synthetic artifacts and never become
 *   real fatwas, scientific approvals, official receipts, or executed settlements.
 */

import { immutableCopy } from './immutable.js';
import {
  type DecodeInterchangeOptions,
  type InterchangeDocumentKind,
  type InterchangeError,
  type SerializedAssetLedgerData,
  type SerializedDeductionLedgerData,
  type SnapshotVerificationResult,
  type SyntheticWorkspaceState,
  UNVERIFIED_IMPORTED_REPORT_STATUS,
  decodeInterchangeJson,
  encodeCalculationReportJson,
  encodeCaseInputJson,
  encodeWorkspaceBundleJson,
  restoreWorkspaceStateFromJson,
  verifyImportedSnapshot,
} from './interchange.js';
import {
  type AppliedDeduction,
  type ApplyDeductionResult,
  AssetLedger,
  type AssetLot,
  DeductionLedger,
  type MixedPoolWithdrawalResult,
  type TransferResult,
} from './ledger.js';
import {
  SELECTED_MARAJI_IDS,
  type SelectedMarjaId,
  type SyntheticMarjaPack,
  SyntheticPackRegistry,
  type TaqlidContext,
} from './maraji.js';
import { type MoneyAmount } from './money.js';
import { renderPersianTextReport } from './report-fa.js';
import {
  type CalculationSnapshot,
  type SyntheticEvaluationRequest,
  computeDeterministicFingerprint,
  evaluateSyntheticCase,
} from './synthetic-engine.js';

export type WorkspaceServiceErrorCode =
  | 'INVALID_INPUT'
  | 'CASE_ALREADY_EXISTS'
  | 'NO_ACTIVE_CASE'
  | 'CASE_ID_MISMATCH'
  | 'INVALID_PACK'
  | 'PACK_REPLACEMENT_NOT_ALLOWED'
  | 'LEDGER_OPERATION_FAILED'
  | 'INVALID_SNAPSHOT_ID'
  | 'DUPLICATE_SNAPSHOT_ID'
  | 'CALCULATION_FAILED'
  | 'NO_SNAPSHOTS_AVAILABLE'
  | 'SNAPSHOT_NOT_FOUND'
  | 'EXPORT_FAILED'
  | 'IMPORT_FAILED'
  | 'NO_IMPORTED_REPORT'
  | 'MISSING_VERIFICATION_INPUT'
  | 'VERIFICATION_FAILED';

export interface WorkspaceServiceError {
  readonly code: WorkspaceServiceErrorCode;
  readonly messageFa: string;
  readonly detailCode?: string;
  readonly path?: string;
  readonly interchangeError?: InterchangeError;
}

export type WorkspaceResult<T> =
  | ({ readonly ok: true } & T)
  | { readonly ok: false; readonly error: WorkspaceServiceError };

export type SnapshotIdFactory = (params: {
  readonly caseId: string;
  readonly version: number;
}) => string;

export interface WorkspaceServiceOptions {
  readonly initialPacks?: readonly SyntheticMarjaPack[];
  readonly createSnapshotId?: SnapshotIdFactory;
}

export type CaseConflictPolicy = 'reject' | 'replace_workspace';

export type PackImportPolicy =
  | 'keep_current_reject_bundled'
  | 'keep_current_ignore_bundled'
  | 'replace_explicitly';

export interface WorkspaceImportOptions {
  readonly onDifferentCaseId?: CaseConflictPolicy;
  readonly packPolicy?: PackImportPolicy;
  readonly decodeOptions?: DecodeInterchangeOptions;
}

export interface WorkspaceVerificationResult {
  readonly verifiedSnapshotId: string;
  readonly inputSource: 'current_workspace_case' | 'imported_report_source_input';
  readonly reportTrustStatusAfterVerification: typeof UNVERIFIED_IMPORTED_REPORT_STATUS;
  readonly remainsNonAuthoritative: true;
  readonly isRealFatwa: false;
  readonly isScientificApproval: false;
  readonly isOfficialReceiptOrSettlement: false;
  readonly verification: SnapshotVerificationResult;
}

export interface ImportedReportState {
  readonly trustStatus: 'none' | typeof UNVERIFIED_IMPORTED_REPORT_STATUS;
  readonly snapshots: readonly CalculationSnapshot[];
  readonly sourceCaseInput?: SyntheticEvaluationRequest;
  readonly sourceDocumentKind?: InterchangeDocumentKind;
  readonly lastVerification?: WorkspaceVerificationResult;
}

export interface WorkspaceViewSnapshot {
  readonly caseInput?: SyntheticEvaluationRequest;
  readonly activeSnapshot?: CalculationSnapshot;
  readonly snapshotHistory: readonly CalculationSnapshot[];
  readonly hasPendingRecalculation: boolean;
  readonly registeredPacks: readonly SyntheticMarjaPack[];
  readonly assetLedger: SerializedAssetLedgerData;
  readonly deductionLedger: SerializedDeductionLedgerData;
  readonly importedReport: ImportedReportState;
}

export interface CreateCaseOptions {
  readonly replaceExisting?: boolean;
}

export interface CalculateOptions {
  readonly evaluatedAt: string;
  readonly snapshotId?: string;
}

export interface ExportCaseInputOptions {
  readonly exportedAt?: string;
  readonly pretty?: boolean;
  readonly includePacks?: boolean;
  readonly includeLedgers?: boolean;
  readonly includeExpectedPackVersions?: boolean;
}

export interface ExportCalculationReportOptions {
  readonly exportedAt?: string;
  readonly pretty?: boolean;
  readonly includeSourceCaseInput?: boolean;
  readonly snapshotIds?: readonly string[];
}

export interface ExportWorkspaceBundleOptions {
  readonly exportedAt?: string;
  readonly pretty?: boolean;
  readonly includePacks?: boolean;
  readonly includeLedgers?: boolean;
  readonly includeSnapshots?: boolean;
}

export interface VerifyImportedReportOptions {
  readonly snapshotId?: string;
  readonly useImportedSourceInput?: boolean;
}

export interface TransferBetweenAccountsParams {
  readonly eventId: string;
  readonly occurredAt: string;
  readonly sourceLotId: string;
  readonly fromAccountId: string;
  readonly toAccountId: string;
  readonly destinationLotId: string;
  readonly amount: MoneyAmount;
  readonly labelFa?: string;
}

export interface ApplyDeductionParams {
  readonly deductionId: string;
  readonly targetLineId: string;
  readonly currentBalance: MoneyAmount;
  readonly deductionAmount: MoneyAmount;
  readonly reasonFa: string;
}

function defaultSnapshotIdFactory(params: {
  readonly caseId: string;
  readonly version: number;
}): string {
  return `${params.caseId}-snap-v${params.version}`;
}

function isPlainRecord(value: unknown): boolean {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function fail<T>(
  code: WorkspaceServiceErrorCode,
  messageFa: string,
  extra?: {
    readonly detailCode?: string;
    readonly path?: string;
    readonly interchangeError?: InterchangeError;
  }
): WorkspaceResult<T> {
  return immutableCopy({
    ok: false,
    error: {
      code,
      messageFa,
      ...(extra?.detailCode !== undefined ? { detailCode: extra.detailCode } : {}),
      ...(extra?.path !== undefined ? { path: extra.path } : {}),
      ...(extra?.interchangeError !== undefined
        ? { interchangeError: extra.interchangeError }
        : {}),
    },
  });
}

function listOrderedPacks(registry: SyntheticPackRegistry): readonly SyntheticMarjaPack[] {
  const packs: SyntheticMarjaPack[] = [];
  for (const marjaId of SELECTED_MARAJI_IDS) {
    const pack = registry.getPackForMarja(marjaId);
    if (pack) {
      packs.push(pack);
    }
  }
  return packs;
}

function snapshotAssetLedgerData(ledger: AssetLedger): SerializedAssetLedgerData {
  return {
    lots: [...ledger.getAllLots()],
    transferEvents: [...ledger.getTransferEvents()],
  };
}

function snapshotDeductionLedgerData(ledger: DeductionLedger): SerializedDeductionLedgerData {
  return {
    appliedDeductions: [...ledger.getAppliedDeductions()],
  };
}

function computeEffectiveCaseInputKey(caseInput: SyntheticEvaluationRequest): string {
  return computeDeterministicFingerprint({
    caseId: caseInput.caseId,
    taqlidContext: caseInput.taqlidContext,
    exchangeRates: caseInput.exchangeRates ?? [],
    lines: caseInput.lines,
  });
}

function computeRelevantPacksKey(
  registry: SyntheticPackRegistry,
  taqlidContext: TaqlidContext
): string {
  const relevantIds: SelectedMarjaId[] = [taqlidContext.primaryMarjaId];
  if (taqlidContext.baqaPermissionMarjaId) {
    relevantIds.push(taqlidContext.baqaPermissionMarjaId);
  }
  if (taqlidContext.precautionFallbackMarjaId) {
    relevantIds.push(taqlidContext.precautionFallbackMarjaId);
  }
  const uniqueSorted = Array.from(new Set(relevantIds)).sort();
  return computeDeterministicFingerprint(
    uniqueSorted.map((id) => ({
      marjaId: id,
      pack: registry.getPackForMarja(id) ?? null,
    }))
  );
}

function computeAllPacksKey(registry: SyntheticPackRegistry): string {
  return computeDeterministicFingerprint(listOrderedPacks(registry));
}

function computeLedgersKey(assetLedger: AssetLedger, deductionLedger: DeductionLedger): string {
  return computeDeterministicFingerprint({
    assetLedger: snapshotAssetLedgerData(assetLedger),
    deductionLedger: snapshotDeductionLedgerData(deductionLedger),
  });
}

function buildValidatedRegistry(
  packs: readonly SyntheticMarjaPack[]
): WorkspaceResult<{ readonly registry: SyntheticPackRegistry }> {
  if (!Array.isArray(packs)) {
    return fail('INVALID_PACK', 'فهرست بسته‌های مصنوعی باید آرایه معتبر باشد.');
  }
  const seenMaraji = new Set<SelectedMarjaId>();
  const seenPackIds = new Set<string>();
  for (const pack of packs) {
    if (!isPlainRecord(pack)) {
      return fail('INVALID_PACK', 'هر بسته مصنوعی باید یک شیء معتبر باشد.');
    }
    if (seenMaraji.has(pack.marjaId as SelectedMarjaId)) {
      return fail(
        'INVALID_PACK',
        `بیش از یک بسته برای مرجع «${String(pack.marjaId)}» در یک فهرست مجاز نیست.`
      );
    }
    seenMaraji.add(pack.marjaId as SelectedMarjaId);
    if (typeof pack.packId === 'string' && pack.packId.trim().length > 0) {
      if (seenPackIds.has(pack.packId)) {
        return fail('INVALID_PACK', `شناسه بسته «${pack.packId}» تکراری است.`);
      }
      seenPackIds.add(pack.packId);
    }
  }

  try {
    const registry = new SyntheticPackRegistry(packs);
    return { ok: true, registry };
  } catch (err) {
    return fail(
      'INVALID_PACK',
      `اعتبارسنجی بسته مصنوعی ناموفق بود: ${err instanceof Error ? err.message : String(err)}`
    );
  }
}

/**
 * Reuses interchange encoding + strict closed-schema decoding to validate and
 * create an owned deeply-frozen copy of SyntheticEvaluationRequest without
 * duplicating schema rules or mutating/freezing caller-owned inputs.
 */
function validateAndOwnCaseInput(
  request: SyntheticEvaluationRequest
): WorkspaceResult<{ readonly caseInput: SyntheticEvaluationRequest }> {
  if (!isPlainRecord(request)) {
    return fail('INVALID_INPUT', 'ورودی پرونده مصنوعی باید یک شیء معتبر باشد.');
  }
  try {
    const json = encodeCaseInputJson({ caseInput: request });
    const decoded = decodeInterchangeJson(json);
    if (!decoded.ok) {
      return fail('INVALID_INPUT', decoded.error.messageFa, {
        detailCode: decoded.error.code,
        path: decoded.error.path,
        interchangeError: decoded.error,
      });
    }
    if (decoded.envelope.documentKind !== 'synthetic_case_input') {
      return fail('INVALID_INPUT', 'ساختار ورودی پرونده مصنوعی معتبر نیست.');
    }
    return { ok: true, caseInput: decoded.envelope.payload.caseInput };
  } catch (err) {
    return fail(
      'INVALID_INPUT',
      `ورودی پرونده مصنوعی نامعتبر است: ${err instanceof Error ? err.message : String(err)}`
    );
  }
}

const EMPTY_IMPORTED_REPORT: ImportedReportState = immutableCopy({
  trustStatus: 'none',
  snapshots: [],
});

export class P0WorkspaceService {
  private caseInput: SyntheticEvaluationRequest | undefined = undefined;
  private packRegistry: SyntheticPackRegistry;
  private assetLedger: AssetLedger = new AssetLedger();
  private deductionLedger: DeductionLedger = new DeductionLedger();
  private snapshots: CalculationSnapshot[] = [];
  private importedReport: ImportedReportState = EMPTY_IMPORTED_REPORT;
  private readonly createSnapshotId: SnapshotIdFactory;

  public constructor(options: WorkspaceServiceOptions = {}) {
    if (!isPlainRecord(options)) {
      throw new TypeError('WorkspaceServiceOptions must be an object.');
    }
    if (
      options.createSnapshotId !== undefined &&
      typeof options.createSnapshotId !== 'function'
    ) {
      throw new TypeError('WorkspaceServiceOptions.createSnapshotId must be a function.');
    }
    this.createSnapshotId = options.createSnapshotId ?? defaultSnapshotIdFactory;
    const initialPacks = options.initialPacks ?? [];
    const built = buildValidatedRegistry(initialPacks);
    if (!built.ok) {
      throw new Error(built.error.messageFa);
    }
    this.packRegistry = built.registry;
  }

  private invalidateActiveSnapshot(reasonFa: string): CalculationSnapshot | undefined {
    const activeIndex = this.snapshots.findIndex((s) => s.status === 'active');
    if (activeIndex === -1) {
      return undefined;
    }
    const currentActive = this.snapshots[activeIndex]!;
    const invalidated: CalculationSnapshot = immutableCopy({
      ...currentActive,
      status: 'superseded',
      invalidationReasonFa: reasonFa,
    });
    this.snapshots = this.snapshots.map((snap, idx) =>
      idx === activeIndex ? invalidated : snap
    );
    return invalidated;
  }

  private hasPendingRecalculationInternal(): boolean {
    if (!this.caseInput) {
      return false;
    }
    return !this.snapshots.some((s) => s.status === 'active');
  }

  // -------------------------------------------------------------------------
  // Case Lifecycle & Mutations (Atomic)
  // -------------------------------------------------------------------------

  public createCase(
    request: SyntheticEvaluationRequest,
    options?: CreateCaseOptions
  ): WorkspaceResult<{ readonly caseInput: SyntheticEvaluationRequest }> {
    const replaceExisting = options?.replaceExisting === true;
    const existingCaseId = this.caseInput?.caseId ??
      this.importedReport.sourceCaseInput?.caseId ?? this.importedReport.snapshots[0]?.caseId;
    if (existingCaseId !== undefined && !replaceExisting) {
      return fail(
        'CASE_ALREADY_EXISTS',
        `پرونده یا گزارش واردشده «${existingCaseId}» هم‌اکنون موجود است؛ برای جایگزینی پرونده جدید باید replaceExisting: true صریحاً مشخص شود.`
      );
    }

    const validated = validateAndOwnCaseInput(request);
    if (!validated.ok) {
      return validated;
    }

    // Atomic commit after full validation succeeds
    this.caseInput = validated.caseInput;
    this.assetLedger = new AssetLedger();
    this.deductionLedger = new DeductionLedger();
    this.snapshots = [];
    this.importedReport = EMPTY_IMPORTED_REPORT;

    return {
      ok: true,
      caseInput: this.caseInput,
    };
  }

  public updateCaseInput(
    nextRequest: SyntheticEvaluationRequest
  ): WorkspaceResult<{
    readonly caseInput: SyntheticEvaluationRequest;
    readonly changed: boolean;
    readonly invalidatedSnapshot?: CalculationSnapshot;
  }> {
    if (!this.caseInput) {
      return fail('NO_ACTIVE_CASE', 'هیچ پرونده فعالی برای به‌روزرسانی وجود ندارد.');
    }

    const validated = validateAndOwnCaseInput(nextRequest);
    if (!validated.ok) {
      return validated;
    }

    if (validated.caseInput.caseId !== this.caseInput.caseId) {
      return fail(
        'CASE_ID_MISMATCH',
        `شناسه پرونده ورودی («${validated.caseInput.caseId}») با پرونده جاری («${this.caseInput.caseId}») یکسان نیست؛ تغییر شناسه پرونده در updateCaseInput مجاز نیست.`
      );
    }

    const previousEffectiveKey = computeEffectiveCaseInputKey(this.caseInput);
    const nextEffectiveKey = computeEffectiveCaseInputKey(validated.caseInput);
    const effectiveChanged = previousEffectiveKey !== nextEffectiveKey;
    const anyChanged =
      effectiveChanged || this.caseInput.evaluatedAt !== validated.caseInput.evaluatedAt;

    this.caseInput = validated.caseInput;

    let invalidatedSnapshot: CalculationSnapshot | undefined;
    if (effectiveChanged) {
      invalidatedSnapshot = this.invalidateActiveSnapshot(
        'تغییر ورودی‌های مؤثر پرونده (ردیف‌ها، نرخ تبدیل یا زمینه تقلید)؛ نتیجه قبلی منقضی شد و محاسبه مجدد لازم است.'
      );
    }

    return {
      ok: true,
      caseInput: this.caseInput,
      changed: anyChanged,
      ...(invalidatedSnapshot ? { invalidatedSnapshot } : {}),
    };
  }

  // -------------------------------------------------------------------------
  // Pack Registry Coordination (Atomic & Explicit)
  // -------------------------------------------------------------------------

  public registerPack(
    pack: SyntheticMarjaPack
  ): WorkspaceResult<{
    readonly pack: SyntheticMarjaPack;
    readonly invalidatedSnapshot?: CalculationSnapshot;
  }> {
    if (!isPlainRecord(pack)) {
      return fail('INVALID_PACK', 'بسته مصنوعی باید شیء معتبر باشد.');
    }

    const currentPacks = listOrderedPacks(this.packRegistry);
    const nextPacks = [
      ...currentPacks.filter((existing) => existing.marjaId !== pack.marjaId),
      pack,
    ];

    const built = buildValidatedRegistry(nextPacks);
    if (!built.ok) {
      return built;
    }

    const relevantPackChanged =
      this.caseInput !== undefined &&
      computeRelevantPacksKey(this.packRegistry, this.caseInput.taqlidContext) !==
        computeRelevantPacksKey(built.registry, this.caseInput.taqlidContext);

    this.packRegistry = built.registry;

    let invalidatedSnapshot: CalculationSnapshot | undefined;
    if (relevantPackChanged) {
      invalidatedSnapshot = this.invalidateActiveSnapshot(
        `بسته مصنوعی مرجع مرتبط با پرونده (${pack.packId}@${pack.packVersion}) تغییر کرد؛ نتیجه قبلی منقضی شد و محاسبه مجدد لازم است.`
      );
    }

    return {
      ok: true,
      pack: this.packRegistry.getPackForMarja(pack.marjaId)!,
      ...(invalidatedSnapshot ? { invalidatedSnapshot } : {}),
    };
  }

  public replacePacks(
    packs: readonly SyntheticMarjaPack[]
  ): WorkspaceResult<{
    readonly registeredPacks: readonly SyntheticMarjaPack[];
    readonly invalidatedSnapshot?: CalculationSnapshot;
  }> {
    const built = buildValidatedRegistry(packs);
    if (!built.ok) {
      return built;
    }

    const relevantPackChanged =
      this.caseInput !== undefined &&
      computeRelevantPacksKey(this.packRegistry, this.caseInput.taqlidContext) !==
        computeRelevantPacksKey(built.registry, this.caseInput.taqlidContext);

    this.packRegistry = built.registry;

    let invalidatedSnapshot: CalculationSnapshot | undefined;
    if (relevantPackChanged) {
      invalidatedSnapshot = this.invalidateActiveSnapshot(
        'مجموعه بسته‌های مصنوعی مرجع مرتبط با پرونده جایگزین شد؛ نتیجه قبلی منقضی شد و محاسبه مجدد لازم است.'
      );
    }

    return {
      ok: true,
      registeredPacks: immutableCopy(listOrderedPacks(this.packRegistry)),
      ...(invalidatedSnapshot ? { invalidatedSnapshot } : {}),
    };
  }

  // -------------------------------------------------------------------------
  // Asset & Deduction Ledger Coordination (Atomic, Never Leaking Ledgers)
  // -------------------------------------------------------------------------

  public addAssetLot(
    lot: AssetLot
  ): WorkspaceResult<{
    readonly lot: AssetLot;
    readonly invalidatedSnapshot?: CalculationSnapshot;
  }> {
    try {
      this.assetLedger.addLot(lot);
    } catch (err) {
      return fail(
        'LEDGER_OPERATION_FAILED',
        `ثبت جزء دارایی ناموفق بود و دفتر دارایی دست‌نخورده ماند: ${err instanceof Error ? err.message : String(err)}`
      );
    }

    const ownedLot = this.assetLedger.getLot(lot.lotId)!;
    const invalidatedSnapshot = this.invalidateActiveSnapshot(
      `ثبت جزء دارایی جدید (${ownedLot.lotId}) در دفتر دارایی؛ نتیجه قبلی منقضی شد و محاسبه مجدد لازم است.`
    );

    return {
      ok: true,
      lot: immutableCopy(ownedLot),
      ...(invalidatedSnapshot ? { invalidatedSnapshot } : {}),
    };
  }

  public transferBetweenAccounts(
    params: TransferBetweenAccountsParams
  ): WorkspaceResult<{
    readonly transfer: Extract<TransferResult, { readonly ok: true }>;
    readonly invalidatedSnapshot?: CalculationSnapshot;
  }> {
    const result = this.assetLedger.transferBetweenAccounts(params);
    if (!result.ok) {
      return fail('LEDGER_OPERATION_FAILED', result.messageFa, {
        detailCode: result.code,
      });
    }

    const invalidatedSnapshot = this.invalidateActiveSnapshot(
      `ثبت انتقال بین‌حسابی (${result.event.eventId}) در دفتر دارایی؛ نتیجه قبلی منقضی شد و محاسبه مجدد لازم است.`
    );

    return {
      ok: true,
      transfer: immutableCopy(result),
      ...(invalidatedSnapshot ? { invalidatedSnapshot } : {}),
    };
  }

  public applyDeduction(
    params: ApplyDeductionParams
  ): WorkspaceResult<{
    readonly deduction: Extract<ApplyDeductionResult, { readonly ok: true }>;
    readonly invalidatedSnapshot?: CalculationSnapshot;
  }> {
    const result = this.deductionLedger.applyDeduction(params);
    if (!result.ok) {
      return fail('LEDGER_OPERATION_FAILED', result.messageFa, {
        detailCode: result.code,
      });
    }

    const invalidatedSnapshot = this.invalidateActiveSnapshot(
      `ثبت کسر/قسط (${result.applied.deductionId}) در دفتر کسور؛ نتیجه قبلی منقضی شد و محاسبه مجدد لازم است.`
    );

    return {
      ok: true,
      deduction: immutableCopy(result),
      ...(invalidatedSnapshot ? { invalidatedSnapshot } : {}),
    };
  }

  public checkMixedPoolWithdrawal(
    accountId: string,
    explicitAllocationRuleRef?: string
  ): MixedPoolWithdrawalResult {
    return immutableCopy(
      this.assetLedger.checkMixedPoolWithdrawal(accountId, explicitAllocationRuleRef)
    );
  }

  // -------------------------------------------------------------------------
  // Calculation & Snapshot History (Explicit Time & Snapshot ID)
  // -------------------------------------------------------------------------

  public calculate(
    options: CalculateOptions
  ): WorkspaceResult<{
    readonly snapshot: CalculationSnapshot;
    readonly supersededPrevious?: CalculationSnapshot;
  }> {
    if (!this.caseInput) {
      return fail('NO_ACTIVE_CASE', 'هیچ پرونده فعالی برای محاسبه وجود ندارد.');
    }
    if (!isPlainRecord(options) || !isNonEmptyString(options.evaluatedAt)) {
      return fail(
        'INVALID_INPUT',
        'زمان اجرای محاسبه (evaluatedAt) باید صریحاً به صورت رشته غیرخالی ارسال شود؛ ساعت سیستم خوانده نمی‌شود.'
      );
    }

    const nextVersion = this.snapshots.length + 1;
    let resolvedSnapshotId: string;
    if (options.snapshotId !== undefined) {
      if (!isNonEmptyString(options.snapshotId)) {
        return fail('INVALID_SNAPSHOT_ID', 'شناسه snapshot صریح باید رشته غیرخالی باشد.');
      }
      resolvedSnapshotId = options.snapshotId;
    } else {
      try {
        resolvedSnapshotId = this.createSnapshotId({
          caseId: this.caseInput.caseId,
          version: nextVersion,
        });
      } catch (err) {
        return fail(
          'INVALID_SNAPSHOT_ID',
          `ساخت شناسه snapshot ناموفق بود: ${err instanceof Error ? err.message : String(err)}`
        );
      }
      if (!isNonEmptyString(resolvedSnapshotId)) {
        return fail('INVALID_SNAPSHOT_ID', 'تابع سازنده شناسه snapshot مقدار غیرخالی معتبر برنگرداند.');
      }
    }

    if (this.snapshots.some((s) => s.snapshotId === resolvedSnapshotId)) {
      return fail(
        'DUPLICATE_SNAPSHOT_ID',
        `شناسه snapshot «${resolvedSnapshotId}» تکراری است؛ بازنویسی سابقه مجاز نیست.`
      );
    }

    const previousSnapshot =
      this.snapshots.length > 0 ? this.snapshots[this.snapshots.length - 1] : undefined;

    let fresh: CalculationSnapshot;
    try {
      fresh = evaluateSyntheticCase(
        {
          ...this.caseInput,
          evaluatedAt: options.evaluatedAt,
        },
        this.packRegistry,
        {
          snapshotId: resolvedSnapshotId,
          version: nextVersion,
          ...(previousSnapshot ? { supersedesSnapshotId: previousSnapshot.snapshotId } : {}),
        }
      );
    } catch (err) {
      return fail(
        'CALCULATION_FAILED',
        `محاسبه مصنوعی ناموفق بود و سابقه دست‌نخورده ماند: ${err instanceof Error ? err.message : String(err)}`
      );
    }

    let supersededPrevious: CalculationSnapshot | undefined;
    if (previousSnapshot) {
      const preservedReason =
        previousSnapshot.invalidationReasonFa ??
        `بازمحاسبه صریح نسخه جدید؛ نسخه قبلی (${previousSnapshot.snapshotId}) برای حفظ سابقه منقضی و با ${fresh.snapshotId} جایگزین شد.`;

      supersededPrevious = immutableCopy({
        ...previousSnapshot,
        status: 'superseded',
        supersededBySnapshotId: fresh.snapshotId,
        invalidationReasonFa: preservedReason,
      });

      this.snapshots = [
        ...this.snapshots.slice(0, -1),
        supersededPrevious,
        fresh,
      ];
    } else {
      this.snapshots = [fresh];
    }

    return {
      ok: true,
      snapshot: fresh,
      ...(supersededPrevious ? { supersededPrevious } : {}),
    };
  }

  public renderPersianReport(
    snapshotId?: string
  ): WorkspaceResult<{ readonly snapshotId: string; readonly reportFa: string }> {
    if (this.snapshots.length === 0) {
      return fail('NO_SNAPSHOTS_AVAILABLE', 'هیچ snapshot محاسبه‌شده‌ای برای تولید گزارش فارسی وجود ندارد.');
    }

    let target: CalculationSnapshot | undefined;
    if (snapshotId !== undefined) {
      if (!isNonEmptyString(snapshotId)) {
        return fail('SNAPSHOT_NOT_FOUND', 'شناسه snapshot برای گزارش نامعتبر است.');
      }
      target = this.snapshots.find((s) => s.snapshotId === snapshotId);
      if (!target) {
        return fail('SNAPSHOT_NOT_FOUND', `snapshot با شناسه «${snapshotId}» در سابقه یافت نشد.`);
      }
    } else {
      target = this.getActiveSnapshot() ?? this.snapshots[this.snapshots.length - 1];
    }

    return {
      ok: true,
      snapshotId: target!.snapshotId,
      reportFa: renderPersianTextReport(target!),
    };
  }

  // -------------------------------------------------------------------------
  // JSON Interchange Export (Delegates to interchange.ts)
  // -------------------------------------------------------------------------

  public exportCaseInputJson(
    options: ExportCaseInputOptions = {}
  ): WorkspaceResult<{ readonly json: string }> {
    if (!this.caseInput) {
      return fail('NO_ACTIVE_CASE', 'هیچ پرونده فعالی برای خروجی JSON ورودی وجود ندارد.');
    }

    try {
      const packs = listOrderedPacks(this.packRegistry);
      const expectedPackVersions: Record<string, string> = {};
      for (const pack of packs) {
        expectedPackVersions[pack.packId] = pack.packVersion;
      }

      const includePacks = options.includePacks === true;
      const includeLedgers = options.includeLedgers === true;
      const includeExpectedPackVersions = options.includeExpectedPackVersions === true;

      const json = encodeCaseInputJson(
        {
          caseInput: this.caseInput,
          ...(includeExpectedPackVersions && Object.keys(expectedPackVersions).length > 0
            ? { expectedPackVersions }
            : {}),
          ...(includePacks ? { syntheticPacks: packs } : {}),
          ...(includeLedgers
            ? {
                assetLedger: snapshotAssetLedgerData(this.assetLedger),
                deductionLedger: snapshotDeductionLedgerData(this.deductionLedger),
              }
            : {}),
        },
        {
          ...(options.exportedAt !== undefined ? { exportedAt: options.exportedAt } : {}),
          ...(options.pretty !== undefined ? { pretty: options.pretty } : {}),
        }
      );

      return { ok: true, json };
    } catch (err) {
      return fail(
        'EXPORT_FAILED',
        `تولید خروجی JSON ورودی پرونده ناموفق بود: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  public exportCalculationReportJson(
    options: ExportCalculationReportOptions = {}
  ): WorkspaceResult<{ readonly json: string; readonly snapshotCount: number }> {
    if (this.snapshots.length === 0) {
      return fail(
        'NO_SNAPSHOTS_AVAILABLE',
        'هیچ snapshot محاسبه‌شده‌ای برای خروجی JSON گزارش وجود ندارد.'
      );
    }

    let selectedSnapshots: readonly CalculationSnapshot[] = this.snapshots;
    if (options.snapshotIds !== undefined) {
      if (!Array.isArray(options.snapshotIds) || options.snapshotIds.length === 0) {
        return fail('SNAPSHOT_NOT_FOUND', 'فهرست snapshotIds برای خروجی گزارش باید آرایه غیرخالی باشد.');
      }
      const idSet = new Set(options.snapshotIds);
      for (const id of idSet) {
        if (!this.snapshots.some((s) => s.snapshotId === id)) {
          return fail('SNAPSHOT_NOT_FOUND', `snapshot با شناسه «${id}» در سابقه موجود نیست.`);
        }
      }
      selectedSnapshots = this.snapshots.filter((s) => idSet.has(s.snapshotId));
    }

    try {
      const includeSourceCaseInput = options.includeSourceCaseInput !== false;
      const json = encodeCalculationReportJson(
        {
          snapshots: selectedSnapshots,
          ...(includeSourceCaseInput && this.caseInput ? { sourceCaseInput: this.caseInput } : {}),
        },
        {
          ...(options.exportedAt !== undefined ? { exportedAt: options.exportedAt } : {}),
          ...(options.pretty !== undefined ? { pretty: options.pretty } : {}),
        }
      );

      return { ok: true, json, snapshotCount: selectedSnapshots.length };
    } catch (err) {
      return fail(
        'EXPORT_FAILED',
        `تولید خروجی JSON گزارش محاسبه ناموفق بود: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  public exportWorkspaceBundleJson(
    options: ExportWorkspaceBundleOptions = {}
  ): WorkspaceResult<{ readonly json: string }> {
    if (!this.caseInput) {
      return fail('NO_ACTIVE_CASE', 'هیچ پرونده فعالی برای خروجی JSON بسته فضای کاری وجود ندارد.');
    }

    try {
      const includePacks = options.includePacks !== false;
      const includeLedgers = options.includeLedgers !== false;
      const includeSnapshots = options.includeSnapshots !== false;

      const json = encodeWorkspaceBundleJson(
        {
          caseInput: this.caseInput,
          ...(includePacks ? { syntheticPacks: listOrderedPacks(this.packRegistry) } : {}),
          ...(includeLedgers
            ? {
                assetLedger: snapshotAssetLedgerData(this.assetLedger),
                deductionLedger: snapshotDeductionLedgerData(this.deductionLedger),
              }
            : {}),
          ...(includeSnapshots && this.snapshots.length > 0
            ? { snapshots: this.snapshots }
            : {}),
        },
        {
          ...(options.exportedAt !== undefined ? { exportedAt: options.exportedAt } : {}),
          ...(options.pretty !== undefined ? { pretty: options.pretty } : {}),
        }
      );

      return { ok: true, json };
    } catch (err) {
      return fail(
        'EXPORT_FAILED',
        `تولید خروجی JSON بسته فضای کاری ناموفق بود: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  // -------------------------------------------------------------------------
  // JSON Interchange Import (Atomic, Explicit Case & Pack Policies)
  // -------------------------------------------------------------------------

  public importJson(
    jsonText: string,
    options: WorkspaceImportOptions = {}
  ): WorkspaceResult<{
    readonly documentKind: InterchangeDocumentKind;
    readonly replacedWorkspace: boolean;
    readonly packsReplaced: boolean;
    readonly invalidatedSnapshot?: CalculationSnapshot;
    readonly warningsFa: readonly string[];
  }> {
    if (!isPlainRecord(options)) {
      return fail('INVALID_INPUT', 'تنظیمات ورود JSON باید یک شیء معتبر باشد.');
    }

    const onDifferentCaseId: CaseConflictPolicy = options.onDifferentCaseId ?? 'reject';
    if (onDifferentCaseId !== 'reject' && onDifferentCaseId !== 'replace_workspace') {
      return fail(
        'INVALID_INPUT',
        `سیاست پرونده متفاوت «${String(onDifferentCaseId)}» معتبر نیست.`
      );
    }

    const packPolicy: PackImportPolicy = options.packPolicy ?? 'keep_current_reject_bundled';
    if (
      packPolicy !== 'keep_current_reject_bundled' &&
      packPolicy !== 'keep_current_ignore_bundled' &&
      packPolicy !== 'replace_explicitly'
    ) {
      return fail('INVALID_INPUT', `سیاست بسته‌های همراه «${String(packPolicy)}» معتبر نیست.`);
    }

    // Step 1: Decode and validate untrusted JSON completely before any state change
    const decoded = decodeInterchangeJson(jsonText, options.decodeOptions);
    if (!decoded.ok) {
      return fail('IMPORT_FAILED', decoded.error.messageFa, {
        detailCode: decoded.error.code,
        path: decoded.error.path,
        interchangeError: decoded.error,
      });
    }

    const envelope = decoded.envelope;
    const warningsFa: string[] = [];

    // Step 2: Resolve incoming caseId and enforce case isolation policy
    const incomingCaseId =
      envelope.documentKind === 'synthetic_calculation_report'
        ? envelope.payload.sourceCaseInput?.caseId ?? envelope.payload.snapshots[0]!.caseId
        : envelope.payload.caseInput.caseId;

    const existingCaseId =
      this.caseInput?.caseId ??
      this.importedReport.sourceCaseInput?.caseId ??
      this.importedReport.snapshots[0]?.caseId;

    const hasDifferentCase =
      existingCaseId !== undefined && incomingCaseId !== existingCaseId;

    if (hasDifferentCase && onDifferentCaseId === 'reject') {
      return fail(
        'CASE_ID_MISMATCH',
        `شناسه پرونده سند واردشده («${incomingCaseId}») با پرونده جاری («${existingCaseId}») متفاوت است؛ اختلاط پرونده‌ها ممنوع است و برای جایگزینی کامل باید onDifferentCaseId: 'replace_workspace' صریحاً ارسال شود.`
      );
    }

    const replacingWorkspace = hasDifferentCase && onDifferentCaseId === 'replace_workspace';

    // Step 3: Enforce bundled pack policy explicitly (never silent overwrite)
    const bundledPacks =
      envelope.documentKind === 'synthetic_case_input' ||
      envelope.documentKind === 'synthetic_workspace_bundle'
        ? envelope.payload.syntheticPacks
        : undefined;

    let nextRegistry = this.packRegistry;
    let packsReplaced = false;

    if (bundledPacks !== undefined) {
      const builtCandidate = buildValidatedRegistry(bundledPacks);
      if (!builtCandidate.ok) {
        return builtCandidate;
      }

      const packsDiffer =
        computeAllPacksKey(this.packRegistry) !== computeAllPacksKey(builtCandidate.registry);

      if (packsDiffer) {
        if (packPolicy === 'keep_current_reject_bundled') {
          return fail(
            'PACK_REPLACEMENT_NOT_ALLOWED',
            'سند واردشده حاوی بسته‌های مصنوعی متفاوت با رجیستری جاری است؛ جایگزینی بی‌اطلاع بسته‌ها مجاز نیست (برای جایگزینی از packPolicy: "replace_explicitly" یا برای نادیده‌گرفتن از "keep_current_ignore_bundled" استفاده کنید).'
          );
        }
        if (packPolicy === 'keep_current_ignore_bundled') {
          warningsFa.push(
            'بسته‌های مصنوعی همراه سند واردشده طبق سیاست انتخابی نادیده گرفته شدند و رجیستری جاری حفظ شد.'
          );
        } else {
          nextRegistry = builtCandidate.registry;
          packsReplaced = true;
        }
      }
    }

    // Step 4: Reconstruct verified AssetLedger & DeductionLedger via interchange.ts
    const baselineState: SyntheticWorkspaceState = Object.freeze({
      caseInput: replacingWorkspace ? undefined : this.caseInput,
      packRegistry: nextRegistry,
      assetLedger: replacingWorkspace ? new AssetLedger() : this.assetLedger,
      deductionLedger: replacingWorkspace ? new DeductionLedger() : this.deductionLedger,
      importedSnapshots: Object.freeze([]),
      importedSnapshotsTrustStatus: 'none',
    });

    const restored = restoreWorkspaceStateFromJson(
      jsonText,
      baselineState,
      options.decodeOptions
    );
    if (!restored.ok) {
      return fail('IMPORT_FAILED', restored.error.messageFa, {
        detailCode: restored.error.code,
        path: restored.error.path,
        interchangeError: restored.error,
      });
    }

    for (const w of restored.warningsFa) {
      warningsFa.push(w);
    }

    // Check expectedPackVersions advisory mismatch in synthetic_case_input
    if (
      envelope.documentKind === 'synthetic_case_input' &&
      envelope.payload.expectedPackVersions !== undefined
    ) {
      const activePacksById = new Map(
        listOrderedPacks(nextRegistry).map((p) => [p.packId, p.packVersion])
      );
      for (const [packId, expectedVer] of Object.entries(envelope.payload.expectedPackVersions)) {
        const currentVer = activePacksById.get(packId);
        if (currentVer !== expectedVer) {
          warningsFa.push(
            `نسخه مورد انتظار بسته ${packId} (${expectedVer}) با رجیستری فعال (${currentVer ?? 'ثبت‌نشده'}) متفاوت است.`
          );
        }
      }
    }

    // Step 5: Compute next state completely before committing (atomic)
    const nextAssetLedger = restored.state.assetLedger;
    const nextDeductionLedger = restored.state.deductionLedger;

    let nextCaseInput: SyntheticEvaluationRequest | undefined;
    let nextImportedReport: ImportedReportState;

    if (envelope.documentKind === 'synthetic_case_input') {
      nextCaseInput = envelope.payload.caseInput;
      nextImportedReport = replacingWorkspace ? EMPTY_IMPORTED_REPORT : this.importedReport;
    } else if (envelope.documentKind === 'synthetic_workspace_bundle') {
      nextCaseInput = envelope.payload.caseInput;
      const importedSnaps = envelope.payload.snapshots ?? [];
      nextImportedReport =
        importedSnaps.length > 0
          ? immutableCopy({
              trustStatus: UNVERIFIED_IMPORTED_REPORT_STATUS,
              snapshots: importedSnaps,
              sourceCaseInput: envelope.payload.caseInput,
              sourceDocumentKind: 'synthetic_workspace_bundle',
            })
          : replacingWorkspace
            ? EMPTY_IMPORTED_REPORT
            : this.importedReport;
    } else {
      // synthetic_calculation_report: never silently overwrites an active case's input
      nextCaseInput = replacingWorkspace ? undefined : this.caseInput;
      nextImportedReport = immutableCopy({
        trustStatus: UNVERIFIED_IMPORTED_REPORT_STATUS,
        snapshots: envelope.payload.snapshots,
        ...(envelope.payload.sourceCaseInput !== undefined
          ? { sourceCaseInput: envelope.payload.sourceCaseInput }
          : {}),
        sourceDocumentKind: 'synthetic_calculation_report',
      });
    }

    // Determine whether an existing active local snapshot must be invalidated (same-case import)
    const shouldInvalidateActive =
      !replacingWorkspace &&
      this.caseInput !== undefined &&
      this.snapshots.some((s) => s.status === 'active') &&
      ((nextCaseInput !== undefined &&
        computeEffectiveCaseInputKey(this.caseInput) !==
          computeEffectiveCaseInputKey(nextCaseInput)) ||
        computeRelevantPacksKey(this.packRegistry, this.caseInput.taqlidContext) !==
          computeRelevantPacksKey(
            nextRegistry,
            (nextCaseInput ?? this.caseInput).taqlidContext
          ) ||
        computeLedgersKey(this.assetLedger, this.deductionLedger) !==
          computeLedgersKey(nextAssetLedger, nextDeductionLedger));

    // Step 6: Atomic commit
    this.packRegistry = nextRegistry;
    this.assetLedger = nextAssetLedger;
    this.deductionLedger = nextDeductionLedger;
    this.caseInput = nextCaseInput;
    this.importedReport = nextImportedReport;

    let invalidatedSnapshot: CalculationSnapshot | undefined;
    if (replacingWorkspace) {
      this.snapshots = [];
    } else if (shouldInvalidateActive) {
      invalidatedSnapshot = this.invalidateActiveSnapshot(
        'ورود JSON با تغییر مؤثر در ورودی پرونده، بسته‌ها یا دفترها؛ نتیجه قبلی منقضی شد و محاسبه مجدد لازم است.'
      );
    }

    return immutableCopy({
      ok: true,
      documentKind: envelope.documentKind,
      replacedWorkspace: replacingWorkspace,
      packsReplaced,
      ...(invalidatedSnapshot ? { invalidatedSnapshot } : {}),
      warningsFa,
    });
  }

  // -------------------------------------------------------------------------
  // Independent Re-verification of Imported Reports
  // -------------------------------------------------------------------------

  public verifyImportedReport(
    options: VerifyImportedReportOptions = {}
  ): WorkspaceResult<{ readonly result: WorkspaceVerificationResult }> {
    if (
      this.importedReport.trustStatus === 'none' ||
      this.importedReport.snapshots.length === 0
    ) {
      return fail('NO_IMPORTED_REPORT', 'هیچ گزارش واردشده‌ای برای تطبیق وجود ندارد.');
    }

    let targetSnapshot: CalculationSnapshot | undefined;
    if (options.snapshotId !== undefined) {
      if (!isNonEmptyString(options.snapshotId)) {
        return fail('SNAPSHOT_NOT_FOUND', 'شناسه snapshot گزارش واردشده نامعتبر است.');
      }
      targetSnapshot = this.importedReport.snapshots.find(
        (s) => s.snapshotId === options.snapshotId
      );
      if (!targetSnapshot) {
        return fail(
          'SNAPSHOT_NOT_FOUND',
          `گزارش واردشده با شناسه «${options.snapshotId}» یافت نشد.`
        );
      }
    } else {
      targetSnapshot =
        this.importedReport.snapshots[this.importedReport.snapshots.length - 1];
    }

    let targetInput: SyntheticEvaluationRequest | undefined;
    let inputSource: 'current_workspace_case' | 'imported_report_source_input';
    if (options.useImportedSourceInput === true) {
      targetInput = this.importedReport.sourceCaseInput;
      inputSource = 'imported_report_source_input';
    } else if (this.caseInput !== undefined) {
      targetInput = this.caseInput;
      inputSource = 'current_workspace_case';
    } else {
      targetInput = this.importedReport.sourceCaseInput;
      inputSource = 'imported_report_source_input';
    }

    if (!targetInput) {
      return fail(
        'MISSING_VERIFICATION_INPUT',
        'ورودی پرونده برای بازمحاسبه و تطبیق گزارش واردشده در دسترس نیست.'
      );
    }

    let verification: SnapshotVerificationResult;
    try {
      verification = verifyImportedSnapshot(targetSnapshot!, targetInput, this.packRegistry);
    } catch (err) {
      return fail(
        'VERIFICATION_FAILED',
        `تطبیق فنی گزارش واردشده ناموفق بود: ${err instanceof Error ? err.message : String(err)}`
      );
    }

    const result: WorkspaceVerificationResult = immutableCopy({
      verifiedSnapshotId: targetSnapshot!.snapshotId,
      inputSource,
      reportTrustStatusAfterVerification: UNVERIFIED_IMPORTED_REPORT_STATUS,
      remainsNonAuthoritative: true,
      isRealFatwa: false,
      isScientificApproval: false,
      isOfficialReceiptOrSettlement: false,
      verification,
    });

    this.importedReport = immutableCopy({
      ...this.importedReport,
      trustStatus: UNVERIFIED_IMPORTED_REPORT_STATUS,
      lastVerification: result,
    });

    return { ok: true, result };
  }

  // -------------------------------------------------------------------------
  // Read-Only Views (Deeply Frozen Independent Copies; Zero Mutable Leaks)
  // -------------------------------------------------------------------------

  public getCaseInput(): SyntheticEvaluationRequest | undefined {
    return this.caseInput ? immutableCopy(this.caseInput) : undefined;
  }

  public getActiveSnapshot(): CalculationSnapshot | undefined {
    const active = this.snapshots.find((s) => s.status === 'active');
    return active ? immutableCopy(active) : undefined;
  }

  public getSnapshotHistory(): readonly CalculationSnapshot[] {
    return immutableCopy(this.snapshots);
  }

  public getRegisteredPacks(): readonly SyntheticMarjaPack[] {
    return immutableCopy(listOrderedPacks(this.packRegistry));
  }

  public getAssetLedgerView(): SerializedAssetLedgerData {
    return immutableCopy(snapshotAssetLedgerData(this.assetLedger));
  }

  public getDeductionLedgerView(): SerializedDeductionLedgerData {
    return immutableCopy(snapshotDeductionLedgerData(this.deductionLedger));
  }

  public getAppliedDeductions(): readonly AppliedDeduction[] {
    return immutableCopy(this.deductionLedger.getAppliedDeductions());
  }

  public getImportedReport(): ImportedReportState {
    return immutableCopy(this.importedReport);
  }

  public getState(): WorkspaceViewSnapshot {
    const activeSnapshot = this.getActiveSnapshot();
    return immutableCopy({
      ...(this.caseInput ? { caseInput: this.caseInput } : {}),
      ...(activeSnapshot ? { activeSnapshot } : {}),
      snapshotHistory: this.snapshots,
      hasPendingRecalculation: this.hasPendingRecalculationInternal(),
      registeredPacks: listOrderedPacks(this.packRegistry),
      assetLedger: snapshotAssetLedgerData(this.assetLedger),
      deductionLedger: snapshotDeductionLedgerData(this.deductionLedger),
      importedReport: this.importedReport,
    });
  }
}
