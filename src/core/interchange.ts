/**
 * P0 Synthetic Data Interchange (JSON Encoder / Decoder / Re-verifier).
 *
 * Platform-independent pure ES2022 module (zero FS, DOM, browser, network, DB,
 * or Node API dependencies).
 *
 * STRICT GUARDRAILS:
 * - Exchanges ONLY explicitly marked synthetic P0 data and reports.
 * - Preserves full BigInt / ExactRational exactness (never coerces to JS Number).
 * - Preserves FactValue semantics (known / estimated_allowed / unknown) without
 *   coercing unknown to 0, null, or false.
 * - Treats all input JSON as untrusted: enforces byte size, nesting depth,
 *   array length, BigInt digit length, closed-schema keys, and prototype
 *   pollution guards.
 * - Reconstructs ExactRational ONLY at schema-authorized positions (never via a
 *   generic tag-based JSON reviver).
 * - Clearly distinguishes case input from imported calculation reports; an
 *   imported snapshot is NEVER an independent proof of calculation validity,
 *   scientific approval, official receipt, or executed settlement.
 * - Never mutates or freezes caller-owned inputs; failed decoding/restoration
 *   never modifies existing state.
 */

import { ExactRational, isExactRational } from './exact-rational.js';
import { type FactValue } from './facts.js';
import { immutableCopy } from './immutable.js';
import {
  type AppliedDeduction,
  AssetLedger,
  type AssetLot,
  DeductionLedger,
  type LotOriginStatus,
  type TransferEvent,
} from './ledger.js';
import {
  type CalendarSystem,
  type PeriodMode,
  type PeriodPolicy,
  type SelectedMarjaId,
  type SyntheticMarjaPack,
  SyntheticPackRegistry,
  type SyntheticRuleDefinition,
  type SyntheticTopicId,
  type TaqlidContext,
  isSelectedMarjaId,
} from './maraji.js';
import {
  type CurrencyUnit,
  type ExchangeRateRecord,
  type MoneyAmount,
  isSupportedCurrencyUnit,
  isValidMoneyAmount,
} from './money.js';
import {
  type CalculationLineResult,
  type CalculationSnapshot,
  type CaseCompletenessStatus,
  type CurrencySubtotal,
  type EvaluationLineInput,
  type ExternalReferralNotice,
  type ExternalSettlementEstimateLineInput,
  type InstallmentWindowItem,
  type InstallmentWindowLineInput,
  type MixedPoolLineInput,
  type ResolutionStatus,
  type RulingKind,
  type SimpleShareLineInput,
  type SyntheticEvaluationRequest,
  type TraceEntry,
  computeDeterministicFingerprint,
  evaluateSyntheticCase,
  parseIsoDateToDayNumber,
} from './synthetic-engine.js';

export const P0_INTERCHANGE_FORMAT_ID = 'khumsyar.p0.synthetic.interchange' as const;
export const P0_INTERCHANGE_SCHEMA_VERSION = '1.0.0' as const;

export const DEFAULT_INTERCHANGE_LIMITS = Object.freeze({
  maxBytes: 1_048_576,
  maxDepth: 32,
  maxArrayLength: 5_000,
  maxBigIntDigits: 1_000,
});

export type InterchangeDocumentKind =
  | 'synthetic_case_input'
  | 'synthetic_calculation_report'
  | 'synthetic_workspace_bundle';

export interface InterchangeBoundaryFlags {
  readonly isSyntheticP0Data: true;
  readonly isRealFatwa: false;
  readonly isScientificApproval: false;
  readonly isOfficialReceiptOrSettlement: false;
  readonly isAuthoritativeCalculation: false;
  readonly isEncryptedOrSigned: false;
}

export const P0_INTERCHANGE_BOUNDARIES: InterchangeBoundaryFlags = Object.freeze({
  isSyntheticP0Data: true,
  isRealFatwa: false,
  isScientificApproval: false,
  isOfficialReceiptOrSettlement: false,
  isAuthoritativeCalculation: false,
  isEncryptedOrSigned: false,
});

export const UNVERIFIED_IMPORTED_REPORT_STATUS = 'unverified_imported_synthetic_report' as const;
export const NON_CRYPTOGRAPHIC_FINGERPRINT_NOTE =
  'non_cryptographic_deterministic_fingerprint_not_a_signature' as const;

export interface SerializedExactRational {
  readonly numerator: string;
  readonly denominator: string;
}

export interface SerializedAssetLedgerData {
  readonly lots: readonly AssetLot[];
  readonly transferEvents: readonly TransferEvent[];
}

export interface SerializedDeductionLedgerData {
  readonly appliedDeductions: readonly AppliedDeduction[];
}

export interface SyntheticCaseInputPayload {
  readonly caseInput: SyntheticEvaluationRequest;
  readonly expectedPackVersions?: Readonly<Record<string, string>>;
  readonly syntheticPacks?: readonly SyntheticMarjaPack[];
  readonly assetLedger?: SerializedAssetLedgerData;
  readonly deductionLedger?: SerializedDeductionLedgerData;
}

export interface SyntheticCalculationReportPayload {
  readonly reportTrustStatus: typeof UNVERIFIED_IMPORTED_REPORT_STATUS;
  readonly fingerprintNote: typeof NON_CRYPTOGRAPHIC_FINGERPRINT_NOTE;
  readonly snapshots: readonly CalculationSnapshot[];
  readonly sourceCaseInput?: SyntheticEvaluationRequest;
}

export interface SyntheticWorkspaceBundlePayload {
  readonly reportTrustStatus: typeof UNVERIFIED_IMPORTED_REPORT_STATUS;
  readonly fingerprintNote: typeof NON_CRYPTOGRAPHIC_FINGERPRINT_NOTE;
  readonly caseInput: SyntheticEvaluationRequest;
  readonly syntheticPacks?: readonly SyntheticMarjaPack[];
  readonly assetLedger?: SerializedAssetLedgerData;
  readonly deductionLedger?: SerializedDeductionLedgerData;
  readonly snapshots?: readonly CalculationSnapshot[];
}

export interface EncodeCalculationReportInput {
  readonly snapshots: readonly CalculationSnapshot[];
  readonly sourceCaseInput?: SyntheticEvaluationRequest;
}

export interface EncodeWorkspaceBundleInput {
  readonly caseInput: SyntheticEvaluationRequest;
  readonly syntheticPacks?: readonly SyntheticMarjaPack[];
  readonly assetLedger?: SerializedAssetLedgerData;
  readonly deductionLedger?: SerializedDeductionLedgerData;
  readonly snapshots?: readonly CalculationSnapshot[];
}

export interface DecodedCaseInputEnvelope {
  readonly formatId: typeof P0_INTERCHANGE_FORMAT_ID;
  readonly schemaVersion: typeof P0_INTERCHANGE_SCHEMA_VERSION;
  readonly documentKind: 'synthetic_case_input';
  readonly exportedAt?: string;
  readonly boundaries: InterchangeBoundaryFlags;
  readonly payload: SyntheticCaseInputPayload;
}

export interface DecodedCalculationReportEnvelope {
  readonly formatId: typeof P0_INTERCHANGE_FORMAT_ID;
  readonly schemaVersion: typeof P0_INTERCHANGE_SCHEMA_VERSION;
  readonly documentKind: 'synthetic_calculation_report';
  readonly exportedAt?: string;
  readonly boundaries: InterchangeBoundaryFlags;
  readonly payload: SyntheticCalculationReportPayload;
}

export interface DecodedWorkspaceBundleEnvelope {
  readonly formatId: typeof P0_INTERCHANGE_FORMAT_ID;
  readonly schemaVersion: typeof P0_INTERCHANGE_SCHEMA_VERSION;
  readonly documentKind: 'synthetic_workspace_bundle';
  readonly exportedAt?: string;
  readonly boundaries: InterchangeBoundaryFlags;
  readonly payload: SyntheticWorkspaceBundlePayload;
}

export type DecodedInterchangeEnvelope =
  | DecodedCaseInputEnvelope
  | DecodedCalculationReportEnvelope
  | DecodedWorkspaceBundleEnvelope;

export type InterchangeErrorCode =
  | 'INVALID_JSON_SYNTAX'
  | 'PAYLOAD_TOO_LARGE'
  | 'MAX_DEPTH_EXCEEDED'
  | 'MAX_ARRAY_LENGTH_EXCEEDED'
  | 'FORBIDDEN_KEY_PROTOTYPE_POLLUTION'
  | 'INVALID_ENVELOPE'
  | 'UNSUPPORTED_FORMAT_ID'
  | 'UNSUPPORTED_SCHEMA_VERSION'
  | 'UNSUPPORTED_DOCUMENT_KIND'
  | 'FORGED_AUTHORITY_OR_STATUS_FLAG'
  | 'MISSING_REQUIRED_FIELD'
  | 'UNKNOWN_FIELD'
  | 'INVALID_FIELD_TYPE'
  | 'INVALID_EXACT_RATIONAL'
  | 'ZERO_DENOMINATOR'
  | 'INVALID_CURRENCY_UNIT'
  | 'INVALID_MARJA_ID'
  | 'INVALID_FACT_VALUE'
  | 'INVALID_DATE'
  | 'INCONSISTENT_IDS_OR_HISTORY'
  | 'INVALID_LEDGER_STATE'
  | 'INVALID_PACK_DEFINITION';

export interface InterchangeError {
  readonly code: InterchangeErrorCode;
  readonly path: string;
  readonly messageFa: string;
}

export type DecodeInterchangeResult =
  | { readonly ok: true; readonly envelope: DecodedInterchangeEnvelope }
  | { readonly ok: false; readonly error: InterchangeError };

export interface EncodeInterchangeOptions {
  readonly exportedAt?: string;
  readonly pretty?: boolean;
}

export interface DecodeInterchangeOptions {
  readonly maxBytes?: number;
  readonly maxDepth?: number;
  readonly maxArrayLength?: number;
  readonly maxBigIntDigits?: number;
}

export interface SnapshotVerificationResult {
  readonly matched: boolean;
  readonly isIndependentScientificApproval: false;
  readonly fingerprintIsCryptographicSignature: false;
  readonly engineVersionMatched: boolean;
  readonly packVersionsMatched: boolean;
  readonly fingerprintMatched: boolean;
  readonly linesMatched: boolean;
  readonly subtotalsMatched: boolean;
  readonly recomputedSnapshot: CalculationSnapshot;
  readonly mismatches: readonly string[];
  readonly summaryFa: string;
}

export interface SyntheticWorkspaceState {
  readonly caseInput?: SyntheticEvaluationRequest;
  readonly packRegistry: SyntheticPackRegistry;
  readonly assetLedger: AssetLedger;
  readonly deductionLedger: DeductionLedger;
  readonly importedSnapshots: readonly CalculationSnapshot[];
  readonly importedSnapshotsTrustStatus:
    | 'none'
    | typeof UNVERIFIED_IMPORTED_REPORT_STATUS;
}

export type RestoreWorkspaceResult =
  | {
      readonly ok: true;
      readonly documentKind: InterchangeDocumentKind;
      readonly state: SyntheticWorkspaceState;
      readonly warningsFa: readonly string[];
    }
  | {
      readonly ok: false;
      readonly error: InterchangeError;
      readonly preservedState: SyntheticWorkspaceState;
    };

const FORBIDDEN_OBJECT_KEYS: ReadonlySet<string> = new Set([
  '__proto__',
  'constructor',
  'prototype',
]);

const VALID_PERIOD_MODES: ReadonlySet<string> = new Set<PeriodMode>([
  'single_annual',
  'per_income_anniversary',
  'dual_business_personal',
  'unestablished',
]);

const VALID_CALENDAR_SYSTEMS: ReadonlySet<string> = new Set<CalendarSystem>([
  'jalali',
  'hijri_lunar',
  'gregorian',
]);

const VALID_TOPIC_IDS: ReadonlySet<string> = new Set<SyntheticTopicId>([
  'SYNTH_TOPIC_SIMPLE_SHARE',
  'SYNTH_TOPIC_EXTERNAL_SETTLEMENT',
  'SYNTH_TOPIC_INSTALLMENT_WINDOW',
  'SYNTH_TOPIC_MIXED_POOL',
]);

const VALID_EXCHANGE_BASES: ReadonlySet<string> = new Set<ExchangeRateRecord['basis']>([
  'bid',
  'ask',
  'mid',
  'synthetic_manual',
]);

const VALID_LOT_ORIGINS: ReadonlySet<string> = new Set<LotOriginStatus>([
  'khumsed',
  'un_khumsed',
  'exempt_synthetic',
  'mixed_unknown',
]);

const VALID_RESOLUTION_STATUSES: ReadonlySet<string> = new Set<ResolutionStatus>([
  'covered',
  'conditional',
  'incomplete_user_data',
  'out_of_pack_coverage',
  'requires_human_authority',
  'rule_conflict_or_suspended',
]);

const VALID_RULING_KINDS: ReadonlySet<string> = new Set<RulingKind>([
  'synthetic_test_rule',
  'synthetic_external_settlement_estimate',
  'unassigned',
]);

const VALID_CASE_COMPLETENESS: ReadonlySet<string> = new Set<CaseCompletenessStatus>([
  'all_lines_covered_synthetic',
  'partial_with_open_items',
  'blocked_or_out_of_coverage',
]);

const CANONICAL_INT_REGEX = /^-?(?:0|[1-9]\d*)$/;
const POSITIVE_INT_REGEX = /^[1-9]\d*$/;
const FINGERPRINT_REGEX = /^fp-[0-9a-f]{16}$/;

class DecodeFailure extends Error {
  public readonly detail: InterchangeError;

  public constructor(code: InterchangeErrorCode, path: string, messageFa: string) {
    super(messageFa);
    this.detail = Object.freeze({ code, path, messageFa });
  }
}

interface ResolvedDecodeLimits {
  readonly maxBytes: number;
  readonly maxDepth: number;
  readonly maxArrayLength: number;
  readonly maxBigIntDigits: number;
}

function resolveLimits(options?: DecodeInterchangeOptions): ResolvedDecodeLimits {
  const pickPositiveInt = (value: unknown, fallback: number, name: string): number => {
    if (value === undefined) return fallback;
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
      throw new DecodeFailure(
        'INVALID_FIELD_TYPE',
        `options.${name}`,
        `مقدار تنظیم ${name} باید عدد صحیح مثبت باشد.`
      );
    }
    return value;
  };

  return {
    maxBytes: pickPositiveInt(options?.maxBytes, DEFAULT_INTERCHANGE_LIMITS.maxBytes, 'maxBytes'),
    maxDepth: pickPositiveInt(options?.maxDepth, DEFAULT_INTERCHANGE_LIMITS.maxDepth, 'maxDepth'),
    maxArrayLength: pickPositiveInt(
      options?.maxArrayLength,
      DEFAULT_INTERCHANGE_LIMITS.maxArrayLength,
      'maxArrayLength'
    ),
    maxBigIntDigits: pickPositiveInt(
      options?.maxBigIntDigits,
      DEFAULT_INTERCHANGE_LIMITS.maxBigIntDigits,
      'maxBigIntDigits'
    ),
  };
}

/** Pure ES2022 UTF-8 byte length measurement (zero Node Buffer / DOM TextEncoder dependency). */
function measureUtf8Bytes(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff &&
      i + 1 < text.length && text.charCodeAt(i + 1) >= 0xdc00 && text.charCodeAt(i + 1) <= 0xdfff) {
      // Surrogate pair => 4 UTF-8 bytes
      bytes += 4;
      i += 1;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

/**
 * Lexical JSON nesting depth check performed BEFORE JSON.parse so deeply nested
 * untrusted strings cannot exhaust the runtime call stack.
 */
function checkLexicalJsonDepth(jsonText: string, maxDepth: number): void {
  let inString = false;
  let escaped = false;
  let depth = 0;

  for (let i = 0; i < jsonText.length; i++) {
    const ch = jsonText.charCodeAt(i);
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === 0x5c) {
        // backslash
        escaped = true;
      } else if (ch === 0x22) {
        // double quote
        inString = false;
      }
      continue;
    }

    if (ch === 0x22) {
      inString = true;
    } else if (ch === 0x7b || ch === 0x5b) {
      // '{' or '['
      depth += 1;
      if (depth > maxDepth) {
        throw new DecodeFailure(
          'MAX_DEPTH_EXCEEDED',
          '$',
          `عمق تودرتویی JSON از حد مجاز (${maxDepth}) بیشتر است.`
        );
      }
    } else if (ch === 0x7d || ch === 0x5d) {
      // '}' or ']'
      if (depth > 0) depth -= 1;
    }
  }
}

/**
 * Walks the parsed JSON tree to enforce exact depth, array length, and
 * prototype-pollution forbidden-key checks before schema decoding.
 */
function inspectRawJsonTree(
  value: unknown,
  path: string,
  depth: number,
  limits: ResolvedDecodeLimits
): void {
  if (value === null || typeof value !== 'object') {
    return;
  }
  if (depth > limits.maxDepth) {
    throw new DecodeFailure(
      'MAX_DEPTH_EXCEEDED',
      path,
      `عمق تودرتویی JSON از حد مجاز (${limits.maxDepth}) بیشتر است.`
    );
  }
  if (Array.isArray(value)) {
    if (value.length > limits.maxArrayLength) {
      throw new DecodeFailure(
        'MAX_ARRAY_LENGTH_EXCEEDED',
        path,
        `طول آرایه (${value.length}) از حد مجاز (${limits.maxArrayLength}) بیشتر است.`
      );
    }
    for (let i = 0; i < value.length; i++) {
      inspectRawJsonTree(value[i], `${path}[${i}]`, depth + 1, limits);
    }
    return;
  }

  const keys = Object.getOwnPropertyNames(value);
  for (const key of keys) {
    if (FORBIDDEN_OBJECT_KEYS.has(key)) {
      throw new DecodeFailure(
        'FORBIDDEN_KEY_PROTOTYPE_POLLUTION',
        `${path}.${key}`,
        `کلید ممنوع «${key}» در ورودی JSON تشخیص داده شد؛ تغییر prototype یا اشیای داخلی مجاز نیست.`
      );
    }
    const child = (value as Record<string, unknown>)[key];
    inspectRawJsonTree(child, `${path}.${key}`, depth + 1, limits);
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertClosedObject(
  value: unknown,
  allowedKeys: readonly string[],
  path: string,
  errorCode: InterchangeErrorCode = 'INVALID_FIELD_TYPE'
): Record<string, unknown> {
  if (!isPlainRecord(value)) {
    throw new DecodeFailure(errorCode, path, `در مسیر ${path} یک شیء JSON معتبر انتظار می‌رفت.`);
  }
  const allowed = new Set(allowedKeys);
  for (const key of Object.getOwnPropertyNames(value)) {
    if (FORBIDDEN_OBJECT_KEYS.has(key)) {
      throw new DecodeFailure(
        'FORBIDDEN_KEY_PROTOTYPE_POLLUTION',
        `${path}.${key}`,
        `کلید ممنوع «${key}» در ورودی JSON مجاز نیست.`
      );
    }
    if (!allowed.has(key)) {
      throw new DecodeFailure(
        'UNKNOWN_FIELD',
        `${path}.${key}`,
        `فیلد ناشناخته «${key}» در قرارداد بسته نسخه ${P0_INTERCHANGE_SCHEMA_VERSION} مجاز نیست.`
      );
    }
  }
  return value;
}

function hasOwn(obj: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key) && obj[key] !== undefined;
}

function readRequiredString(obj: Record<string, unknown>, key: string, path: string): string {
  if (!hasOwn(obj, key)) {
    throw new DecodeFailure(
      'MISSING_REQUIRED_FIELD',
      `${path}.${key}`,
      `فیلد ضروری «${key}» در مسیر ${path} وجود ندارد.`
    );
  }
  const value = obj[key];
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new DecodeFailure(
      'INVALID_FIELD_TYPE',
      `${path}.${key}`,
      `فیلد «${key}» باید رشته متنی غیرخالی باشد.`
    );
  }
  return value;
}

function readOptionalString(
  obj: Record<string, unknown>,
  key: string,
  path: string,
  allowEmpty = false
): string | undefined {
  if (!hasOwn(obj, key)) return undefined;
  const value = obj[key];
  if (typeof value !== 'string' || (!allowEmpty && value.trim().length === 0)) {
    throw new DecodeFailure(
      'INVALID_FIELD_TYPE',
      `${path}.${key}`,
      `فیلد اختیاری «${key}» باید رشته متنی معتبر باشد.`
    );
  }
  return value;
}

function readRequiredBoolean(obj: Record<string, unknown>, key: string, path: string): boolean {
  if (!hasOwn(obj, key)) {
    throw new DecodeFailure(
      'MISSING_REQUIRED_FIELD',
      `${path}.${key}`,
      `فیلد ضروری «${key}» وجود ندارد.`
    );
  }
  const value = obj[key];
  if (typeof value !== 'boolean') {
    throw new DecodeFailure(
      'INVALID_FIELD_TYPE',
      `${path}.${key}`,
      `فیلد «${key}» باید دقیقاً boolean باشد.`
    );
  }
  return value;
}

function readSafeInteger(
  obj: Record<string, unknown>,
  key: string,
  path: string,
  minValue: number
): number {
  if (!hasOwn(obj, key)) {
    throw new DecodeFailure(
      'MISSING_REQUIRED_FIELD',
      `${path}.${key}`,
      `فیلد عددی ضروری «${key}» وجود ندارد.`
    );
  }
  const value = obj[key];
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < minValue) {
    throw new DecodeFailure(
      'INVALID_FIELD_TYPE',
      `${path}.${key}`,
      `فیلد «${key}» باید عدد صحیح معتبر و حداقل ${minValue} باشد.`
    );
  }
  return value;
}

function readRequiredArray(obj: Record<string, unknown>, key: string, path: string): unknown[] {
  if (!hasOwn(obj, key)) {
    throw new DecodeFailure(
      'MISSING_REQUIRED_FIELD',
      `${path}.${key}`,
      `فیلد آرایه‌ای ضروری «${key}» وجود ندارد.`
    );
  }
  const value = obj[key];
  if (!Array.isArray(value)) {
    throw new DecodeFailure(
      'INVALID_FIELD_TYPE',
      `${path}.${key}`,
      `فیلد «${key}» باید آرایه باشد.`
    );
  }
  return value;
}

function readRequiredStringArray(
  obj: Record<string, unknown>,
  key: string,
  path: string
): string[] {
  const arr = readRequiredArray(obj, key, path);
  const out: string[] = [];
  for (let i = 0; i < arr.length; i++) {
    const item = arr[i];
    if (typeof item !== 'string' || item.trim().length === 0) {
      throw new DecodeFailure(
        'INVALID_FIELD_TYPE',
        `${path}.${key}[${i}]`,
        `عنصر رشته در مسیر ${path}.${key}[${i}] نامعتبر یا خالی است.`
      );
    }
    out.push(item);
  }
  return out;
}

function readStringMap(
  value: unknown,
  path: string
): Record<string, string> {
  if (!isPlainRecord(value)) {
    throw new DecodeFailure(
      'INVALID_FIELD_TYPE',
      path,
      `مقدار مسیر ${path} باید شیء نگاشت کلید به رشته باشد.`
    );
  }
  const result: Record<string, string> = {};
  for (const key of Object.getOwnPropertyNames(value)) {
    if (FORBIDDEN_OBJECT_KEYS.has(key)) {
      throw new DecodeFailure(
        'FORBIDDEN_KEY_PROTOTYPE_POLLUTION',
        `${path}.${key}`,
        `کلید ممنوع «${key}» در نگاشت ${path} مجاز نیست.`
      );
    }
    if (key.trim().length === 0) {
      throw new DecodeFailure(
        'INVALID_FIELD_TYPE',
        `${path}.${key}`,
        `کلید خالی در نگاشت ${path} مجاز نیست.`
      );
    }
    const item = value[key];
    if (typeof item !== 'string' || item.trim().length === 0) {
      throw new DecodeFailure(
        'INVALID_FIELD_TYPE',
        `${path}.${key}`,
        `مقدار کلید «${key}» در ${path} باید رشته غیرخالی باشد.`
      );
    }
    result[key] = item;
  }
  return result;
}

function readIsoDate(obj: Record<string, unknown>, key: string, path: string): string {
  const dateText = readRequiredString(obj, key, path);
  if (parseIsoDateToDayNumber(dateText) === null) {
    throw new DecodeFailure(
      'INVALID_DATE',
      `${path}.${key}`,
      `تاریخ «${dateText}» در مسیر ${path}.${key} قالب تقویمی معتبر YYYY-MM-DD ندارد.`
    );
  }
  return dateText;
}

function readMarjaId(obj: Record<string, unknown>, key: string, path: string): SelectedMarjaId {
  if (!hasOwn(obj, key)) {
    throw new DecodeFailure(
      'MISSING_REQUIRED_FIELD',
      `${path}.${key}`,
      `شناسه مرجع (${key}) وجود ندارد.`
    );
  }
  const value = obj[key];
  if (!isSelectedMarjaId(value)) {
    throw new DecodeFailure(
      'INVALID_MARJA_ID',
      `${path}.${key}`,
      `شناسه مرجع «${String(value)}» در فهرست چهار مرجع منتخب پروژه معتبر نیست.`
    );
  }
  return value;
}

function readCurrencyUnit(obj: Record<string, unknown>, key: string, path: string): CurrencyUnit {
  if (!hasOwn(obj, key)) {
    throw new DecodeFailure(
      'INVALID_CURRENCY_UNIT',
      `${path}.${key}`,
      `واحد پول (${key}) مشخص نشده است.`
    );
  }
  const value = obj[key];
  if (!isSupportedCurrencyUnit(value)) {
    throw new DecodeFailure(
      'INVALID_CURRENCY_UNIT',
      `${path}.${key}`,
      `واحد پول «${String(value)}» در فهرست واحدهای مجاز پروژه نیست.`
    );
  }
  return value;
}

// ---------------------------------------------------------------------------
// Exact BigInt & ExactRational Encoding / Decoding (Zero Number Coercion)
// ---------------------------------------------------------------------------

export function encodeExactBigInt(value: bigint): string {
  if (typeof value !== 'bigint') {
    throw new TypeError('encodeExactBigInt requires a bigint value.');
  }
  return value.toString(10);
}

export function decodeExactBigInt(
  raw: unknown,
  path = '$',
  maxDigits: number = DEFAULT_INTERCHANGE_LIMITS.maxBigIntDigits
): bigint {
  if (typeof raw !== 'string') {
    throw new DecodeFailure(
      'INVALID_EXACT_RATIONAL',
      path,
      `مقدار عدد صحیح بزرگ در ${path} باید رشته مبنای ۱۰ باشد؛ نوع عددی ممیز شناور پذیرفته نمی‌شود.`
    );
  }
  if (raw.length > maxDigits + (raw.startsWith('-') ? 1 : 0)) {
    throw new DecodeFailure(
      'INVALID_EXACT_RATIONAL',
      path,
      `طول ارقام عدد صحیح در ${path} از سقف مجاز (${maxDigits} رقم) بیشتر است.`
    );
  }
  if (!CANONICAL_INT_REGEX.test(raw) || raw === '-0') {
    throw new DecodeFailure(
      'INVALID_EXACT_RATIONAL',
      path,
      `رشته عدد صحیح «${raw}» در ${path} قالب استاندارد مبنای ۱۰ ندارد.`
    );
  }
  return BigInt(raw);
}

function encodeExactRational(value: ExactRational, path: string): SerializedExactRational {
  if (!isExactRational(value)) {
    throw new TypeError(`Expected ExactRational at ${path}.`);
  }
  return {
    numerator: encodeExactBigInt(value.numerator),
    denominator: encodeExactBigInt(value.denominator),
  };
}

function decodeExactRational(
  raw: unknown,
  path: string,
  limits: ResolvedDecodeLimits
): ExactRational {
  const obj = assertClosedObject(raw, ['numerator', 'denominator'], path, 'INVALID_EXACT_RATIONAL');
  if (!hasOwn(obj, 'numerator') || !hasOwn(obj, 'denominator')) {
    throw new DecodeFailure(
      'INVALID_EXACT_RATIONAL',
      path,
      `ساختار ExactRational در ${path} باید شامل numerator و denominator باشد.`
    );
  }

  const numRaw = obj.numerator;
  const denRaw = obj.denominator;

  if (typeof numRaw !== 'string' || typeof denRaw !== 'string') {
    throw new DecodeFailure(
      'INVALID_EXACT_RATIONAL',
      path,
      `صورت و مخرج ExactRational در ${path} باید رشته عدد صحیح مبنای ۱۰ باشند (تبدیل به Number ممنوع است).`
    );
  }

  if (denRaw === '0' || denRaw === '-0') {
    throw new DecodeFailure(
      'ZERO_DENOMINATOR',
      `${path}.denominator`,
      `مخرج کسر در ${path} صفر است؛ کسر با مخرج صفر پذیرفته نمی‌شود.`
    );
  }

  const num = decodeExactBigInt(numRaw, `${path}.numerator`, limits.maxBigIntDigits);
  if (denRaw.length > limits.maxBigIntDigits || !POSITIVE_INT_REGEX.test(denRaw)) {
    throw new DecodeFailure(
      'INVALID_EXACT_RATIONAL',
      `${path}.denominator`,
      `مخرج کسر «${denRaw}» در ${path} باید رشته عدد صحیح اکیداً مثبت مبنای ۱۰ باشد.`
    );
  }
  const den = BigInt(denRaw);
  return ExactRational.fromFraction(num, den);
}

// ---------------------------------------------------------------------------
// MoneyAmount, FactValue, ExchangeRate, TaqlidContext, SyntheticMarjaPack
// ---------------------------------------------------------------------------

function encodeMoneyAmount(money: MoneyAmount, path: string): Record<string, unknown> {
  if (!isValidMoneyAmount(money)) {
    throw new TypeError(`Invalid MoneyAmount at ${path}.`);
  }
  const out: Record<string, unknown> = {
    amount: encodeExactRational(money.amount, `${path}.amount`),
    unit: money.unit,
  };
  if (money.rawInput !== undefined) {
    if (typeof money.rawInput !== 'string') {
      throw new TypeError(`MoneyAmount.rawInput must be string at ${path}.`);
    }
    out.rawInput = money.rawInput;
  }
  if (money.normalizedInput !== undefined) {
    if (typeof money.normalizedInput !== 'string') {
      throw new TypeError(`MoneyAmount.normalizedInput must be string at ${path}.`);
    }
    out.normalizedInput = money.normalizedInput;
  }
  return out;
}

function decodeMoneyAmount(
  raw: unknown,
  path: string,
  limits: ResolvedDecodeLimits
): MoneyAmount {
  const obj = assertClosedObject(
    raw,
    ['amount', 'unit', 'rawInput', 'normalizedInput'],
    path
  );
  if (!hasOwn(obj, 'amount')) {
    throw new DecodeFailure(
      'MISSING_REQUIRED_FIELD',
      `${path}.amount`,
      `فیلد amount در مبلغ ${path} وجود ندارد.`
    );
  }
  const amount = decodeExactRational(obj.amount, `${path}.amount`, limits);
  const unit = readCurrencyUnit(obj, 'unit', path);
  const rawInput = readOptionalString(obj, 'rawInput', path, true);
  const normalizedInput = readOptionalString(obj, 'normalizedInput', path, true);

  return {
    amount,
    unit,
    ...(rawInput !== undefined ? { rawInput } : {}),
    ...(normalizedInput !== undefined ? { normalizedInput } : {}),
  };
}

function encodeFactValue<T>(
  fact: FactValue<T>,
  encodeInner: (val: T, innerPath: string) => unknown,
  path: string
): Record<string, unknown> {
  if (!isPlainRecord(fact)) {
    throw new TypeError(`Invalid FactValue at ${path}.`);
  }
  if (fact.status === 'known') {
    if (!('value' in fact) || fact.value === undefined || fact.value === null) {
      throw new TypeError(`KnownFact missing value at ${path}.`);
    }
    const out: Record<string, unknown> = {
      status: 'known',
      value: encodeInner(fact.value, `${path}.value`),
    };
    if (fact.evidenceRef !== undefined) {
      if (typeof fact.evidenceRef !== 'string') {
        throw new TypeError(`KnownFact.evidenceRef must be string at ${path}.`);
      }
      out.evidenceRef = fact.evidenceRef;
    }
    return out;
  }
  if (fact.status === 'estimated_allowed') {
    if (
      !('value' in fact) ||
      fact.value === undefined ||
      fact.value === null ||
      typeof fact.basisNoteFa !== 'string' ||
      fact.basisNoteFa.trim().length === 0 ||
      typeof fact.ruleAllowingEstimateRef !== 'string' ||
      fact.ruleAllowingEstimateRef.trim().length === 0
    ) {
      throw new TypeError(`EstimatedAllowedFact missing value or metadata at ${path}.`);
    }
    return {
      status: 'estimated_allowed',
      value: encodeInner(fact.value, `${path}.value`),
      basisNoteFa: fact.basisNoteFa,
      ruleAllowingEstimateRef: fact.ruleAllowingEstimateRef,
    };
  }
  if (fact.status === 'unknown') {
    if (typeof fact.reasonFa !== 'string' || fact.reasonFa.trim().length === 0) {
      throw new TypeError(`UnknownFact missing reasonFa at ${path}.`);
    }
    return {
      status: 'unknown',
      reasonFa: fact.reasonFa,
    };
  }
  throw new TypeError(`Unsupported FactValue status at ${path}.`);
}

function decodeFactValue<T>(
  raw: unknown,
  decodeInner: (val: unknown, innerPath: string) => T,
  path: string
): FactValue<T> {
  if (!isPlainRecord(raw)) {
    throw new DecodeFailure(
      'INVALID_FACT_VALUE',
      path,
      `ساختار FactValue در ${path} معتبر نیست؛ داده نامعلوم به صفر، null یا false تبدیل نمی‌شود.`
    );
  }
  const status = raw.status;
  if (status === 'known') {
    const obj = assertClosedObject(raw, ['status', 'value', 'evidenceRef'], path, 'INVALID_FACT_VALUE');
    if (!hasOwn(obj, 'value') || obj.value === null) {
      throw new DecodeFailure(
        'INVALID_FACT_VALUE',
        `${path}.value`,
        `داده با وضعیت known در ${path} فاقد مقدار معتبر است.`
      );
    }
    const value = decodeInner(obj.value, `${path}.value`);
    const evidenceRef = readOptionalString(obj, 'evidenceRef', path, false);
    return {
      status: 'known',
      value,
      ...(evidenceRef !== undefined ? { evidenceRef } : {}),
    };
  }
  if (status === 'estimated_allowed') {
    const obj = assertClosedObject(
      raw,
      ['status', 'value', 'basisNoteFa', 'ruleAllowingEstimateRef'],
      path,
      'INVALID_FACT_VALUE'
    );
    if (!hasOwn(obj, 'value') || obj.value === null) {
      throw new DecodeFailure(
        'INVALID_FACT_VALUE',
        `${path}.value`,
        `داده تخمینی در ${path} فاقد مقدار معتبر است.`
      );
    }
    const value = decodeInner(obj.value, `${path}.value`);
    const basisNoteFa = readRequiredString(obj, 'basisNoteFa', path);
    const ruleAllowingEstimateRef = readRequiredString(obj, 'ruleAllowingEstimateRef', path);
    return {
      status: 'estimated_allowed',
      value,
      basisNoteFa,
      ruleAllowingEstimateRef,
    };
  }
  if (status === 'unknown') {
    const obj = assertClosedObject(raw, ['status', 'reasonFa'], path, 'INVALID_FACT_VALUE');
    const reasonFa = readRequiredString(obj, 'reasonFa', path);
    return {
      status: 'unknown',
      reasonFa,
    };
  }
  throw new DecodeFailure(
    'INVALID_FACT_VALUE',
    `${path}.status`,
    `وضعیت «${String(status)}» در FactValue معتبر نیست.`
  );
}

function encodeExchangeRate(rate: ExchangeRateRecord, path: string): Record<string, unknown> {
  if (!isPlainRecord(rate)) {
    throw new TypeError(`Invalid ExchangeRateRecord at ${path}.`);
  }
  if (!isSupportedCurrencyUnit(rate.fromUnit) || !isSupportedCurrencyUnit(rate.toUnit)) {
    throw new RangeError(`Unsupported currency unit in ExchangeRateRecord at ${path}.`);
  }
  if (rate.fromUnit === rate.toUnit) {
    throw new RangeError(`ExchangeRateRecord fromUnit and toUnit must differ at ${path}.`);
  }
  if (!isExactRational(rate.rate) || !rate.rate.isPositive()) {
    throw new RangeError(`ExchangeRateRecord.rate must be positive ExactRational at ${path}.`);
  }
  if (parseIsoDateToDayNumber(rate.effectiveDate) === null) {
    throw new RangeError(`Invalid effectiveDate in ExchangeRateRecord at ${path}.`);
  }
  if (!VALID_EXCHANGE_BASES.has(rate.basis)) {
    throw new RangeError(`Invalid basis in ExchangeRateRecord at ${path}.`);
  }
  return {
    rateId: rate.rateId,
    version: rate.version,
    fromUnit: rate.fromUnit,
    toUnit: rate.toUnit,
    rate: encodeExactRational(rate.rate, `${path}.rate`),
    effectiveDate: rate.effectiveDate,
    source: rate.source,
    basis: rate.basis,
  };
}

function decodeExchangeRates(
  rawList: unknown,
  path: string,
  limits: ResolvedDecodeLimits
): ExchangeRateRecord[] {
  if (!Array.isArray(rawList)) {
    throw new DecodeFailure('INVALID_FIELD_TYPE', path, `فهرست نرخ‌های تبدیل در ${path} باید آرایه باشد.`);
  }
  const out: ExchangeRateRecord[] = [];
  const seenRateIds = new Set<string>();
  const seenDirections = new Set<string>();

  for (let i = 0; i < rawList.length; i++) {
    const itemPath = `${path}[${i}]`;
    const obj = assertClosedObject(
      rawList[i],
      ['rateId', 'version', 'fromUnit', 'toUnit', 'rate', 'effectiveDate', 'source', 'basis'],
      itemPath
    );
    const rateId = readRequiredString(obj, 'rateId', itemPath);
    if (seenRateIds.has(rateId)) {
      throw new DecodeFailure(
        'INCONSISTENT_IDS_OR_HISTORY',
        `${itemPath}.rateId`,
        `شناسه نرخ تبدیل «${rateId}» تکراری است.`
      );
    }
    seenRateIds.add(rateId);

    const version = readRequiredString(obj, 'version', itemPath);
    const fromUnit = readCurrencyUnit(obj, 'fromUnit', itemPath);
    const toUnit = readCurrencyUnit(obj, 'toUnit', itemPath);
    if (fromUnit === toUnit) {
      throw new DecodeFailure(
        'INCONSISTENT_IDS_OR_HISTORY',
        itemPath,
        `نرخ تبدیل ${rateId} نمی‌تواند واحد مبدأ و مقصد یکسان (${fromUnit}) داشته باشد.`
      );
    }
    const dirKey = `${fromUnit}->${toUnit}`;
    if (seenDirections.has(dirKey)) {
      throw new DecodeFailure(
        'INCONSISTENT_IDS_OR_HISTORY',
        itemPath,
        `چند نرخ جهت‌دار برای ${dirKey} ثبت شده است؛ نرخ مبهم پذیرفته نمی‌شود.`
      );
    }
    seenDirections.add(dirKey);

    const rate = decodeExactRational(obj.rate, `${itemPath}.rate`, limits);
    if (!rate.isPositive()) {
      throw new DecodeFailure(
        'INVALID_EXACT_RATIONAL',
        `${itemPath}.rate`,
        `نرخ تبدیل ${rateId} باید اکیداً مثبت باشد.`
      );
    }
    const effectiveDate = readIsoDate(obj, 'effectiveDate', itemPath);
    const source = readRequiredString(obj, 'source', itemPath);
    const basisRaw = readRequiredString(obj, 'basis', itemPath);
    if (!VALID_EXCHANGE_BASES.has(basisRaw)) {
      throw new DecodeFailure(
        'INVALID_FIELD_TYPE',
        `${itemPath}.basis`,
        `مبنای نرخ تبدیل «${basisRaw}» معتبر نیست.`
      );
    }

    out.push({
      rateId,
      version,
      fromUnit,
      toUnit,
      rate,
      effectiveDate,
      source,
      basis: basisRaw as ExchangeRateRecord['basis'],
    });
  }

  return out;
}

function encodeTaqlidContext(context: TaqlidContext, path: string): Record<string, unknown> {
  if (!isPlainRecord(context) || !isSelectedMarjaId(context.primaryMarjaId)) {
    throw new RangeError(`Invalid TaqlidContext at ${path}.`);
  }
  if (!isPlainRecord(context.periodPolicy)) {
    throw new TypeError(`Missing periodPolicy at ${path}.`);
  }
  const out: Record<string, unknown> = {
    primaryMarjaId: context.primaryMarjaId,
    effectiveDate: context.effectiveDate,
    periodPolicy: {
      periodId: context.periodPolicy.periodId,
      periodMode: context.periodPolicy.periodMode,
      calendarSystem: context.periodPolicy.calendarSystem,
      periodStartDate: context.periodPolicy.periodStartDate,
      periodEndDate: context.periodPolicy.periodEndDate,
    },
  };
  if (context.baqaPermissionMarjaId !== undefined) {
    if (!isSelectedMarjaId(context.baqaPermissionMarjaId)) {
      throw new RangeError(`Invalid baqaPermissionMarjaId at ${path}.`);
    }
    out.baqaPermissionMarjaId = context.baqaPermissionMarjaId;
  }
  if (context.precautionFallbackMarjaId !== undefined) {
    if (!isSelectedMarjaId(context.precautionFallbackMarjaId)) {
      throw new RangeError(`Invalid precautionFallbackMarjaId at ${path}.`);
    }
    out.precautionFallbackMarjaId = context.precautionFallbackMarjaId;
  }
  return out;
}

function decodeTaqlidContext(
  raw: unknown,
  path: string,
  requireOrderedPeriod: boolean
): TaqlidContext {
  const obj = assertClosedObject(
    raw,
    [
      'primaryMarjaId',
      'baqaPermissionMarjaId',
      'precautionFallbackMarjaId',
      'effectiveDate',
      'periodPolicy',
    ],
    path
  );
  const primaryMarjaId = readMarjaId(obj, 'primaryMarjaId', path);
  const baqaPermissionMarjaId = hasOwn(obj, 'baqaPermissionMarjaId')
    ? readMarjaId(obj, 'baqaPermissionMarjaId', path)
    : undefined;
  const precautionFallbackMarjaId = hasOwn(obj, 'precautionFallbackMarjaId')
    ? readMarjaId(obj, 'precautionFallbackMarjaId', path)
    : undefined;
  const effectiveDate = readIsoDate(obj, 'effectiveDate', path);

  const policyPath = `${path}.periodPolicy`;
  const policyObj = assertClosedObject(
    obj.periodPolicy,
    ['periodId', 'periodMode', 'calendarSystem', 'periodStartDate', 'periodEndDate'],
    policyPath
  );
  const periodId = readRequiredString(policyObj, 'periodId', policyPath);
  const periodModeRaw = readRequiredString(policyObj, 'periodMode', policyPath);
  if (!VALID_PERIOD_MODES.has(periodModeRaw)) {
    throw new DecodeFailure(
      'INVALID_FIELD_TYPE',
      `${policyPath}.periodMode`,
      `حالت دوره «${periodModeRaw}» معتبر نیست.`
    );
  }
  const calendarRaw = readRequiredString(policyObj, 'calendarSystem', policyPath);
  if (!VALID_CALENDAR_SYSTEMS.has(calendarRaw)) {
    throw new DecodeFailure(
      'INVALID_FIELD_TYPE',
      `${policyPath}.calendarSystem`,
      `تقویم «${calendarRaw}» معتبر نیست.`
    );
  }
  const periodStartDate = readIsoDate(policyObj, 'periodStartDate', policyPath);
  const periodEndDate = readIsoDate(policyObj, 'periodEndDate', policyPath);
  if (requireOrderedPeriod) {
    const startDay = parseIsoDateToDayNumber(periodStartDate)!;
    const endDay = parseIsoDateToDayNumber(periodEndDate)!;
    if (startDay > endDay) {
      throw new DecodeFailure(
        'INVALID_DATE',
        policyPath,
        `بازه دوره (${periodStartDate} تا ${periodEndDate}) معکوس و نامعتبر است.`
      );
    }
  }

  const periodPolicy: PeriodPolicy = {
    periodId,
    periodMode: periodModeRaw as PeriodMode,
    calendarSystem: calendarRaw as CalendarSystem,
    periodStartDate,
    periodEndDate,
  };

  return {
    primaryMarjaId,
    ...(baqaPermissionMarjaId !== undefined ? { baqaPermissionMarjaId } : {}),
    ...(precautionFallbackMarjaId !== undefined ? { precautionFallbackMarjaId } : {}),
    effectiveDate,
    periodPolicy,
  };
}

function encodeSyntheticPack(pack: SyntheticMarjaPack, path: string): Record<string, unknown> {
  if (!isPlainRecord(pack)) {
    throw new TypeError(`Invalid SyntheticMarjaPack at ${path}.`);
  }
  if (pack.packKind !== 'SYNTHETIC_P0_TEST_PACK' || pack.isRealFatwa !== false) {
    throw new Error(`Refusing to encode non-synthetic pack at ${path}.`);
  }
  if (!isSelectedMarjaId(pack.marjaId)) {
    throw new RangeError(`Invalid marjaId in pack at ${path}.`);
  }
  return {
    packId: pack.packId,
    marjaId: pack.marjaId,
    packVersion: pack.packVersion,
    packKind: 'SYNTHETIC_P0_TEST_PACK',
    isRealFatwa: false,
    coverageStatus: pack.coverageStatus,
    supportedPeriodModes: [...pack.supportedPeriodModes],
    rules: pack.rules.map((r, idx) => {
      if (r.isSyntheticTestRule !== true) {
        throw new Error(`Refusing to encode non-synthetic rule at ${path}.rules[${idx}].`);
      }
      return {
        ruleId: r.ruleId,
        topicId: r.topicId,
        titleFa: r.titleFa,
        syntheticSourceRef: r.syntheticSourceRef,
        isSyntheticTestRule: true,
        allowsEstimatedFacts: r.allowsEstimatedFacts,
        requiresExternalAuthorizedVakil: r.requiresExternalAuthorizedVakil,
      };
    }),
  };
}

function decodeSyntheticPacks(rawList: unknown, path: string): SyntheticMarjaPack[] {
  if (!Array.isArray(rawList)) {
    throw new DecodeFailure('INVALID_PACK_DEFINITION', path, `فهرست بسته‌ها در ${path} باید آرایه باشد.`);
  }
  const packs: SyntheticMarjaPack[] = [];
  const seenMaraji = new Set<SelectedMarjaId>();
  const seenPackIds = new Set<string>();

  for (let i = 0; i < rawList.length; i++) {
    const pPath = `${path}[${i}]`;
    const obj = assertClosedObject(
      rawList[i],
      [
        'packId',
        'marjaId',
        'packVersion',
        'packKind',
        'isRealFatwa',
        'coverageStatus',
        'supportedPeriodModes',
        'rules',
      ],
      pPath,
      'INVALID_PACK_DEFINITION'
    );
    const packId = readRequiredString(obj, 'packId', pPath);
    const marjaId = readMarjaId(obj, 'marjaId', pPath);
    const packVersion = readRequiredString(obj, 'packVersion', pPath);

    if (obj.packKind !== 'SYNTHETIC_P0_TEST_PACK') {
      throw new DecodeFailure(
        'FORGED_AUTHORITY_OR_STATUS_FLAG',
        `${pPath}.packKind`,
        `نوع بسته «${String(obj.packKind)}» مجاز نیست؛ فقط SYNTHETIC_P0_TEST_PACK در P0 پذیرفته می‌شود.`
      );
    }
    if (obj.isRealFatwa !== false) {
      throw new DecodeFailure(
        'FORGED_AUTHORITY_OR_STATUS_FLAG',
        `${pPath}.isRealFatwa`,
        `تلاش برای واردکردن بسته با پرچم فتوای واقعی رد شد؛ در P0 مقدار isRealFatwa باید دقیقاً false باشد.`
      );
    }

    const coverageStatus = readRequiredString(obj, 'coverageStatus', pPath);
    if (coverageStatus !== 'covered_synthetic' && coverageStatus !== 'empty_not_covered') {
      throw new DecodeFailure(
        'INVALID_PACK_DEFINITION',
        `${pPath}.coverageStatus`,
        `وضعیت پوشش بسته «${coverageStatus}» معتبر نیست.`
      );
    }

    if (seenMaraji.has(marjaId)) {
      throw new DecodeFailure(
        'INCONSISTENT_IDS_OR_HISTORY',
        `${pPath}.marjaId`,
        `بیش از یک بسته برای مرجع «${marjaId}» در همین سند وارد شده است.`
      );
    }
    seenMaraji.add(marjaId);

    if (seenPackIds.has(packId)) {
      throw new DecodeFailure(
        'INCONSISTENT_IDS_OR_HISTORY',
        `${pPath}.packId`,
        `شناسه بسته «${packId}» تکراری است.`
      );
    }
    seenPackIds.add(packId);

    const rawModes = readRequiredArray(obj, 'supportedPeriodModes', pPath);
    const supportedPeriodModes: PeriodMode[] = [];
    for (let m = 0; m < rawModes.length; m++) {
      const mode = rawModes[m];
      if (typeof mode !== 'string' || !VALID_PERIOD_MODES.has(mode)) {
        throw new DecodeFailure(
          'INVALID_PACK_DEFINITION',
          `${pPath}.supportedPeriodModes[${m}]`,
          `حالت دوره «${String(mode)}» در بسته ${packId} معتبر نیست.`
        );
      }
      supportedPeriodModes.push(mode as PeriodMode);
    }

    const rawRules = readRequiredArray(obj, 'rules', pPath);
    const rules: SyntheticRuleDefinition[] = [];
    const seenRuleIds = new Set<string>();
    for (let rIdx = 0; rIdx < rawRules.length; rIdx++) {
      const rPath = `${pPath}.rules[${rIdx}]`;
      const rObj = assertClosedObject(
        rawRules[rIdx],
        [
          'ruleId',
          'topicId',
          'titleFa',
          'syntheticSourceRef',
          'isSyntheticTestRule',
          'allowsEstimatedFacts',
          'requiresExternalAuthorizedVakil',
        ],
        rPath,
        'INVALID_PACK_DEFINITION'
      );
      const ruleId = readRequiredString(rObj, 'ruleId', rPath);
      if (seenRuleIds.has(ruleId)) {
        throw new DecodeFailure(
          'INCONSISTENT_IDS_OR_HISTORY',
          `${rPath}.ruleId`,
          `شناسه قاعده «${ruleId}» در بسته ${packId} تکراری است.`
        );
      }
      seenRuleIds.add(ruleId);

      const topicRaw = readRequiredString(rObj, 'topicId', rPath);
      if (!VALID_TOPIC_IDS.has(topicRaw)) {
        throw new DecodeFailure(
          'INVALID_PACK_DEFINITION',
          `${rPath}.topicId`,
          `موضوع «${topicRaw}» در بسته ${packId} معتبر نیست.`
        );
      }
      const titleFa = readRequiredString(rObj, 'titleFa', rPath);
      const syntheticSourceRef = readRequiredString(rObj, 'syntheticSourceRef', rPath);
      if (rObj.isSyntheticTestRule !== true) {
        throw new DecodeFailure(
          'FORGED_AUTHORITY_OR_STATUS_FLAG',
          `${rPath}.isSyntheticTestRule`,
          `تمام قواعد P0 باید صریحاً isSyntheticTestRule: true داشته باشند.`
        );
      }
      const allowsEstimatedFacts = readRequiredBoolean(rObj, 'allowsEstimatedFacts', rPath);
      const requiresExternalAuthorizedVakil = readRequiredBoolean(
        rObj,
        'requiresExternalAuthorizedVakil',
        rPath
      );

      rules.push({
        ruleId,
        topicId: topicRaw as SyntheticTopicId,
        titleFa,
        syntheticSourceRef,
        isSyntheticTestRule: true,
        allowsEstimatedFacts,
        requiresExternalAuthorizedVakil,
      });
    }

    if (coverageStatus === 'empty_not_covered' && rules.length > 0) {
      throw new DecodeFailure(
        'INVALID_PACK_DEFINITION',
        pPath,
        `بسته ${packId} با وضعیت empty_not_covered نمی‌تواند دارای قاعده فعال باشد.`
      );
    }

    packs.push({
      packId,
      marjaId,
      packVersion,
      packKind: 'SYNTHETIC_P0_TEST_PACK',
      isRealFatwa: false,
      coverageStatus,
      supportedPeriodModes,
      rules,
    });
  }

  return packs;
}

// ---------------------------------------------------------------------------
// EvaluationLineInput & SyntheticEvaluationRequest
// ---------------------------------------------------------------------------

function encodeLineInput(line: EvaluationLineInput, path: string): Record<string, unknown> {
  if (!isPlainRecord(line)) {
    throw new TypeError(`Invalid EvaluationLineInput at ${path}.`);
  }
  switch (line.kind) {
    case 'synthetic_simple_share': {
      const out: Record<string, unknown> = {
        kind: 'synthetic_simple_share',
        lineId: line.lineId,
        labelFa: line.labelFa,
        syntheticShareRatio: encodeExactRational(
          line.syntheticShareRatio,
          `${path}.syntheticShareRatio`
        ),
        subjectEligibleFact: encodeFactValue(
          line.subjectEligibleFact,
          (v, p) => {
            if (typeof v !== 'boolean') {
              throw new TypeError(`Expected boolean at ${p}.`);
            }
            return v;
          },
          `${path}.subjectEligibleFact`
        ),
      };
      if (line.rawAmount !== undefined) out.rawAmount = line.rawAmount;
      if (line.unit !== undefined) out.unit = line.unit;
      if (line.amountFact !== undefined) {
        out.amountFact = encodeFactValue(
          line.amountFact,
          (v, p) => encodeMoneyAmount(v, p),
          `${path}.amountFact`
        );
      }
      return out;
    }
    case 'synthetic_external_settlement_estimate': {
      const out: Record<string, unknown> = {
        kind: 'synthetic_external_settlement_estimate',
        lineId: line.lineId,
        labelFa: line.labelFa,
        scenarioKind: line.scenarioKind,
        baseAmountFact: encodeFactValue(
          line.baseAmountFact,
          (v, p) => encodeMoneyAmount(v, p),
          `${path}.baseAmountFact`
        ),
        adjustmentFactorFact: encodeFactValue(
          line.adjustmentFactorFact,
          (v, p) => encodeExactRational(v, p),
          `${path}.adjustmentFactorFact`
        ),
      };
      if (line.installmentPlan !== undefined) {
        out.installmentPlan = {
          totalInstallments: line.installmentPlan.totalInstallments,
          areInstallmentsEqual: line.installmentPlan.areInstallmentsEqual,
          doubtfulInstallmentCount: line.installmentPlan.doubtfulInstallmentCount,
        };
      }
      return out;
    }
    case 'synthetic_installment_window_5d':
      return {
        kind: 'synthetic_installment_window_5d',
        lineId: line.lineId,
        labelFa: line.labelFa,
        yearEndBalance: encodeMoneyAmount(line.yearEndBalance, `${path}.yearEndBalance`),
        installments: line.installments.map((inst, idx) => ({
          installmentId: inst.installmentId,
          labelFa: inst.labelFa,
          dueDate: inst.dueDate,
          amount: encodeMoneyAmount(inst.amount, `${path}.installments[${idx}].amount`),
        })),
      };
    case 'synthetic_mixed_pool': {
      const out: Record<string, unknown> = {
        kind: 'synthetic_mixed_pool',
        lineId: line.lineId,
        labelFa: line.labelFa,
        accountId: line.accountId,
        distinctOrigins: [...line.distinctOrigins],
      };
      if (line.explicitAllocationRuleRef !== undefined) {
        out.explicitAllocationRuleRef = line.explicitAllocationRuleRef;
      }
      return out;
    }
    default:
      throw new TypeError(`Unsupported EvaluationLineInput.kind at ${path}.`);
  }
}

function decodeLineInput(
  raw: unknown,
  path: string,
  limits: ResolvedDecodeLimits
): EvaluationLineInput {
  if (!isPlainRecord(raw)) {
    throw new DecodeFailure('INVALID_FIELD_TYPE', path, `ردیف ورودی در ${path} باید شیء معتبر باشد.`);
  }
  const kind = raw.kind;
  switch (kind) {
    case 'synthetic_simple_share': {
      const obj = assertClosedObject(
        raw,
        [
          'kind',
          'lineId',
          'labelFa',
          'rawAmount',
          'unit',
          'amountFact',
          'syntheticShareRatio',
          'subjectEligibleFact',
        ],
        path
      );
      const lineId = readRequiredString(obj, 'lineId', path);
      const labelFa = readRequiredString(obj, 'labelFa', path);

      let rawAmount: string | null | undefined;
      if (Object.prototype.hasOwnProperty.call(obj, 'rawAmount')) {
        if (obj.rawAmount !== null && typeof obj.rawAmount !== 'string') {
          throw new DecodeFailure(
            'INVALID_FIELD_TYPE',
            `${path}.rawAmount`,
            `فیلد rawAmount در ${path} باید رشته یا null باشد.`
          );
        }
        rawAmount = obj.rawAmount;
      }

      let unit: CurrencyUnit | null | undefined;
      if (Object.prototype.hasOwnProperty.call(obj, 'unit')) {
        if (obj.unit === null) {
          unit = null;
        } else if (isSupportedCurrencyUnit(obj.unit)) {
          unit = obj.unit;
        } else {
          throw new DecodeFailure(
            'INVALID_CURRENCY_UNIT',
            `${path}.unit`,
            `واحد پول «${String(obj.unit)}» در ${path} معتبر نیست.`
          );
        }
      }

      const amountFact = hasOwn(obj, 'amountFact')
        ? decodeFactValue(
            obj.amountFact,
            (v, p) => decodeMoneyAmount(v, p, limits),
            `${path}.amountFact`
          )
        : undefined;

      if (!hasOwn(obj, 'syntheticShareRatio')) {
        throw new DecodeFailure(
          'MISSING_REQUIRED_FIELD',
          `${path}.syntheticShareRatio`,
          `فیلد syntheticShareRatio در ${path} وجود ندارد.`
        );
      }
      const syntheticShareRatio = decodeExactRational(
        obj.syntheticShareRatio,
        `${path}.syntheticShareRatio`,
        limits
      );
      if (syntheticShareRatio.isNegative() || syntheticShareRatio.compareTo(ExactRational.ONE) === 1) {
        throw new DecodeFailure(
          'INVALID_EXACT_RATIONAL',
          `${path}.syntheticShareRatio`,
          `نسبت سهم مصنوعی در ${path} باید در بازه [0, 1] باشد.`
        );
      }

      if (!hasOwn(obj, 'subjectEligibleFact')) {
        throw new DecodeFailure(
          'MISSING_REQUIRED_FIELD',
          `${path}.subjectEligibleFact`,
          `فیلد subjectEligibleFact در ${path} وجود ندارد.`
        );
      }
      const subjectEligibleFact = decodeFactValue(
        obj.subjectEligibleFact,
        (v, p) => {
          if (typeof v !== 'boolean') {
            throw new DecodeFailure(
              'INVALID_FACT_VALUE',
              p,
              `مقدار شمول در ${p} باید دقیقاً boolean باشد.`
            );
          }
          return v;
        },
        `${path}.subjectEligibleFact`
      );

      const line: SimpleShareLineInput = {
        kind: 'synthetic_simple_share',
        lineId,
        labelFa,
        ...(Object.prototype.hasOwnProperty.call(obj, 'rawAmount') ? { rawAmount } : {}),
        ...(Object.prototype.hasOwnProperty.call(obj, 'unit') ? { unit } : {}),
        ...(amountFact !== undefined ? { amountFact } : {}),
        syntheticShareRatio,
        subjectEligibleFact,
      };
      return line;
    }

    case 'synthetic_external_settlement_estimate': {
      const obj = assertClosedObject(
        raw,
        [
          'kind',
          'lineId',
          'labelFa',
          'scenarioKind',
          'baseAmountFact',
          'adjustmentFactorFact',
          'installmentPlan',
        ],
        path
      );
      const lineId = readRequiredString(obj, 'lineId', path);
      const labelFa = readRequiredString(obj, 'labelFa', path);
      const scenarioKind = readRequiredString(obj, 'scenarioKind', path);
      if (
        scenarioKind !== 'unknown_duration_synthetic_tenth' &&
        scenarioKind !== 'twelve_equal_installments_synthetic_1_120'
      ) {
        throw new DecodeFailure(
          'INVALID_FIELD_TYPE',
          `${path}.scenarioKind`,
          `نوع سناریوی مصالحه «${scenarioKind}» معتبر نیست.`
        );
      }
      if (!hasOwn(obj, 'baseAmountFact')) {
        throw new DecodeFailure(
          'MISSING_REQUIRED_FIELD',
          `${path}.baseAmountFact`,
          `فیلد baseAmountFact در ${path} وجود ندارد.`
        );
      }
      const baseAmountFact = decodeFactValue(
        obj.baseAmountFact,
        (v, p) => decodeMoneyAmount(v, p, limits),
        `${path}.baseAmountFact`
      );
      if (!hasOwn(obj, 'adjustmentFactorFact')) {
        throw new DecodeFailure(
          'MISSING_REQUIRED_FIELD',
          `${path}.adjustmentFactorFact`,
          `فیلد adjustmentFactorFact در ${path} وجود ندارد.`
        );
      }
      const adjustmentFactorFact = decodeFactValue(
        obj.adjustmentFactorFact,
        (v, p) => {
          const r = decodeExactRational(v, p, limits);
          if (!r.isPositive()) {
            throw new DecodeFailure(
              'INVALID_EXACT_RATIONAL',
              p,
              `ضریب تعدیل در ${p} باید اکیداً مثبت باشد.`
            );
          }
          return r;
        },
        `${path}.adjustmentFactorFact`
      );

      let installmentPlan: ExternalSettlementEstimateLineInput['installmentPlan'];
      if (hasOwn(obj, 'installmentPlan')) {
        const planPath = `${path}.installmentPlan`;
        const planObj = assertClosedObject(
          obj.installmentPlan,
          ['totalInstallments', 'areInstallmentsEqual', 'doubtfulInstallmentCount'],
          planPath
        );
        installmentPlan = {
          totalInstallments: readSafeInteger(planObj, 'totalInstallments', planPath, 1),
          areInstallmentsEqual: readRequiredBoolean(planObj, 'areInstallmentsEqual', planPath),
          doubtfulInstallmentCount: readSafeInteger(
            planObj,
            'doubtfulInstallmentCount',
            planPath,
            0
          ),
        };
      }

      const line: ExternalSettlementEstimateLineInput = {
        kind: 'synthetic_external_settlement_estimate',
        lineId,
        labelFa,
        scenarioKind,
        baseAmountFact,
        adjustmentFactorFact,
        ...(installmentPlan !== undefined ? { installmentPlan } : {}),
      };
      return line;
    }

    case 'synthetic_installment_window_5d': {
      const obj = assertClosedObject(
        raw,
        ['kind', 'lineId', 'labelFa', 'yearEndBalance', 'installments'],
        path
      );
      const lineId = readRequiredString(obj, 'lineId', path);
      const labelFa = readRequiredString(obj, 'labelFa', path);
      if (!hasOwn(obj, 'yearEndBalance')) {
        throw new DecodeFailure(
          'MISSING_REQUIRED_FIELD',
          `${path}.yearEndBalance`,
          `فیلد yearEndBalance در ${path} وجود ندارد.`
        );
      }
      const yearEndBalance = decodeMoneyAmount(
        obj.yearEndBalance,
        `${path}.yearEndBalance`,
        limits
      );
      if (yearEndBalance.amount.isNegative()) {
        throw new DecodeFailure(
          'INVALID_EXACT_RATIONAL',
          `${path}.yearEndBalance`,
          `موجودی پایان سال در ${path} نمی‌تواند منفی باشد.`
        );
      }

      const rawInsts = readRequiredArray(obj, 'installments', path);
      const installments: InstallmentWindowItem[] = [];
      const seenInstIds = new Set<string>();
      for (let i = 0; i < rawInsts.length; i++) {
        const instPath = `${path}.installments[${i}]`;
        const instObj = assertClosedObject(
          rawInsts[i],
          ['installmentId', 'labelFa', 'dueDate', 'amount'],
          instPath
        );
        const installmentId = readRequiredString(instObj, 'installmentId', instPath);
        if (seenInstIds.has(installmentId)) {
          throw new DecodeFailure(
            'INCONSISTENT_IDS_OR_HISTORY',
            `${instPath}.installmentId`,
            `شناسه قسط «${installmentId}» در ردیف ${lineId} تکراری است.`
          );
        }
        seenInstIds.add(installmentId);
        const instLabelFa = readRequiredString(instObj, 'labelFa', instPath);
        const dueDate = readIsoDate(instObj, 'dueDate', instPath);
        const amount = decodeMoneyAmount(instObj.amount, `${instPath}.amount`, limits);
        if (!amount.amount.isPositive()) {
          throw new DecodeFailure(
            'INVALID_EXACT_RATIONAL',
            `${instPath}.amount`,
            `مبلغ قسط ${installmentId} باید مثبت باشد.`
          );
        }
        installments.push({
          installmentId,
          labelFa: instLabelFa,
          dueDate,
          amount,
        });
      }

      const line: InstallmentWindowLineInput = {
        kind: 'synthetic_installment_window_5d',
        lineId,
        labelFa,
        yearEndBalance,
        installments,
      };
      return line;
    }

    case 'synthetic_mixed_pool': {
      const obj = assertClosedObject(
        raw,
        ['kind', 'lineId', 'labelFa', 'accountId', 'distinctOrigins', 'explicitAllocationRuleRef'],
        path
      );
      const lineId = readRequiredString(obj, 'lineId', path);
      const labelFa = readRequiredString(obj, 'labelFa', path);
      const accountId = readRequiredString(obj, 'accountId', path);
      const distinctOrigins = readRequiredStringArray(obj, 'distinctOrigins', path);
      const explicitAllocationRuleRef = readOptionalString(obj, 'explicitAllocationRuleRef', path);
      const line: MixedPoolLineInput = {
        kind: 'synthetic_mixed_pool',
        lineId,
        labelFa,
        accountId,
        distinctOrigins,
        ...(explicitAllocationRuleRef !== undefined ? { explicitAllocationRuleRef } : {}),
      };
      return line;
    }

    default:
      throw new DecodeFailure(
        'INVALID_FIELD_TYPE',
        `${path}.kind`,
        `نوع ردیف «${String(kind)}» در قرارداد ورودی P0 پشتیبانی نمی‌شود.`
      );
  }
}

function encodeCaseInput(
  request: SyntheticEvaluationRequest,
  path: string
): Record<string, unknown> {
  if (!isPlainRecord(request)) {
    throw new TypeError(`Invalid SyntheticEvaluationRequest at ${path}.`);
  }
  const out: Record<string, unknown> = {
    caseId: request.caseId,
    evaluatedAt: request.evaluatedAt,
    taqlidContext: encodeTaqlidContext(request.taqlidContext, `${path}.taqlidContext`),
    lines: request.lines.map((line, idx) => encodeLineInput(line, `${path}.lines[${idx}]`)),
  };
  if (request.exchangeRates !== undefined) {
    out.exchangeRates = request.exchangeRates.map((r, idx) =>
      encodeExchangeRate(r, `${path}.exchangeRates[${idx}]`)
    );
  }
  return out;
}

function decodeCaseInput(
  raw: unknown,
  path: string,
  limits: ResolvedDecodeLimits
): SyntheticEvaluationRequest {
  const obj = assertClosedObject(
    raw,
    ['caseId', 'evaluatedAt', 'taqlidContext', 'exchangeRates', 'lines'],
    path
  );
  const caseId = readRequiredString(obj, 'caseId', path);
  const evaluatedAt = readRequiredString(obj, 'evaluatedAt', path);
  const taqlidContext = decodeTaqlidContext(obj.taqlidContext, `${path}.taqlidContext`, true);
  const exchangeRates = hasOwn(obj, 'exchangeRates')
    ? decodeExchangeRates(obj.exchangeRates, `${path}.exchangeRates`, limits)
    : undefined;

  const rawLines = readRequiredArray(obj, 'lines', path);
  const lines: EvaluationLineInput[] = [];
  const seenLineIds = new Set<string>();
  for (let i = 0; i < rawLines.length; i++) {
    const line = decodeLineInput(rawLines[i], `${path}.lines[${i}]`, limits);
    if (seenLineIds.has(line.lineId)) {
      throw new DecodeFailure(
        'INCONSISTENT_IDS_OR_HISTORY',
        `${path}.lines[${i}].lineId`,
        `شناسه ردیف «${line.lineId}» در پرونده ${caseId} تکرار شده است.`
      );
    }
    seenLineIds.add(line.lineId);
    lines.push(line);
  }

  return {
    caseId,
    evaluatedAt,
    taqlidContext,
    ...(exchangeRates !== undefined ? { exchangeRates } : {}),
    lines,
  };
}

// ---------------------------------------------------------------------------
// AssetLedger & DeductionLedger Serialization + Conservation Verification
// ---------------------------------------------------------------------------

export function exportAssetLedgerData(ledger: AssetLedger): SerializedAssetLedgerData {
  if (!(ledger instanceof AssetLedger)) {
    throw new TypeError('exportAssetLedgerData requires an AssetLedger instance.');
  }
  return immutableCopy({
    lots: ledger.getAllLots(),
    transferEvents: ledger.getTransferEvents(),
  });
}

export function exportDeductionLedgerData(ledger: DeductionLedger): SerializedDeductionLedgerData {
  if (!(ledger instanceof DeductionLedger)) {
    throw new TypeError('exportDeductionLedgerData requires a DeductionLedger instance.');
  }
  return immutableCopy({
    appliedDeductions: ledger.getAppliedDeductions(),
  });
}

function encodeAssetLedgerData(
  data: SerializedAssetLedgerData,
  path: string
): Record<string, unknown> {
  if (!isPlainRecord(data) || !Array.isArray(data.lots) || !Array.isArray(data.transferEvents)) {
    throw new TypeError(`Invalid SerializedAssetLedgerData at ${path}.`);
  }
  return {
    lots: data.lots.map((lot, idx) => {
      const lPath = `${path}.lots[${idx}]`;
      const out: Record<string, unknown> = {
        lotId: lot.lotId,
        accountId: lot.accountId,
        labelFa: lot.labelFa,
        originStatus: lot.originStatus,
        initialAmount: encodeMoneyAmount(lot.initialAmount, `${lPath}.initialAmount`),
        remainingAmount: encodeMoneyAmount(lot.remainingAmount, `${lPath}.remainingAmount`),
      };
      if (lot.parentLotId !== undefined) out.parentLotId = lot.parentLotId;
      if (lot.transferEventId !== undefined) out.transferEventId = lot.transferEventId;
      return out;
    }),
    transferEvents: data.transferEvents.map((ev, idx) => {
      const ePath = `${path}.transferEvents[${idx}]`;
      return {
        eventId: ev.eventId,
        occurredAt: ev.occurredAt,
        fromAccountId: ev.fromAccountId,
        toAccountId: ev.toAccountId,
        sourceLotId: ev.sourceLotId,
        destinationLotId: ev.destinationLotId,
        amount: encodeMoneyAmount(ev.amount, `${ePath}.amount`),
        disposedCostBasis: encodeMoneyAmount(ev.disposedCostBasis, `${ePath}.disposedCostBasis`),
        realizedProceedsDelta: encodeMoneyAmount(
          ev.realizedProceedsDelta,
          `${ePath}.realizedProceedsDelta`
        ),
      };
    }),
  };
}

function decodeAndVerifyAssetLedgerData(
  raw: unknown,
  path: string,
  limits: ResolvedDecodeLimits
): { readonly data: SerializedAssetLedgerData; readonly ledger: AssetLedger } {
  const obj = assertClosedObject(raw, ['lots', 'transferEvents'], path, 'INVALID_LEDGER_STATE');
  const rawLots = readRequiredArray(obj, 'lots', path);
  const rawEvents = readRequiredArray(obj, 'transferEvents', path);

  const lots: AssetLot[] = [];
  const lotsById = new Map<string, AssetLot>();

  for (let i = 0; i < rawLots.length; i++) {
    const lPath = `${path}.lots[${i}]`;
    const lObj = assertClosedObject(
      rawLots[i],
      [
        'lotId',
        'accountId',
        'labelFa',
        'originStatus',
        'initialAmount',
        'remainingAmount',
        'parentLotId',
        'transferEventId',
      ],
      lPath,
      'INVALID_LEDGER_STATE'
    );
    const lotId = readRequiredString(lObj, 'lotId', lPath);
    if (lotsById.has(lotId)) {
      throw new DecodeFailure(
        'INCONSISTENT_IDS_OR_HISTORY',
        `${lPath}.lotId`,
        `شناسه جزء دارایی «${lotId}» تکراری است.`
      );
    }
    const accountId = readRequiredString(lObj, 'accountId', lPath);
    const labelFa = readRequiredString(lObj, 'labelFa', lPath);
    const originRaw = readRequiredString(lObj, 'originStatus', lPath);
    if (!VALID_LOT_ORIGINS.has(originRaw)) {
      throw new DecodeFailure(
        'INVALID_LEDGER_STATE',
        `${lPath}.originStatus`,
        `وضعیت منشأ دارایی «${originRaw}» معتبر نیست.`
      );
    }
    const initialAmount = decodeMoneyAmount(lObj.initialAmount, `${lPath}.initialAmount`, limits);
    const remainingAmount = decodeMoneyAmount(
      lObj.remainingAmount,
      `${lPath}.remainingAmount`,
      limits
    );
    if (initialAmount.unit !== remainingAmount.unit) {
      throw new DecodeFailure(
        'INVALID_LEDGER_STATE',
        lPath,
        `واحد مبلغ اولیه و مانده در جزء دارایی ${lotId} هم‌خوان نیست.`
      );
    }
    if (
      initialAmount.amount.isNegative() ||
      remainingAmount.amount.isNegative() ||
      remainingAmount.amount.compareTo(initialAmount.amount) === 1
    ) {
      throw new DecodeFailure(
        'INVALID_LEDGER_STATE',
        lPath,
        `مانده جزء دارایی ${lotId} نامعتبر یا بیشتر از مبلغ اولیه است.`
      );
    }
    const parentLotId = readOptionalString(lObj, 'parentLotId', lPath);
    const transferEventId = readOptionalString(lObj, 'transferEventId', lPath);

    const lot: AssetLot = {
      lotId,
      accountId,
      labelFa,
      originStatus: originRaw as LotOriginStatus,
      initialAmount,
      remainingAmount,
      ...(parentLotId !== undefined ? { parentLotId } : {}),
      ...(transferEventId !== undefined ? { transferEventId } : {}),
    };
    lots.push(lot);
    lotsById.set(lotId, lot);
  }

  const transferEvents: TransferEvent[] = [];
  const seenEventIds = new Set<string>();
  const outgoingTotals = new Map<string, ExactRational>();
  const createdByEventLotIds = new Set<string>();

  for (let i = 0; i < rawEvents.length; i++) {
    const ePath = `${path}.transferEvents[${i}]`;
    const eObj = assertClosedObject(
      rawEvents[i],
      [
        'eventId',
        'occurredAt',
        'fromAccountId',
        'toAccountId',
        'sourceLotId',
        'destinationLotId',
        'amount',
        'disposedCostBasis',
        'realizedProceedsDelta',
      ],
      ePath,
      'INVALID_LEDGER_STATE'
    );
    const eventId = readRequiredString(eObj, 'eventId', ePath);
    if (seenEventIds.has(eventId)) {
      throw new DecodeFailure(
        'INCONSISTENT_IDS_OR_HISTORY',
        `${ePath}.eventId`,
        `شناسه رویداد انتقال «${eventId}» تکراری است.`
      );
    }
    seenEventIds.add(eventId);

    const occurredAt = readRequiredString(eObj, 'occurredAt', ePath);
    const fromAccountId = readRequiredString(eObj, 'fromAccountId', ePath);
    const toAccountId = readRequiredString(eObj, 'toAccountId', ePath);
    const sourceLotId = readRequiredString(eObj, 'sourceLotId', ePath);
    const destinationLotId = readRequiredString(eObj, 'destinationLotId', ePath);
    const amount = decodeMoneyAmount(eObj.amount, `${ePath}.amount`, limits);
    const disposedCostBasis = decodeMoneyAmount(
      eObj.disposedCostBasis,
      `${ePath}.disposedCostBasis`,
      limits
    );
    const realizedProceedsDelta = decodeMoneyAmount(
      eObj.realizedProceedsDelta,
      `${ePath}.realizedProceedsDelta`,
      limits
    );

    if (!amount.amount.isPositive()) {
      throw new DecodeFailure(
        'INVALID_LEDGER_STATE',
        `${ePath}.amount`,
        `مبلغ انتقال در رویداد ${eventId} باید مثبت باشد.`
      );
    }
    if (
      disposedCostBasis.unit !== amount.unit ||
      !disposedCostBasis.amount.equals(amount.amount) ||
      realizedProceedsDelta.unit !== amount.unit ||
      !realizedProceedsDelta.amount.isZero()
    ) {
      throw new DecodeFailure(
        'INVALID_LEDGER_STATE',
        ePath,
        `مقادیر disposedCostBasis یا realizedProceedsDelta در رویداد انتقال ${eventId} با قرارداد انتقال P0 سازگار نیست.`
      );
    }

    const ev: TransferEvent = {
      eventId,
      occurredAt,
      fromAccountId,
      toAccountId,
      sourceLotId,
      destinationLotId,
      amount,
      disposedCostBasis,
      realizedProceedsDelta,
    };
    transferEvents.push(ev);
    createdByEventLotIds.add(destinationLotId);
    const prevOut = outgoingTotals.get(sourceLotId) ?? ExactRational.ZERO;
    outgoingTotals.set(sourceLotId, prevOut.add(amount.amount));
  }

  // Reconstruct into a brand-new AssetLedger and verify strict balance conservation
  const ledger = new AssetLedger();
  for (const lot of lots) {
    if (createdByEventLotIds.has(lot.lotId)) {
      continue;
    }
    if (lot.transferEventId !== undefined) {
      throw new DecodeFailure(
        'INVALID_LEDGER_STATE',
        `${path}.lots`,
        `جزء دارایی ${lot.lotId} به رویداد انتقال ناموجود «${lot.transferEventId}» ارجاع داده است.`
      );
    }
    const outgoing = outgoingTotals.get(lot.lotId) ?? ExactRational.ZERO;
    const preTransferRemaining = lot.remainingAmount.amount.add(outgoing);
    if (preTransferRemaining.compareTo(lot.initialAmount.amount) === 1) {
      throw new DecodeFailure(
        'INVALID_LEDGER_STATE',
        `${path}.lots`,
        `جمع مانده و انتقال‌های خروجی جزء دارایی ${lot.lotId} از مبلغ اولیه آن بیشتر است.`
      );
    }
    try {
      ledger.addLot({
        lotId: lot.lotId,
        accountId: lot.accountId,
        labelFa: lot.labelFa,
        originStatus: lot.originStatus,
        initialAmount: lot.initialAmount,
        remainingAmount: {
          amount: preTransferRemaining,
          unit: lot.remainingAmount.unit,
          ...(lot.remainingAmount.rawInput !== undefined
            ? { rawInput: lot.remainingAmount.rawInput }
            : {}),
          ...(lot.remainingAmount.normalizedInput !== undefined
            ? { normalizedInput: lot.remainingAmount.normalizedInput }
            : {}),
        },
        ...(lot.parentLotId !== undefined ? { parentLotId: lot.parentLotId } : {}),
      });
    } catch (err) {
      throw new DecodeFailure(
        'INVALID_LEDGER_STATE',
        `${path}.lots`,
        `بازسازی جزء دارایی ${lot.lotId} ناموفق بود: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  for (const ev of transferEvents) {
    const destMeta = lotsById.get(ev.destinationLotId);
    if (!destMeta) {
      throw new DecodeFailure(
        'INVALID_LEDGER_STATE',
        `${path}.transferEvents`,
        `جزء دارایی مقصد ${ev.destinationLotId} برای رویداد ${ev.eventId} در فهرست lots وجود ندارد.`
      );
    }
    const res = ledger.transferBetweenAccounts({
      eventId: ev.eventId,
      occurredAt: ev.occurredAt,
      sourceLotId: ev.sourceLotId,
      fromAccountId: ev.fromAccountId,
      toAccountId: ev.toAccountId,
      destinationLotId: ev.destinationLotId,
      amount: ev.amount,
      labelFa: destMeta.labelFa,
    });
    if (!res.ok) {
      throw new DecodeFailure(
        'INVALID_LEDGER_STATE',
        `${path}.transferEvents`,
        `بازپخش رویداد انتقال ${ev.eventId} ناموفق بود (${res.code}): ${res.messageFa}`
      );
    }
  }

  // Verify exact 1-to-1 consistency between reconstructed lots and serialized lots
  if (ledger.getAllLots().length !== lots.length) {
    throw new DecodeFailure(
      'INVALID_LEDGER_STATE',
      path,
      `تعداد اجزای دارایی بازسازی‌شده با فهرست ورودی هم‌خوان نیست.`
    );
  }
  for (const expectedLot of lots) {
    const actualLot = ledger.getLot(expectedLot.lotId);
    if (
      !actualLot ||
      actualLot.accountId !== expectedLot.accountId ||
      actualLot.labelFa !== expectedLot.labelFa ||
      actualLot.originStatus !== expectedLot.originStatus ||
      actualLot.initialAmount.unit !== expectedLot.initialAmount.unit ||
      !actualLot.initialAmount.amount.equals(expectedLot.initialAmount.amount) ||
      actualLot.remainingAmount.unit !== expectedLot.remainingAmount.unit ||
      !actualLot.remainingAmount.amount.equals(expectedLot.remainingAmount.amount) ||
      actualLot.parentLotId !== expectedLot.parentLotId ||
      actualLot.transferEventId !== expectedLot.transferEventId
    ) {
      throw new DecodeFailure(
        'INVALID_LEDGER_STATE',
        `${path}.lots`,
        `وضعیت نهایی جزء دارایی «${expectedLot.lotId}» با تاریخچه رویدادهای انتقال هم‌خوان نیست.`
      );
    }
  }

  return {
    data: { lots, transferEvents },
    ledger,
  };
}

function encodeDeductionLedgerData(
  data: SerializedDeductionLedgerData,
  path: string
): Record<string, unknown> {
  if (!isPlainRecord(data) || !Array.isArray(data.appliedDeductions)) {
    throw new TypeError(`Invalid SerializedDeductionLedgerData at ${path}.`);
  }
  return {
    appliedDeductions: data.appliedDeductions.map((item, idx) => ({
      deductionId: item.deductionId,
      targetLineId: item.targetLineId,
      amount: encodeMoneyAmount(item.amount, `${path}.appliedDeductions[${idx}].amount`),
      reasonFa: item.reasonFa,
    })),
  };
}

function decodeAndVerifyDeductionLedgerData(
  raw: unknown,
  path: string,
  limits: ResolvedDecodeLimits
): { readonly data: SerializedDeductionLedgerData; readonly ledger: DeductionLedger } {
  const obj = assertClosedObject(raw, ['appliedDeductions'], path, 'INVALID_LEDGER_STATE');
  const rawList = readRequiredArray(obj, 'appliedDeductions', path);
  const appliedDeductions: AppliedDeduction[] = [];
  const ledger = new DeductionLedger();

  for (let i = 0; i < rawList.length; i++) {
    const dPath = `${path}.appliedDeductions[${i}]`;
    const dObj = assertClosedObject(
      rawList[i],
      ['deductionId', 'targetLineId', 'amount', 'reasonFa'],
      dPath,
      'INVALID_LEDGER_STATE'
    );
    const deductionId = readRequiredString(dObj, 'deductionId', dPath);
    const targetLineId = readRequiredString(dObj, 'targetLineId', dPath);
    const amount = decodeMoneyAmount(dObj.amount, `${dPath}.amount`, limits);
    const reasonFa = readRequiredString(dObj, 'reasonFa', dPath);

    const res = ledger.applyDeduction({
      deductionId,
      targetLineId,
      currentBalance: amount,
      deductionAmount: amount,
      reasonFa,
    });
    if (!res.ok) {
      throw new DecodeFailure(
        res.code === 'DUPLICATE_DEDUCTION_ID'
          ? 'INCONSISTENT_IDS_OR_HISTORY'
          : 'INVALID_LEDGER_STATE',
        dPath,
        `بازسازی کسر «${deductionId}» ناموفق بود (${res.code}): ${res.messageFa}`
      );
    }
    appliedDeductions.push({ deductionId, targetLineId, amount, reasonFa });
  }

  return { data: { appliedDeductions }, ledger };
}

// ---------------------------------------------------------------------------
// CalculationSnapshot & History Encoding / Decoding
// ---------------------------------------------------------------------------

function encodeLineResult(line: CalculationLineResult, path: string): Record<string, unknown> {
  const out: Record<string, unknown> = {
    lineId: line.lineId,
    labelFa: line.labelFa,
    resolutionStatus: line.resolutionStatus,
    rulingKind: line.rulingKind,
    missingFacts: [...line.missingFacts],
    reasonCodes: [...line.reasonCodes],
    trace: line.trace.map((t) => ({ step: t.step, detailFa: t.detailFa })),
    nextActionFa: line.nextActionFa,
  };
  if (line.packId !== undefined) out.packId = line.packId;
  if (line.packVersion !== undefined) out.packVersion = line.packVersion;
  if (line.ruleId !== undefined) out.ruleId = line.ruleId;
  if (line.syntheticSourceRef !== undefined) out.syntheticSourceRef = line.syntheticSourceRef;
  if (line.rawInputPreserved !== undefined) out.rawInputPreserved = line.rawInputPreserved;
  if (line.baseAmount !== undefined) {
    out.baseAmount = encodeMoneyAmount(line.baseAmount, `${path}.baseAmount`);
  }
  if (line.calculatedAmount !== undefined) {
    out.calculatedAmount = encodeMoneyAmount(line.calculatedAmount, `${path}.calculatedAmount`);
  }
  if (line.externalReferralEstimate !== undefined) {
    out.externalReferralEstimate = encodeMoneyAmount(
      line.externalReferralEstimate,
      `${path}.externalReferralEstimate`
    );
  }
  if (line.externalReferral !== undefined) {
    if (
      line.externalReferral.settlementExecutedInApp !== false ||
      line.externalReferral.requiresExternalAuthorizedVakil !== true
    ) {
      throw new Error(`Invalid ExternalReferralNotice boundary flags at ${path}.`);
    }
    out.externalReferral = {
      settlementExecutedInApp: false,
      requiresExternalAuthorizedVakil: true,
      guidanceFa: line.externalReferral.guidanceFa,
    };
  }
  return out;
}

function decodeLineResult(
  raw: unknown,
  path: string,
  limits: ResolvedDecodeLimits
): CalculationLineResult {
  const obj = assertClosedObject(
    raw,
    [
      'lineId',
      'labelFa',
      'resolutionStatus',
      'rulingKind',
      'packId',
      'packVersion',
      'ruleId',
      'syntheticSourceRef',
      'rawInputPreserved',
      'baseAmount',
      'calculatedAmount',
      'externalReferralEstimate',
      'externalReferral',
      'missingFacts',
      'reasonCodes',
      'trace',
      'nextActionFa',
    ],
    path
  );
  const lineId = readRequiredString(obj, 'lineId', path);
  const labelFa = readRequiredString(obj, 'labelFa', path);
  const resolutionStatusRaw = readRequiredString(obj, 'resolutionStatus', path);
  if (!VALID_RESOLUTION_STATUSES.has(resolutionStatusRaw)) {
    throw new DecodeFailure(
      'INVALID_FIELD_TYPE',
      `${path}.resolutionStatus`,
      `وضعیت پردازش «${resolutionStatusRaw}» معتبر نیست.`
    );
  }
  const resolutionStatus = resolutionStatusRaw as ResolutionStatus;

  const rulingKindRaw = readRequiredString(obj, 'rulingKind', path);
  if (!VALID_RULING_KINDS.has(rulingKindRaw)) {
    throw new DecodeFailure(
      'INVALID_FIELD_TYPE',
      `${path}.rulingKind`,
      `نوع بیان «${rulingKindRaw}» معتبر نیست.`
    );
  }
  const rulingKind = rulingKindRaw as RulingKind;

  const packId = readOptionalString(obj, 'packId', path);
  const packVersion = readOptionalString(obj, 'packVersion', path);
  const ruleId = readOptionalString(obj, 'ruleId', path);
  const syntheticSourceRef = readOptionalString(obj, 'syntheticSourceRef', path);
  const rawInputPreserved = readOptionalString(obj, 'rawInputPreserved', path, true);
  const baseAmount = hasOwn(obj, 'baseAmount')
    ? decodeMoneyAmount(obj.baseAmount, `${path}.baseAmount`, limits)
    : undefined;
  const calculatedAmount = hasOwn(obj, 'calculatedAmount')
    ? decodeMoneyAmount(obj.calculatedAmount, `${path}.calculatedAmount`, limits)
    : undefined;
  const externalReferralEstimate = hasOwn(obj, 'externalReferralEstimate')
    ? decodeMoneyAmount(obj.externalReferralEstimate, `${path}.externalReferralEstimate`, limits)
    : undefined;

  let externalReferral: ExternalReferralNotice | undefined;
  if (hasOwn(obj, 'externalReferral')) {
    const refPath = `${path}.externalReferral`;
    const refObj = assertClosedObject(
      obj.externalReferral,
      ['settlementExecutedInApp', 'requiresExternalAuthorizedVakil', 'guidanceFa'],
      refPath
    );
    if (refObj.settlementExecutedInApp !== false) {
      throw new DecodeFailure(
        'FORGED_AUTHORITY_OR_STATUS_FLAG',
        `${refPath}.settlementExecutedInApp`,
        `پرچم settlementExecutedInApp باید دقیقاً false باشد؛ مصالحه در نرم‌افزار انجام نمی‌شود.`
      );
    }
    if (refObj.requiresExternalAuthorizedVakil !== true) {
      throw new DecodeFailure(
        'FORGED_AUTHORITY_OR_STATUS_FLAG',
        `${refPath}.requiresExternalAuthorizedVakil`,
        `پرچم requiresExternalAuthorizedVakil باید دقیقاً true باشد.`
      );
    }
    const guidanceFa = readRequiredString(refObj, 'guidanceFa', refPath);
    externalReferral = {
      settlementExecutedInApp: false,
      requiresExternalAuthorizedVakil: true,
      guidanceFa,
    };
  }

  // Enforce strict domain invariants between resolutionStatus and amounts
  if (resolutionStatus !== 'covered' && calculatedAmount !== undefined) {
    throw new DecodeFailure(
      'FORGED_AUTHORITY_OR_STATUS_FLAG',
      `${path}.calculatedAmount`,
      `ردیف با وضعیت «${resolutionStatus}» نمی‌تواند calculatedAmount قطعی داشته باشد.`
    );
  }
  if (resolutionStatus !== 'requires_human_authority' && externalReferralEstimate !== undefined) {
    throw new DecodeFailure(
      'FORGED_AUTHORITY_OR_STATUS_FLAG',
      `${path}.externalReferralEstimate`,
      `فیلد externalReferralEstimate فقط برای ردیف‌های requires_human_authority مجاز است.`
    );
  }
  if (
    rulingKind === 'synthetic_external_settlement_estimate' &&
    resolutionStatus === 'covered'
  ) {
    throw new DecodeFailure(
      'FORGED_AUTHORITY_OR_STATUS_FLAG',
      `${path}.resolutionStatus`,
      `ردیف برآورد مصالحه بیرونی هرگز نمی‌تواند وضعیت covered داشته باشد.`
    );
  }

  const missingFacts = readRequiredStringArray(obj, 'missingFacts', path);
  const reasonCodes = readRequiredStringArray(obj, 'reasonCodes', path);
  const rawTrace = readRequiredArray(obj, 'trace', path);
  const trace: TraceEntry[] = [];
  for (let i = 0; i < rawTrace.length; i++) {
    const tPath = `${path}.trace[${i}]`;
    const tObj = assertClosedObject(rawTrace[i], ['step', 'detailFa'], tPath);
    trace.push({
      step: readRequiredString(tObj, 'step', tPath),
      detailFa: readRequiredString(tObj, 'detailFa', tPath),
    });
  }
  const nextActionFa = readRequiredString(obj, 'nextActionFa', path);

  return {
    lineId,
    labelFa,
    resolutionStatus,
    rulingKind,
    ...(packId !== undefined ? { packId } : {}),
    ...(packVersion !== undefined ? { packVersion } : {}),
    ...(ruleId !== undefined ? { ruleId } : {}),
    ...(syntheticSourceRef !== undefined ? { syntheticSourceRef } : {}),
    ...(rawInputPreserved !== undefined ? { rawInputPreserved } : {}),
    ...(baseAmount !== undefined ? { baseAmount } : {}),
    ...(calculatedAmount !== undefined ? { calculatedAmount } : {}),
    ...(externalReferralEstimate !== undefined ? { externalReferralEstimate } : {}),
    ...(externalReferral !== undefined ? { externalReferral } : {}),
    missingFacts,
    reasonCodes,
    trace,
    nextActionFa,
  };
}

function encodeSnapshot(snapshot: CalculationSnapshot, path: string): Record<string, unknown> {
  if (!isPlainRecord(snapshot)) {
    throw new TypeError(`Invalid CalculationSnapshot at ${path}.`);
  }
  if (snapshot.isSyntheticP0Output !== true || snapshot.isRealFatwa !== false) {
    throw new Error(`Refusing to encode non-synthetic CalculationSnapshot at ${path}.`);
  }
  const out: Record<string, unknown> = {
    snapshotId: snapshot.snapshotId,
    caseId: snapshot.caseId,
    version: snapshot.version,
    createdAt: snapshot.createdAt,
    engineVersion: snapshot.engineVersion,
    isSyntheticP0Output: true,
    isRealFatwa: false,
    status: snapshot.status,
    inputFingerprint: snapshot.inputFingerprint,
    packVersionsUsed: { ...snapshot.packVersionsUsed },
    taqlidContext: encodeTaqlidContext(snapshot.taqlidContext, `${path}.taqlidContext`),
    caseCompleteness: snapshot.caseCompleteness,
    lines: snapshot.lines.map((l, idx) => encodeLineResult(l, `${path}.lines[${idx}]`)),
    knownSubtotalsByCurrency: snapshot.knownSubtotalsByCurrency.map((s, idx) => {
      if (s.isCompleteDefinitiveTotal !== false) {
        throw new Error(`Refusing to encode definitive total flag in P0 at ${path}.`);
      }
      return {
        unit: s.unit,
        exactAmount: encodeExactRational(
          s.exactAmount,
          `${path}.knownSubtotalsByCurrency[${idx}].exactAmount`
        ),
        lineIds: [...s.lineIds],
        isCompleteDefinitiveTotal: false,
        labelFa: s.labelFa,
      };
    }),
    openLineCount: snapshot.openLineCount,
    externalAuthorityLineCount: snapshot.externalAuthorityLineCount,
    outOfCoverageLineCount: snapshot.outOfCoverageLineCount,
    openAssumptionsFa: [...snapshot.openAssumptionsFa],
  };
  if (snapshot.supersedesSnapshotId !== undefined) {
    out.supersedesSnapshotId = snapshot.supersedesSnapshotId;
  }
  if (snapshot.supersededBySnapshotId !== undefined) {
    out.supersededBySnapshotId = snapshot.supersededBySnapshotId;
  }
  if (snapshot.invalidationReasonFa !== undefined) {
    out.invalidationReasonFa = snapshot.invalidationReasonFa;
  }
  return out;
}

function decodeSnapshot(
  raw: unknown,
  path: string,
  limits: ResolvedDecodeLimits
): CalculationSnapshot {
  const obj = assertClosedObject(
    raw,
    [
      'snapshotId',
      'caseId',
      'version',
      'createdAt',
      'engineVersion',
      'isSyntheticP0Output',
      'isRealFatwa',
      'status',
      'supersedesSnapshotId',
      'supersededBySnapshotId',
      'invalidationReasonFa',
      'inputFingerprint',
      'packVersionsUsed',
      'taqlidContext',
      'caseCompleteness',
      'lines',
      'knownSubtotalsByCurrency',
      'openLineCount',
      'externalAuthorityLineCount',
      'outOfCoverageLineCount',
      'openAssumptionsFa',
    ],
    path
  );

  const snapshotId = readRequiredString(obj, 'snapshotId', path);
  const caseId = readRequiredString(obj, 'caseId', path);
  const version = readSafeInteger(obj, 'version', path, 1);
  const createdAt = readRequiredString(obj, 'createdAt', path);
  const engineVersion = readRequiredString(obj, 'engineVersion', path);

  if (obj.isSyntheticP0Output !== true) {
    throw new DecodeFailure(
      'FORGED_AUTHORITY_OR_STATUS_FLAG',
      `${path}.isSyntheticP0Output`,
      `پرچم isSyntheticP0Output در snapshot باید دقیقاً true باشد.`
    );
  }
  if (obj.isRealFatwa !== false) {
    throw new DecodeFailure(
      'FORGED_AUTHORITY_OR_STATUS_FLAG',
      `${path}.isRealFatwa`,
      `پرچم isRealFatwa در snapshot باید دقیقاً false باشد؛ تبدیل خروجی مصنوعی به فتوای واقعی ممنوع است.`
    );
  }

  const statusRaw = readRequiredString(obj, 'status', path);
  if (statusRaw !== 'active' && statusRaw !== 'superseded') {
    throw new DecodeFailure(
      'INVALID_FIELD_TYPE',
      `${path}.status`,
      `وضعیت snapshot «${statusRaw}» باید active یا superseded باشد.`
    );
  }
  const status = statusRaw as 'active' | 'superseded';

  const supersedesSnapshotId = readOptionalString(obj, 'supersedesSnapshotId', path);
  const supersededBySnapshotId = readOptionalString(obj, 'supersededBySnapshotId', path);
  const invalidationReasonFa = readOptionalString(obj, 'invalidationReasonFa', path);

  if (status === 'active' && supersededBySnapshotId !== undefined) {
    throw new DecodeFailure(
      'INCONSISTENT_IDS_OR_HISTORY',
      `${path}.supersededBySnapshotId`,
      `نسخه فعال (${snapshotId}) نمی‌تواند supersededBySnapshotId داشته باشد.`
    );
  }

  const inputFingerprint = readRequiredString(obj, 'inputFingerprint', path);
  if (!FINGERPRINT_REGEX.test(inputFingerprint)) {
    throw new DecodeFailure(
      'INVALID_FIELD_TYPE',
      `${path}.inputFingerprint`,
      `قالب اثرانگشت «${inputFingerprint}» معتبر نیست.`
    );
  }

  const packVersionsUsed = readStringMap(obj.packVersionsUsed, `${path}.packVersionsUsed`);
  const taqlidContext = decodeTaqlidContext(obj.taqlidContext, `${path}.taqlidContext`, false);

  const completenessRaw = readRequiredString(obj, 'caseCompleteness', path);
  if (!VALID_CASE_COMPLETENESS.has(completenessRaw)) {
    throw new DecodeFailure(
      'INVALID_FIELD_TYPE',
      `${path}.caseCompleteness`,
      `وضعیت تکمیل پرونده «${completenessRaw}» معتبر نیست.`
    );
  }
  const caseCompleteness = completenessRaw as CaseCompletenessStatus;

  const rawLines = readRequiredArray(obj, 'lines', path);
  const lines: CalculationLineResult[] = [];
  for (let i = 0; i < rawLines.length; i++) {
    lines.push(decodeLineResult(rawLines[i], `${path}.lines[${i}]`, limits));
  }

  const rawSubtotals = readRequiredArray(obj, 'knownSubtotalsByCurrency', path);
  const knownSubtotalsByCurrency: CurrencySubtotal[] = [];
  const seenSubtotalUnits = new Set<CurrencyUnit>();
  const coveredLineById = new Map<string, CalculationLineResult>();
  for (const line of lines) {
    if (line.resolutionStatus === 'covered' && line.calculatedAmount !== undefined) {
      coveredLineById.set(line.lineId, line);
    }
  }

  for (let i = 0; i < rawSubtotals.length; i++) {
    const sPath = `${path}.knownSubtotalsByCurrency[${i}]`;
    const sObj = assertClosedObject(
      rawSubtotals[i],
      ['unit', 'exactAmount', 'lineIds', 'isCompleteDefinitiveTotal', 'labelFa'],
      sPath
    );
    const unit = readCurrencyUnit(sObj, 'unit', sPath);
    if (seenSubtotalUnits.has(unit)) {
      throw new DecodeFailure(
        'INCONSISTENT_IDS_OR_HISTORY',
        `${sPath}.unit`,
        `جمع جزئی ارز «${unit}» در snapshot تکراری است.`
      );
    }
    seenSubtotalUnits.add(unit);
    const exactAmount = decodeExactRational(sObj.exactAmount, `${sPath}.exactAmount`, limits);
    const lineIds = readRequiredStringArray(sObj, 'lineIds', sPath);
    for (const refLineId of lineIds) {
      const target = coveredLineById.get(refLineId);
      if (!target || target.calculatedAmount?.unit !== unit) {
        throw new DecodeFailure(
          'INCONSISTENT_IDS_OR_HISTORY',
          `${sPath}.lineIds`,
          `شناسه ردیف «${refLineId}» در جمع جزئی ${unit} با ردیف‌های covered هم‌ارز هم‌خوان نیست.`
        );
      }
    }
    if (sObj.isCompleteDefinitiveTotal !== false) {
      throw new DecodeFailure(
        'FORGED_AUTHORITY_OR_STATUS_FLAG',
        `${sPath}.isCompleteDefinitiveTotal`,
        `در هسته مصنوعی P0 مقدار isCompleteDefinitiveTotal باید دقیقاً false باشد.`
      );
    }
    const labelFa = readRequiredString(sObj, 'labelFa', sPath);
    knownSubtotalsByCurrency.push({
      unit,
      exactAmount,
      lineIds,
      isCompleteDefinitiveTotal: false,
      labelFa,
    });
  }

  const openLineCount = readSafeInteger(obj, 'openLineCount', path, 0);
  const externalAuthorityLineCount = readSafeInteger(obj, 'externalAuthorityLineCount', path, 0);
  const outOfCoverageLineCount = readSafeInteger(obj, 'outOfCoverageLineCount', path, 0);

  const actualOpen = lines.filter((l) => l.resolutionStatus !== 'covered').length;
  const actualExternal = lines.filter(
    (l) => l.resolutionStatus === 'requires_human_authority'
  ).length;
  const actualOutOfCov = lines.filter((l) => l.resolutionStatus === 'out_of_pack_coverage').length;

  if (
    openLineCount !== actualOpen ||
    externalAuthorityLineCount !== actualExternal ||
    outOfCoverageLineCount !== actualOutOfCov
  ) {
    throw new DecodeFailure(
      'INCONSISTENT_IDS_OR_HISTORY',
      path,
      `شمارنده‌های ردیف‌های باز/خارج از پوشش/نیازمند وکیل در snapshot (${snapshotId}) با فهرست ردیف‌ها هم‌خوان نیست.`
    );
  }

  const openAssumptionsFa = readRequiredStringArray(obj, 'openAssumptionsFa', path);

  return {
    snapshotId,
    caseId,
    version,
    createdAt,
    engineVersion,
    isSyntheticP0Output: true,
    isRealFatwa: false,
    status,
    ...(supersedesSnapshotId !== undefined ? { supersedesSnapshotId } : {}),
    ...(supersededBySnapshotId !== undefined ? { supersededBySnapshotId } : {}),
    ...(invalidationReasonFa !== undefined ? { invalidationReasonFa } : {}),
    inputFingerprint,
    packVersionsUsed,
    taqlidContext,
    caseCompleteness,
    lines,
    knownSubtotalsByCurrency,
    openLineCount,
    externalAuthorityLineCount,
    outOfCoverageLineCount,
    openAssumptionsFa,
  };
}

function decodeSnapshotHistory(
  rawList: unknown,
  path: string,
  limits: ResolvedDecodeLimits,
  options: { readonly allowEmpty: boolean; readonly expectedCaseId?: string }
): CalculationSnapshot[] {
  if (!Array.isArray(rawList)) {
    throw new DecodeFailure('INVALID_FIELD_TYPE', path, `سابقه snapshot در ${path} باید آرایه باشد.`);
  }
  if (!options.allowEmpty && rawList.length === 0) {
    throw new DecodeFailure(
      'MISSING_REQUIRED_FIELD',
      path,
      `گزارش نتیجه محاسبه باید حداقل یک snapshot داشته باشد.`
    );
  }

  const snapshots: CalculationSnapshot[] = [];
  const byId = new Map<string, CalculationSnapshot>();
  let expectedCaseId = options.expectedCaseId;
  let lastVersion = 0;
  let activeCount = 0;

  for (let i = 0; i < rawList.length; i++) {
    const sPath = `${path}[${i}]`;
    const snap = decodeSnapshot(rawList[i], sPath, limits);

    if (expectedCaseId === undefined) {
      expectedCaseId = snap.caseId;
    } else if (snap.caseId !== expectedCaseId) {
      throw new DecodeFailure(
        'INCONSISTENT_IDS_OR_HISTORY',
        `${sPath}.caseId`,
        `شناسه پرونده «${snap.caseId}» در snapshot با شناسه پرونده مورد انتظار «${expectedCaseId}» متناقض است.`
      );
    }

    if (byId.has(snap.snapshotId)) {
      throw new DecodeFailure(
        'INCONSISTENT_IDS_OR_HISTORY',
        `${sPath}.snapshotId`,
        `شناسه snapshot «${snap.snapshotId}» تکراری است.`
      );
    }
    if (snap.version <= lastVersion) {
      throw new DecodeFailure(
        'INCONSISTENT_IDS_OR_HISTORY',
        `${sPath}.version`,
        `شماره نسخه (${snap.version}) در سابقه snapshot باید اکیداً صعودی و یکتا باشد.`
      );
    }
    lastVersion = snap.version;

    if (snap.status === 'active') {
      activeCount += 1;
      if (activeCount > 1) {
        throw new DecodeFailure(
          'INCONSISTENT_IDS_OR_HISTORY',
          `${sPath}.status`,
          `بیش از یک snapshot با وضعیت active در سابقه یک پرونده مجاز نیست.`
        );
      }
    }

    byId.set(snap.snapshotId, snap);
    snapshots.push(snap);
  }

  // Validate supersedes / supersededBy chain integrity
  for (let i = 0; i < snapshots.length; i++) {
    const snap = snapshots[i]!;
    const sPath = `${path}[${i}]`;
    if (snap.supersedesSnapshotId !== undefined) {
      if (snap.supersedesSnapshotId === snap.snapshotId) {
        throw new DecodeFailure(
          'INCONSISTENT_IDS_OR_HISTORY',
          `${sPath}.supersedesSnapshotId`,
          `snapshot نمی‌تواند جانشین خودش باشد.`
        );
      }
      const prev = byId.get(snap.supersedesSnapshotId);
      if (prev && prev.version >= snap.version) {
        throw new DecodeFailure(
          'INCONSISTENT_IDS_OR_HISTORY',
          `${sPath}.supersedesSnapshotId`,
          `زنجیره جانشینی در ${snap.snapshotId} با ترتیب نسخه‌ها متناقض است.`
        );
      }
      if (prev && prev.status === 'active') {
        throw new DecodeFailure(
          'INCONSISTENT_IDS_OR_HISTORY',
          `${sPath}.supersedesSnapshotId`,
          `نسخه پیشین ${prev.snapshotId} که توسط ${snap.snapshotId} جایگزین شده نمی‌تواند هم‌زمان active باشد.`
        );
      }
    }
    if (snap.supersededBySnapshotId !== undefined) {
      if (snap.supersededBySnapshotId === snap.snapshotId) {
        throw new DecodeFailure(
          'INCONSISTENT_IDS_OR_HISTORY',
          `${sPath}.supersededBySnapshotId`,
          `snapshot نمی‌تواند توسط خودش منقضی شود.`
        );
      }
      const next = byId.get(snap.supersededBySnapshotId);
      if (next && next.version <= snap.version) {
        throw new DecodeFailure(
          'INCONSISTENT_IDS_OR_HISTORY',
          `${sPath}.supersededBySnapshotId`,
          `نسخه جایگزین ${next.snapshotId} باید نسخه بزرگ‌تری از ${snap.snapshotId} داشته باشد.`
        );
      }
      if (
        next &&
        next.supersedesSnapshotId !== undefined &&
        next.supersedesSnapshotId !== snap.snapshotId
      ) {
        throw new DecodeFailure(
          'INCONSISTENT_IDS_OR_HISTORY',
          `${sPath}.supersededBySnapshotId`,
          `پیوند supersededBySnapshotId و supersedesSnapshotId میان ${snap.snapshotId} و ${next.snapshotId} متناقض است.`
        );
      }
    }
  }

  return snapshots;
}

// ---------------------------------------------------------------------------
// Public Encoders (Never Mutate or Freeze Caller Inputs)
// ---------------------------------------------------------------------------

function stringifyEnvelope(
  documentKind: InterchangeDocumentKind,
  payload: Record<string, unknown>,
  options?: EncodeInterchangeOptions
): string {
  if (options?.exportedAt !== undefined) {
    if (typeof options.exportedAt !== 'string' || options.exportedAt.trim().length === 0) {
      throw new TypeError('options.exportedAt must be a non-empty string when provided.');
    }
  }

  const envelope: Record<string, unknown> = {
    formatId: P0_INTERCHANGE_FORMAT_ID,
    schemaVersion: P0_INTERCHANGE_SCHEMA_VERSION,
    documentKind,
    ...(options?.exportedAt !== undefined ? { exportedAt: options.exportedAt } : {}),
    boundaries: {
      isSyntheticP0Data: true,
      isRealFatwa: false,
      isScientificApproval: false,
      isOfficialReceiptOrSettlement: false,
      isAuthoritativeCalculation: false,
      isEncryptedOrSigned: false,
    },
    payload,
  };

  return options?.pretty ? JSON.stringify(envelope, null, 2) : JSON.stringify(envelope);
}

export function encodeCaseInputJson(
  payload: SyntheticCaseInputPayload,
  options?: EncodeInterchangeOptions
): string {
  if (!isPlainRecord(payload)) {
    throw new TypeError('encodeCaseInputJson requires a SyntheticCaseInputPayload object.');
  }
  const encodedPayload: Record<string, unknown> = {
    caseInput: encodeCaseInput(payload.caseInput, 'payload.caseInput'),
  };
  if (payload.expectedPackVersions !== undefined) {
    encodedPayload.expectedPackVersions = readStringMap(
      payload.expectedPackVersions,
      'payload.expectedPackVersions'
    );
  }
  if (payload.syntheticPacks !== undefined) {
    if (!Array.isArray(payload.syntheticPacks)) {
      throw new TypeError('payload.syntheticPacks must be an array.');
    }
    encodedPayload.syntheticPacks = payload.syntheticPacks.map((p, idx) =>
      encodeSyntheticPack(p, `payload.syntheticPacks[${idx}]`)
    );
  }
  if (payload.assetLedger !== undefined) {
    encodedPayload.assetLedger = encodeAssetLedgerData(
      payload.assetLedger,
      'payload.assetLedger'
    );
  }
  if (payload.deductionLedger !== undefined) {
    encodedPayload.deductionLedger = encodeDeductionLedgerData(
      payload.deductionLedger,
      'payload.deductionLedger'
    );
  }
  return stringifyEnvelope('synthetic_case_input', encodedPayload, options);
}

export function encodeCalculationReportJson(
  input: EncodeCalculationReportInput,
  options?: EncodeInterchangeOptions
): string {
  if (!isPlainRecord(input) || !Array.isArray(input.snapshots) || input.snapshots.length === 0) {
    throw new TypeError(
      'encodeCalculationReportJson requires a non-empty snapshots array.'
    );
  }
  const encodedPayload: Record<string, unknown> = {
    reportTrustStatus: UNVERIFIED_IMPORTED_REPORT_STATUS,
    fingerprintNote: NON_CRYPTOGRAPHIC_FINGERPRINT_NOTE,
    snapshots: input.snapshots.map((s, idx) =>
      encodeSnapshot(s, `payload.snapshots[${idx}]`)
    ),
  };
  if (input.sourceCaseInput !== undefined) {
    encodedPayload.sourceCaseInput = encodeCaseInput(
      input.sourceCaseInput,
      'payload.sourceCaseInput'
    );
  }
  return stringifyEnvelope('synthetic_calculation_report', encodedPayload, options);
}

export function encodeWorkspaceBundleJson(
  input: EncodeWorkspaceBundleInput,
  options?: EncodeInterchangeOptions
): string {
  if (!isPlainRecord(input)) {
    throw new TypeError('encodeWorkspaceBundleJson requires an input object.');
  }
  const encodedPayload: Record<string, unknown> = {
    reportTrustStatus: UNVERIFIED_IMPORTED_REPORT_STATUS,
    fingerprintNote: NON_CRYPTOGRAPHIC_FINGERPRINT_NOTE,
    caseInput: encodeCaseInput(input.caseInput, 'payload.caseInput'),
  };
  if (input.syntheticPacks !== undefined) {
    if (!Array.isArray(input.syntheticPacks)) {
      throw new TypeError('input.syntheticPacks must be an array.');
    }
    encodedPayload.syntheticPacks = input.syntheticPacks.map((p, idx) =>
      encodeSyntheticPack(p, `payload.syntheticPacks[${idx}]`)
    );
  }
  if (input.assetLedger !== undefined) {
    encodedPayload.assetLedger = encodeAssetLedgerData(input.assetLedger, 'payload.assetLedger');
  }
  if (input.deductionLedger !== undefined) {
    encodedPayload.deductionLedger = encodeDeductionLedgerData(
      input.deductionLedger,
      'payload.deductionLedger'
    );
  }
  if (input.snapshots !== undefined) {
    if (!Array.isArray(input.snapshots)) {
      throw new TypeError('input.snapshots must be an array.');
    }
    encodedPayload.snapshots = input.snapshots.map((s, idx) =>
      encodeSnapshot(s, `payload.snapshots[${idx}]`)
    );
  }
  return stringifyEnvelope('synthetic_workspace_bundle', encodedPayload, options);
}

// ---------------------------------------------------------------------------
// Public Decoder (Untrusted JSON -> Strictly Validated Immutable Envelope)
// ---------------------------------------------------------------------------

function decodeBoundaryFlags(raw: unknown, path: string): InterchangeBoundaryFlags {
  const obj = assertClosedObject(
    raw,
    [
      'isSyntheticP0Data',
      'isRealFatwa',
      'isScientificApproval',
      'isOfficialReceiptOrSettlement',
      'isAuthoritativeCalculation',
      'isEncryptedOrSigned',
    ],
    path,
    'FORGED_AUTHORITY_OR_STATUS_FLAG'
  );

  if (obj.isSyntheticP0Data !== true) {
    throw new DecodeFailure(
      'FORGED_AUTHORITY_OR_STATUS_FLAG',
      `${path}.isSyntheticP0Data`,
      `پرچم isSyntheticP0Data باید دقیقاً true باشد.`
    );
  }
  if (obj.isRealFatwa !== false) {
    throw new DecodeFailure(
      'FORGED_AUTHORITY_OR_STATUS_FLAG',
      `${path}.isRealFatwa`,
      `پرچم isRealFatwa باید دقیقاً false باشد؛ داده واردشده نمی‌تواند فتوای واقعی اعلام شود.`
    );
  }
  if (obj.isScientificApproval !== false) {
    throw new DecodeFailure(
      'FORGED_AUTHORITY_OR_STATUS_FLAG',
      `${path}.isScientificApproval`,
      `پرچم isScientificApproval باید دقیقاً false باشد؛ داده واردشده تأیید علمی نیست.`
    );
  }
  if (obj.isOfficialReceiptOrSettlement !== false) {
    throw new DecodeFailure(
      'FORGED_AUTHORITY_OR_STATUS_FLAG',
      `${path}.isOfficialReceiptOrSettlement`,
      `پرچم isOfficialReceiptOrSettlement باید دقیقاً false باشد؛ داده واردشده قبض رسمی یا مصالحه انجام‌شده نیست.`
    );
  }
  if (obj.isAuthoritativeCalculation !== false) {
    throw new DecodeFailure(
      'FORGED_AUTHORITY_OR_STATUS_FLAG',
      `${path}.isAuthoritativeCalculation`,
      `پرچم isAuthoritativeCalculation باید دقیقاً false باشد؛ داده واردشده مدرک مستقل صحت محاسبه نیست.`
    );
  }
  if (obj.isEncryptedOrSigned !== false) {
    throw new DecodeFailure(
      'FORGED_AUTHORITY_OR_STATUS_FLAG',
      `${path}.isEncryptedOrSigned`,
      `پرچم isEncryptedOrSigned باید دقیقاً false باشد؛ این قالب پشتیبان رمزنگاری‌شده یا امضای امنیتی نیست.`
    );
  }

  return P0_INTERCHANGE_BOUNDARIES;
}

export function decodeInterchangeJson(
  jsonText: string,
  options?: DecodeInterchangeOptions
): DecodeInterchangeResult {
  try {
    const limits = resolveLimits(options);
    if (typeof jsonText !== 'string') {
      throw new DecodeFailure(
        'INVALID_JSON_SYNTAX',
        '$',
        'ورودی بازیابی باید رشته متنی JSON باشد.'
      );
    }
    const byteLength = measureUtf8Bytes(jsonText);
    if (byteLength > limits.maxBytes) {
      throw new DecodeFailure(
        'PAYLOAD_TOO_LARGE',
        '$',
        `اندازه ورودی JSON (${byteLength} بایت) از سقف مجاز (${limits.maxBytes} بایت) بیشتر است.`
      );
    }

    checkLexicalJsonDepth(jsonText, limits.maxDepth);

    let parsed: unknown;
    try {
      // Strictly NO tag-based reviver: class instances are only constructed by schema.
      parsed = JSON.parse(jsonText);
    } catch {
      throw new DecodeFailure(
        'INVALID_JSON_SYNTAX',
        '$',
        'ساختار متنی JSON نامعتبر یا خراب است و تجزیه نشد.'
      );
    }

    inspectRawJsonTree(parsed, '$', 1, limits);

    const envelope = assertClosedObject(
      parsed,
      ['formatId', 'schemaVersion', 'documentKind', 'exportedAt', 'boundaries', 'payload'],
      '$',
      'INVALID_ENVELOPE'
    );

    const formatId = readRequiredString(envelope, 'formatId', '$');
    if (formatId !== P0_INTERCHANGE_FORMAT_ID) {
      throw new DecodeFailure(
        'UNSUPPORTED_FORMAT_ID',
        '$.formatId',
        `شناسه قالب «${formatId}» در هسته P0 پشتیبانی نمی‌شود.`
      );
    }

    const schemaVersion = readRequiredString(envelope, 'schemaVersion', '$');
    if (schemaVersion !== P0_INTERCHANGE_SCHEMA_VERSION) {
      throw new DecodeFailure(
        'UNSUPPORTED_SCHEMA_VERSION',
        '$.schemaVersion',
        `نسخه قالب «${schemaVersion}» پشتیبانی نمی‌شود (نسخه مجاز: ${P0_INTERCHANGE_SCHEMA_VERSION}).`
      );
    }

    const documentKind = readRequiredString(envelope, 'documentKind', '$');
    const exportedAt = readOptionalString(envelope, 'exportedAt', '$');
    const boundaries = decodeBoundaryFlags(envelope.boundaries, '$.boundaries');

    if (documentKind === 'synthetic_case_input') {
      const pObj = assertClosedObject(
        envelope.payload,
        ['caseInput', 'expectedPackVersions', 'syntheticPacks', 'assetLedger', 'deductionLedger'],
        '$.payload'
      );
      const caseInput = decodeCaseInput(pObj.caseInput, '$.payload.caseInput', limits);
      const expectedPackVersions = hasOwn(pObj, 'expectedPackVersions')
        ? readStringMap(pObj.expectedPackVersions, '$.payload.expectedPackVersions')
        : undefined;
      const syntheticPacks = hasOwn(pObj, 'syntheticPacks')
        ? decodeSyntheticPacks(pObj.syntheticPacks, '$.payload.syntheticPacks')
        : undefined;

      if (expectedPackVersions && syntheticPacks) {
        for (const pack of syntheticPacks) {
          const expectedVer = expectedPackVersions[pack.packId];
          if (expectedVer !== undefined && expectedVer !== pack.packVersion) {
            throw new DecodeFailure(
              'INCONSISTENT_IDS_OR_HISTORY',
              '$.payload.expectedPackVersions',
              `نسخه مورد انتظار بسته ${pack.packId} (${expectedVer}) با نسخه بسته همراه (${pack.packVersion}) متناقض است.`
            );
          }
        }
      }

      const assetLedger = hasOwn(pObj, 'assetLedger')
        ? decodeAndVerifyAssetLedgerData(pObj.assetLedger, '$.payload.assetLedger', limits).data
        : undefined;
      const deductionLedger = hasOwn(pObj, 'deductionLedger')
        ? decodeAndVerifyDeductionLedgerData(
            pObj.deductionLedger,
            '$.payload.deductionLedger',
            limits
          ).data
        : undefined;

      const decoded: DecodedCaseInputEnvelope = {
        formatId: P0_INTERCHANGE_FORMAT_ID,
        schemaVersion: P0_INTERCHANGE_SCHEMA_VERSION,
        documentKind: 'synthetic_case_input',
        ...(exportedAt !== undefined ? { exportedAt } : {}),
        boundaries,
        payload: {
          caseInput,
          ...(expectedPackVersions !== undefined ? { expectedPackVersions } : {}),
          ...(syntheticPacks !== undefined ? { syntheticPacks } : {}),
          ...(assetLedger !== undefined ? { assetLedger } : {}),
          ...(deductionLedger !== undefined ? { deductionLedger } : {}),
        },
      };
      return { ok: true, envelope: immutableCopy(decoded) };
    }

    if (documentKind === 'synthetic_calculation_report') {
      const pObj = assertClosedObject(
        envelope.payload,
        ['reportTrustStatus', 'fingerprintNote', 'snapshots', 'sourceCaseInput'],
        '$.payload'
      );
      if (pObj.reportTrustStatus !== UNVERIFIED_IMPORTED_REPORT_STATUS) {
        throw new DecodeFailure(
          'FORGED_AUTHORITY_OR_STATUS_FLAG',
          '$.payload.reportTrustStatus',
          `وضعیت اعتماد گزارش واردشده باید دقیقاً ${UNVERIFIED_IMPORTED_REPORT_STATUS} باشد.`
        );
      }
      if (pObj.fingerprintNote !== NON_CRYPTOGRAPHIC_FINGERPRINT_NOTE) {
        throw new DecodeFailure(
          'FORGED_AUTHORITY_OR_STATUS_FLAG',
          '$.payload.fingerprintNote',
          `یادداشت اثرانگشت باید صریحاً غیررمزنگاری‌بودن آن را اعلام کند.`
        );
      }
      const sourceCaseInput = hasOwn(pObj, 'sourceCaseInput')
        ? decodeCaseInput(pObj.sourceCaseInput, '$.payload.sourceCaseInput', limits)
        : undefined;
      const snapshots = decodeSnapshotHistory(pObj.snapshots, '$.payload.snapshots', limits, {
        allowEmpty: false,
        expectedCaseId: sourceCaseInput?.caseId,
      });

      const decoded: DecodedCalculationReportEnvelope = {
        formatId: P0_INTERCHANGE_FORMAT_ID,
        schemaVersion: P0_INTERCHANGE_SCHEMA_VERSION,
        documentKind: 'synthetic_calculation_report',
        ...(exportedAt !== undefined ? { exportedAt } : {}),
        boundaries,
        payload: {
          reportTrustStatus: UNVERIFIED_IMPORTED_REPORT_STATUS,
          fingerprintNote: NON_CRYPTOGRAPHIC_FINGERPRINT_NOTE,
          snapshots,
          ...(sourceCaseInput !== undefined ? { sourceCaseInput } : {}),
        },
      };
      return { ok: true, envelope: immutableCopy(decoded) };
    }

    if (documentKind === 'synthetic_workspace_bundle') {
      const pObj = assertClosedObject(
        envelope.payload,
        [
          'reportTrustStatus',
          'fingerprintNote',
          'caseInput',
          'syntheticPacks',
          'assetLedger',
          'deductionLedger',
          'snapshots',
        ],
        '$.payload'
      );
      if (pObj.reportTrustStatus !== UNVERIFIED_IMPORTED_REPORT_STATUS) {
        throw new DecodeFailure(
          'FORGED_AUTHORITY_OR_STATUS_FLAG',
          '$.payload.reportTrustStatus',
          `وضعیت اعتماد گزارش‌های بسته واردشده باید دقیقاً ${UNVERIFIED_IMPORTED_REPORT_STATUS} باشد.`
        );
      }
      if (pObj.fingerprintNote !== NON_CRYPTOGRAPHIC_FINGERPRINT_NOTE) {
        throw new DecodeFailure(
          'FORGED_AUTHORITY_OR_STATUS_FLAG',
          '$.payload.fingerprintNote',
          `یادداشت اثرانگشت باید صریحاً غیررمزنگاری‌بودن آن را اعلام کند.`
        );
      }
      const caseInput = decodeCaseInput(pObj.caseInput, '$.payload.caseInput', limits);
      const syntheticPacks = hasOwn(pObj, 'syntheticPacks')
        ? decodeSyntheticPacks(pObj.syntheticPacks, '$.payload.syntheticPacks')
        : undefined;
      const assetLedger = hasOwn(pObj, 'assetLedger')
        ? decodeAndVerifyAssetLedgerData(pObj.assetLedger, '$.payload.assetLedger', limits).data
        : undefined;
      const deductionLedger = hasOwn(pObj, 'deductionLedger')
        ? decodeAndVerifyDeductionLedgerData(
            pObj.deductionLedger,
            '$.payload.deductionLedger',
            limits
          ).data
        : undefined;
      const snapshots = hasOwn(pObj, 'snapshots')
        ? decodeSnapshotHistory(pObj.snapshots, '$.payload.snapshots', limits, {
            allowEmpty: true,
            expectedCaseId: caseInput.caseId,
          })
        : undefined;

      const decoded: DecodedWorkspaceBundleEnvelope = {
        formatId: P0_INTERCHANGE_FORMAT_ID,
        schemaVersion: P0_INTERCHANGE_SCHEMA_VERSION,
        documentKind: 'synthetic_workspace_bundle',
        ...(exportedAt !== undefined ? { exportedAt } : {}),
        boundaries,
        payload: {
          reportTrustStatus: UNVERIFIED_IMPORTED_REPORT_STATUS,
          fingerprintNote: NON_CRYPTOGRAPHIC_FINGERPRINT_NOTE,
          caseInput,
          ...(syntheticPacks !== undefined ? { syntheticPacks } : {}),
          ...(assetLedger !== undefined ? { assetLedger } : {}),
          ...(deductionLedger !== undefined ? { deductionLedger } : {}),
          ...(snapshots !== undefined ? { snapshots } : {}),
        },
      };
      return { ok: true, envelope: immutableCopy(decoded) };
    }

    throw new DecodeFailure(
      'UNSUPPORTED_DOCUMENT_KIND',
      '$.documentKind',
      `نوع سند «${documentKind}» پشتیبانی نمی‌شود.`
    );
  } catch (err) {
    if (err instanceof DecodeFailure) {
      return { ok: false, error: err.detail };
    }
    return {
      ok: false,
      error: Object.freeze({
        code: 'INVALID_ENVELOPE',
        path: '$',
        messageFa: `خطای غیرمنتظره در بازیابی JSON: ${err instanceof Error ? err.message : String(err)}`,
      }),
    };
  }
}

// ---------------------------------------------------------------------------
// Imported Snapshot Re-computation & Independent Verification
// ---------------------------------------------------------------------------

/**
 * Re-evaluates a caseInput against a SyntheticPackRegistry and compares the
 * freshly computed result against an imported CalculationSnapshot.
 *
 * An imported snapshot is NEVER treated as an independent proof of correctness,
 * cryptographic authenticity, or scientific approval.
 */
export function verifyImportedSnapshot(
  importedSnapshot: CalculationSnapshot,
  caseInput: SyntheticEvaluationRequest,
  registry: SyntheticPackRegistry
): SnapshotVerificationResult {
  if (!isPlainRecord(importedSnapshot) || !isPlainRecord(caseInput)) {
    throw new TypeError('verifyImportedSnapshot requires valid snapshot and caseInput objects.');
  }
  if (!(registry instanceof SyntheticPackRegistry)) {
    throw new TypeError('verifyImportedSnapshot requires a SyntheticPackRegistry instance.');
  }

  const recomputed = evaluateSyntheticCase(caseInput, registry, {
    snapshotId: importedSnapshot.snapshotId,
    version: importedSnapshot.version,
    supersedesSnapshotId: importedSnapshot.supersedesSnapshotId,
  });

  const mismatches: string[] = [];
  const contextMatched =
    computeDeterministicFingerprint(importedSnapshot.taqlidContext) === computeDeterministicFingerprint(recomputed.taqlidContext) &&
    computeDeterministicFingerprint(importedSnapshot.openAssumptionsFa) === computeDeterministicFingerprint(recomputed.openAssumptionsFa);
  if (!contextMatched) {
    mismatches.push('مشخصات مرجع، دوره یا فرض‌های باز گزارش با بازمحاسبه مطابق نیست.');
  }
  if (importedSnapshot.caseId !== caseInput.caseId) {
    mismatches.push(
      `شناسه پرونده snapshot (${importedSnapshot.caseId}) با ورودی (${caseInput.caseId}) متفاوت است.`
    );
  }

  const engineVersionMatched = importedSnapshot.engineVersion === recomputed.engineVersion;
  if (!engineVersionMatched) {
    mismatches.push(
      `نسخه موتور snapshot (${importedSnapshot.engineVersion}) با نسخه موتور جاری (${recomputed.engineVersion}) متفاوت است.`
    );
  }

  const packVersionsMatched =
    computeDeterministicFingerprint(importedSnapshot.packVersionsUsed) ===
    computeDeterministicFingerprint(recomputed.packVersionsUsed);
  if (!packVersionsMatched) {
    mismatches.push('نسخه بسته‌های ثبت‌شده در snapshot با بسته‌های موجود در رجیستری هم‌خوان نیست.');
  }

  const fingerprintMatched = importedSnapshot.inputFingerprint === recomputed.inputFingerprint;
  if (!fingerprintMatched) {
    mismatches.push(
      `اثرانگشت غیررمزنگاری‌شده snapshot (${importedSnapshot.inputFingerprint}) با بازمحاسبه (${recomputed.inputFingerprint}) متفاوت است.`
    );
  }

  const linesMatched =
    computeDeterministicFingerprint(importedSnapshot.lines) ===
    computeDeterministicFingerprint(recomputed.lines);
  if (!linesMatched) {
    mismatches.push('نتیجه یا جزئیات ردیف‌های snapshot واردشده با بازمحاسبه تازه مطابقت ندارد.');
  }

  const subtotalsMatched =
    importedSnapshot.caseCompleteness === recomputed.caseCompleteness &&
    importedSnapshot.openLineCount === recomputed.openLineCount &&
    importedSnapshot.externalAuthorityLineCount === recomputed.externalAuthorityLineCount &&
    importedSnapshot.outOfCoverageLineCount === recomputed.outOfCoverageLineCount &&
    computeDeterministicFingerprint(importedSnapshot.knownSubtotalsByCurrency) ===
      computeDeterministicFingerprint(recomputed.knownSubtotalsByCurrency);
  if (!subtotalsMatched) {
    mismatches.push('جمع‌های جزئی یا شمارنده ردیف‌های باز در snapshot واردشده با بازمحاسبه هم‌خوان نیست.');
  }

  const matched =
    contextMatched &&
    importedSnapshot.caseId === caseInput.caseId &&
    engineVersionMatched &&
    packVersionsMatched &&
    fingerprintMatched &&
    linesMatched &&
    subtotalsMatched;

  return immutableCopy({
    matched,
    isIndependentScientificApproval: false,
    fingerprintIsCryptographicSignature: false,
    engineVersionMatched,
    packVersionsMatched,
    fingerprintMatched,
    linesMatched,
    subtotalsMatched,
    recomputedSnapshot: recomputed,
    mismatches,
    summaryFa: matched
      ? 'بازمحاسبه مجدد با ورودی و بسته‌های فعلی مطابق snapshot واردشده است؛ این تطبیق فنی بوده و امضای امنیتی یا تأیید علمی نیست.'
      : `عدم تطبیق میان snapshot واردشده و بازمحاسبه مجدد (${mismatches.length} مغایرت)؛ نتیجه واردشده نباید مبنای محاسبه قرار گیرد.`,
  });
}

// ---------------------------------------------------------------------------
// Atomic, Non-Destructive State Restoration (Failure Leaves Existing State Intact)
// ---------------------------------------------------------------------------

/**
 * Decodes an untrusted JSON interchange string and constructs a completely new
 * SyntheticWorkspaceState in isolation. If ANY validation or ledger/pack
 * reconstruction step fails, `currentState` is left 100% untouched.
 */
export function restoreWorkspaceStateFromJson(
  jsonText: string,
  currentState: SyntheticWorkspaceState,
  options?: DecodeInterchangeOptions
): RestoreWorkspaceResult {
  const decoded = decodeInterchangeJson(jsonText, options);
  if (!decoded.ok) {
    return {
      ok: false,
      error: decoded.error,
      preservedState: currentState,
    };
  }

  try {
    const limits = resolveLimits(options);
    const warningsFa: string[] = [];

    if (decoded.envelope.documentKind === 'synthetic_case_input') {
      const p = decoded.envelope.payload;
      const nextRegistry = p.syntheticPacks
        ? new SyntheticPackRegistry(p.syntheticPacks)
        : currentState.packRegistry;
      const nextAssetLedger = p.assetLedger
        ? decodeAndVerifyAssetLedgerData(
            encodeAssetLedgerData(p.assetLedger, 'assetLedger'),
            '$.payload.assetLedger',
            limits
          ).ledger
        : currentState.assetLedger;
      const nextDeductionLedger = p.deductionLedger
        ? decodeAndVerifyDeductionLedgerData(
            encodeDeductionLedgerData(p.deductionLedger, 'deductionLedger'),
            '$.payload.deductionLedger',
            limits
          ).ledger
        : currentState.deductionLedger;

      const nextState: SyntheticWorkspaceState = Object.freeze({
        caseInput: p.caseInput,
        packRegistry: nextRegistry,
        assetLedger: nextAssetLedger,
        deductionLedger: nextDeductionLedger,
        importedSnapshots: Object.freeze([]),
        importedSnapshotsTrustStatus: 'none',
      });
      return {
        ok: true,
        documentKind: 'synthetic_case_input',
        state: nextState,
        warningsFa: Object.freeze(warningsFa),
      };
    }

    if (decoded.envelope.documentKind === 'synthetic_calculation_report') {
      const p = decoded.envelope.payload;
      warningsFa.push(
        'گزارش نتیجه واردشده مدرک مستقل صحت محاسبه، تأیید علمی یا تسویه نیست؛ پیش از اتکا باید با ورودی و بسته‌ها بازمحاسبه شود.'
      );
      const nextState: SyntheticWorkspaceState = Object.freeze({
        caseInput: p.sourceCaseInput ?? currentState.caseInput,
        packRegistry: currentState.packRegistry,
        assetLedger: currentState.assetLedger,
        deductionLedger: currentState.deductionLedger,
        importedSnapshots: p.snapshots,
        importedSnapshotsTrustStatus: UNVERIFIED_IMPORTED_REPORT_STATUS,
      });
      return {
        ok: true,
        documentKind: 'synthetic_calculation_report',
        state: nextState,
        warningsFa: Object.freeze(warningsFa),
      };
    }

    // synthetic_workspace_bundle
    const p = decoded.envelope.payload;
    const nextRegistry = p.syntheticPacks
      ? new SyntheticPackRegistry(p.syntheticPacks)
      : currentState.packRegistry;
    const nextAssetLedger = p.assetLedger
      ? decodeAndVerifyAssetLedgerData(
          encodeAssetLedgerData(p.assetLedger, 'assetLedger'),
          '$.payload.assetLedger',
          limits
        ).ledger
      : new AssetLedger();
    const nextDeductionLedger = p.deductionLedger
      ? decodeAndVerifyDeductionLedgerData(
          encodeDeductionLedgerData(p.deductionLedger, 'deductionLedger'),
          '$.payload.deductionLedger',
          limits
        ).ledger
      : new DeductionLedger();
    const nextSnapshots = p.snapshots ?? Object.freeze([]);
    if (nextSnapshots.length > 0) {
      warningsFa.push(
        'سابقه snapshotهای داخل بسته به‌صورت گزارش واردشده غیرقطعی بازیابی شد و نیازمند تطبیق و بازمحاسبه مجدد است.'
      );
    }

    const nextState: SyntheticWorkspaceState = Object.freeze({
      caseInput: p.caseInput,
      packRegistry: nextRegistry,
      assetLedger: nextAssetLedger,
      deductionLedger: nextDeductionLedger,
      importedSnapshots: nextSnapshots,
      importedSnapshotsTrustStatus:
        nextSnapshots.length > 0 ? UNVERIFIED_IMPORTED_REPORT_STATUS : 'none',
    });

    return {
      ok: true,
      documentKind: 'synthetic_workspace_bundle',
      state: nextState,
      warningsFa: Object.freeze(warningsFa),
    };
  } catch (err) {
    if (err instanceof DecodeFailure) {
      return {
        ok: false,
        error: err.detail,
        preservedState: currentState,
      };
    }
    return {
      ok: false,
      error: Object.freeze({
        code: 'INVALID_ENVELOPE',
        path: '$',
        messageFa: `بازیابی ناموفق بود و داده موجود دست‌نخورده حفظ شد: ${err instanceof Error ? err.message : String(err)}`,
      }),
      preservedState: currentState,
    };
  }
}
