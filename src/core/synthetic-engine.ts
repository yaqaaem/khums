import { immutableCopy } from './immutable.js';
/**
 * P0-05, P0-06, P0-08, P0-09:
 * Standalone synthetic evaluation engine, external-settlement boundary enforcement,
 * synthetic 5-day installment window test helper, and immutable versioned SnapshotStore.
 *
 * STRICT GUARDRAILS:
 * - Zero real fatwas; every rule is explicitly synthetic (P0 only).
 * - No function or API exists to execute or finalize a religious settlement (مصالحه).
 * - Unknown facts never coerce to 0 or false.
 * - Partial known sums are never presented as total definitive obligation.
 * - Changing data or pack version never overwrites prior snapshots.
 */

import { ExactRational } from './exact-rational.js';
import { type FactValue, resolveFactValue } from './facts.js';
import { DeductionLedger } from './ledger.js';
import {
  type SelectedMarjaId,
  type SyntheticPackRegistry,
  type TaqlidContext,
} from './maraji.js';
import {
  type CurrencyUnit,
  type ExchangeRateRecord,
  type MoneyAmount,
  parseMoneyInput,
} from './money.js';

export type ResolutionStatus =
  | 'covered'
  | 'conditional'
  | 'incomplete_user_data'
  | 'out_of_pack_coverage'
  | 'requires_human_authority'
  | 'rule_conflict_or_suspended';

export type RulingKind =
  | 'synthetic_test_rule'
  | 'synthetic_external_settlement_estimate'
  | 'unassigned';

export interface SimpleShareLineInput {
  readonly kind: 'synthetic_simple_share';
  readonly lineId: string;
  readonly labelFa: string;
  readonly rawAmount?: string | null;
  readonly unit?: CurrencyUnit | null;
  readonly amountFact?: FactValue<MoneyAmount>;
  /** Exact synthetic share ratio (e.g., 1/5 or 1/3) provided explicitly by test fixture */
  readonly syntheticShareRatio: ExactRational;
  readonly subjectEligibleFact: FactValue<boolean>;
}

export interface ExternalSettlementEstimateLineInput {
  readonly kind: 'synthetic_external_settlement_estimate';
  readonly lineId: string;
  readonly labelFa: string;
  /**
   * Scenario discriminator:
   * - 'unknown_duration_synthetic_tenth': 1/10 synthetic estimate (requires external vakil)
   * - 'twelve_equal_installments_synthetic_1_120': 1/120 ONLY when 12 equal installments
   *   with 1 doubtful installment and explicit adjustment factor (per OWNER_CLARIFICATIONS_FA)
   */
  readonly scenarioKind:
    | 'unknown_duration_synthetic_tenth'
    | 'twelve_equal_installments_synthetic_1_120';
  readonly baseAmountFact: FactValue<MoneyAmount>;
  /** Explicit adjustment multiplier (e.g. 1.2) — never guessed or derived from FX */
  readonly adjustmentFactorFact: FactValue<ExactRational>;
  /** Required only for 1/120 scenario to enforce strict non-generalization */
  readonly installmentPlan?: {
    readonly totalInstallments: number;
    readonly areInstallmentsEqual: boolean;
    readonly doubtfulInstallmentCount: number;
  };
}

export interface InstallmentWindowItem {
  readonly installmentId: string;
  readonly labelFa: string;
  /** ISO date YYYY-MM-DD */
  readonly dueDate: string;
  readonly amount: MoneyAmount;
}

export interface InstallmentWindowLineInput {
  readonly kind: 'synthetic_installment_window_5d';
  readonly lineId: string;
  readonly labelFa: string;
  readonly yearEndBalance: MoneyAmount;
  readonly installments: readonly InstallmentWindowItem[];
}

export interface MixedPoolLineInput {
  readonly kind: 'synthetic_mixed_pool';
  readonly lineId: string;
  readonly labelFa: string;
  readonly accountId: string;
  readonly distinctOrigins: readonly string[];
  readonly explicitAllocationRuleRef?: string;
}

export type EvaluationLineInput =
  | SimpleShareLineInput
  | ExternalSettlementEstimateLineInput
  | InstallmentWindowLineInput
  | MixedPoolLineInput;

export interface SyntheticEvaluationRequest {
  readonly caseId: string;
  readonly evaluatedAt: string;
  readonly taqlidContext: TaqlidContext;
  readonly exchangeRates?: readonly ExchangeRateRecord[];
  readonly lines: readonly EvaluationLineInput[];
}

export interface TraceEntry {
  readonly step: string;
  readonly detailFa: string;
}

export interface ExternalReferralNotice {
  readonly settlementExecutedInApp: false;
  readonly requiresExternalAuthorizedVakil: true;
  readonly guidanceFa: string;
}

export interface CalculationLineResult {
  readonly lineId: string;
  readonly labelFa: string;
  readonly resolutionStatus: ResolutionStatus;
  readonly rulingKind: RulingKind;
  readonly packId?: string;
  readonly packVersion?: string;
  readonly ruleId?: string;
  readonly syntheticSourceRef?: string;
  readonly rawInputPreserved?: string;
  readonly baseAmount?: MoneyAmount;
  /** Exact synthetic calculated amount for `covered` lines only */
  readonly calculatedAmount?: MoneyAmount;
  /** Estimate strictly for external vakil review (`requires_human_authority` lines only) */
  readonly externalReferralEstimate?: MoneyAmount;
  readonly externalReferral?: ExternalReferralNotice;
  readonly missingFacts: readonly string[];
  readonly reasonCodes: readonly string[];
  readonly trace: readonly TraceEntry[];
  readonly nextActionFa: string;
}

export interface CurrencySubtotal {
  readonly unit: CurrencyUnit;
  readonly exactAmount: ExactRational;
  readonly lineIds: readonly string[];
  /** Explicitly false whenever any line in the case is non-covered */
  readonly isCompleteDefinitiveTotal: boolean;
  readonly labelFa: string;
}

export type CaseCompletenessStatus =
  | 'all_lines_covered_synthetic'
  | 'partial_with_open_items'
  | 'blocked_or_out_of_coverage';

export interface CalculationSnapshot {
  readonly snapshotId: string;
  readonly caseId: string;
  readonly version: number;
  readonly createdAt: string;
  readonly engineVersion: string;
  readonly isSyntheticP0Output: true;
  readonly isRealFatwa: false;
  readonly status: 'active' | 'superseded';
  readonly supersedesSnapshotId?: string;
  readonly supersededBySnapshotId?: string;
  readonly invalidationReasonFa?: string;
  readonly inputFingerprint: string;
  readonly packVersionsUsed: Readonly<Record<string, string>>;
  readonly taqlidContext: TaqlidContext;
  readonly caseCompleteness: CaseCompletenessStatus;
  readonly lines: readonly CalculationLineResult[];
  /** Sums ONLY `covered` synthetic lines per currency; never mixes units or open items */
  readonly knownSubtotalsByCurrency: readonly CurrencySubtotal[];
  readonly openLineCount: number;
  readonly externalAuthorityLineCount: number;
  readonly outOfCoverageLineCount: number;
  readonly openAssumptionsFa: readonly string[];
}

export const P0_ENGINE_VERSION = '0.1.0-p0-synthetic';

/**
 * Parses an ISO YYYY-MM-DD date string strictly into UTC day number
 * without local timezone drift or fabricated timestamps.
 */
export function parseIsoDateToDayNumber(isoDate: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utcMs = Date.UTC(year, month - 1, day);
  const check = new Date(utcMs);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return Math.floor(utcMs / 86_400_000);
}

/**
 * Pure ES2022 deterministic canonical JSON serialization + 64-bit FNV-1a hash
 * (no Node crypto/DOM dependency).
 */
function canonicalStringify(value: unknown): string {
  if (value instanceof ExactRational) {
    return `"RATIONAL:${value.toFractionString()}"`;
  }
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalStringify(item)).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  const entries = keys
    .filter((k) => record[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${canonicalStringify(record[k])}`);
  return `{${entries.join(',')}}`;
}

export function computeDeterministicFingerprint(payload: unknown): string {
  const text = canonicalStringify(payload);
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (let i = 0; i < text.length; i++) {
    hash ^= BigInt(text.charCodeAt(i));
    hash = (hash * prime) & mask;
  }
  return `fp-${hash.toString(16).padStart(16, '0')}`;
}

function evaluateSimpleShareLine(
  input: SimpleShareLineInput,
  context: TaqlidContext,
  registry: SyntheticPackRegistry
): CalculationLineResult {
  const packCheck = registry.resolveSyntheticRule(context, 'SYNTH_TOPIC_SIMPLE_SHARE');
  if (!packCheck.ok) {
    return {
      lineId: input.lineId,
      labelFa: input.labelFa,
      resolutionStatus: 'out_of_pack_coverage',
      rulingKind: 'unassigned',
      packId: packCheck.packId,
      packVersion: packCheck.packVersion,
      missingFacts: [],
      reasonCodes: [packCheck.code],
      trace: [{ step: 'pack_lookup', detailFa: packCheck.messageFa }],
      nextActionFa: 'بسته علمی معتبر برای این مرجع در این موضوع موجود نیست؛ بررسی مستقل لازم است.',
    };
  }

  const trace: TraceEntry[] = [
    {
      step: 'pack_lookup',
      detailFa: `بسته مصنوعی ${packCheck.pack.packId} (${packCheck.pack.packVersion}) و قاعده ${packCheck.rule.ruleId} تطبیق یافت (صرفاً آزمایشی؛ غیرفتوایی).`,
    },
  ];
  const missingFacts: string[] = [];
  const reasonCodes: string[] = [];

  // Resolve money input
  let resolvedMoney: MoneyAmount | undefined;
  let rawInputPreserved: string | undefined;

  if (input.amountFact) {
    const factRes = resolveFactValue(input.amountFact, {
      allowEstimated: packCheck.rule.allowsEstimatedFacts,
    });
    if (!factRes.resolved) {
      missingFacts.push('amount');
      reasonCodes.push(factRes.code);
      trace.push({ step: 'amount_fact', detailFa: factRes.reasonFa });
    } else {
      resolvedMoney = factRes.value;
      rawInputPreserved = factRes.value.rawInput;
      trace.push({
        step: 'amount_fact',
        detailFa: `مبلغ معلوم: ${factRes.value.amount.toExactDisplayString()} ${factRes.value.unit}.`,
      });
    }
  } else {
    const parsed = parseMoneyInput(input.rawAmount, input.unit);
    if (!parsed.ok) {
      missingFacts.push(parsed.code === 'MISSING_UNIT' ? 'currency_unit' : 'amount');
      reasonCodes.push(parsed.code);
      rawInputPreserved = parsed.rawInput;
      trace.push({ step: 'parse_money', detailFa: parsed.messageFa });
    } else {
      resolvedMoney = parsed.value;
      rawInputPreserved = parsed.value.rawInput;
      trace.push({
        step: 'parse_money',
        detailFa: `ورودی «${parsed.value.rawInput ?? ''}» به مقدار دقیق ${parsed.value.amount.toExactDisplayString()} ${parsed.value.unit} استاندارد شد.`,
      });
    }
  }

  // Resolve eligibility fact (never coerce unknown -> false!)
  const eligibilityRes = resolveFactValue(input.subjectEligibleFact, {
    allowEstimated: packCheck.rule.allowsEstimatedFacts,
  });
  if (!eligibilityRes.resolved) {
    missingFacts.push('subject_eligibility');
    reasonCodes.push(eligibilityRes.code);
    trace.push({ step: 'subject_eligibility', detailFa: eligibilityRes.reasonFa });
  }

  if (missingFacts.length > 0 || !resolvedMoney || !eligibilityRes.resolved) {
    return {
      lineId: input.lineId,
      labelFa: input.labelFa,
      resolutionStatus: 'incomplete_user_data',
      rulingKind: 'synthetic_test_rule',
      packId: packCheck.pack.packId,
      packVersion: packCheck.pack.packVersion,
      ruleId: packCheck.rule.ruleId,
      syntheticSourceRef: packCheck.rule.syntheticSourceRef,
      rawInputPreserved,
      baseAmount: resolvedMoney,
      missingFacts,
      reasonCodes,
      trace,
      nextActionFa: 'تکمیل داده‌های نامعلوم یا واحد پول پیش از محاسبه لازم است؛ عدد صفر ساخته نشد.',
    };
  }

  if (resolvedMoney.amount.isNegative()) {
    return {
      lineId: input.lineId,
      labelFa: input.labelFa,
      resolutionStatus: 'incomplete_user_data',
      rulingKind: 'synthetic_test_rule',
      packId: packCheck.pack.packId,
      packVersion: packCheck.pack.packVersion,
      ruleId: packCheck.rule.ruleId,
      syntheticSourceRef: packCheck.rule.syntheticSourceRef,
      rawInputPreserved,
      baseAmount: resolvedMoney,
      missingFacts: ['valid_non_negative_amount'],
      reasonCodes: ['NEGATIVE_BASE_NOT_ALLOWED'],
      trace: [
        ...trace,
        {
          step: 'domain_check',
          detailFa: 'مبلغ پایه منفی است؛ برش خودکار به صفر مجاز نیست.',
        },
      ],
      nextActionFa: 'اصلاح ورودی منفی پیش از ادامه محاسبه لازم است.',
    };
  }

  if (!eligibilityRes.value) {
    trace.push({
      step: 'eligibility_result',
      detailFa: 'طبق فرض معلوم ورودی مصنوعی، این قلم در شمول نسبت آزمایشی قرار ندارد.',
    });
    return {
      lineId: input.lineId,
      labelFa: input.labelFa,
      resolutionStatus: 'covered',
      rulingKind: 'synthetic_test_rule',
      packId: packCheck.pack.packId,
      packVersion: packCheck.pack.packVersion,
      ruleId: packCheck.rule.ruleId,
      syntheticSourceRef: packCheck.rule.syntheticSourceRef,
      rawInputPreserved,
      baseAmount: resolvedMoney,
      calculatedAmount: { amount: ExactRational.ZERO, unit: resolvedMoney.unit },
      missingFacts: [],
      reasonCodes: ['SYNTHETIC_EXEMPT_KNOWN'],
      trace,
      nextActionFa: 'ثبت به‌عنوان نتیجه آزمایشی غیرفتوایی P0.',
    };
  }

  const shareAmount = resolvedMoney.amount.mul(input.syntheticShareRatio);
  trace.push({
    step: 'exact_ratio_calculation',
    detailFa: `حاصل‌ضرب دقیق ${resolvedMoney.amount.toExactDisplayString()} در نسبت مصنوعی ${input.syntheticShareRatio.toFractionString()} = ${shareAmount.toExactDisplayString()} ${resolvedMoney.unit} (بدون گردکردن میانی).`,
  });

  return {
    lineId: input.lineId,
    labelFa: input.labelFa,
    resolutionStatus: 'covered',
    rulingKind: 'synthetic_test_rule',
    packId: packCheck.pack.packId,
    packVersion: packCheck.pack.packVersion,
    ruleId: packCheck.rule.ruleId,
    syntheticSourceRef: packCheck.rule.syntheticSourceRef,
    rawInputPreserved,
    baseAmount: resolvedMoney,
    calculatedAmount: { amount: shareAmount, unit: resolvedMoney.unit },
    missingFacts: [],
    reasonCodes: ['SYNTHETIC_COVERED_EXACT'],
    trace,
    nextActionFa: 'صرفاً خروجی آزمایشی P0 (نیازمند بسته علمی تأییدشده G2 برای کاربرد واقعی).',
  };
}

function evaluateExternalSettlementLine(
  input: ExternalSettlementEstimateLineInput,
  context: TaqlidContext,
  registry: SyntheticPackRegistry
): CalculationLineResult {
  const packCheck = registry.resolveSyntheticRule(
    context,
    'SYNTH_TOPIC_EXTERNAL_SETTLEMENT'
  );
  if (!packCheck.ok) {
    return {
      lineId: input.lineId,
      labelFa: input.labelFa,
      resolutionStatus: 'out_of_pack_coverage',
      rulingKind: 'unassigned',
      packId: packCheck.packId,
      packVersion: packCheck.packVersion,
      missingFacts: [],
      reasonCodes: [packCheck.code],
      trace: [{ step: 'pack_lookup', detailFa: packCheck.messageFa }],
      nextActionFa: 'بسته معتبر برای مرجع منتخب موجود نیست؛ ارجاع مستقل به دفتر مرجع لازم است.',
    };
  }

  const externalNotice: ExternalReferralNotice = {
    settlementExecutedInApp: false,
    requiresExternalAuthorizedVakil: true,
    guidanceFa:
      'مصالحه در نرم‌افزار انجام یا صادر نمی‌شود. این عدد صرفاً برآورد مقدماتی برای مراجعه بیرونی به وکیل شرعی دارای حکم رسمی است.',
  };

  const trace: TraceEntry[] = [
    {
      step: 'pack_lookup',
      detailFa: `قاعده مصنوعی ${packCheck.rule.ruleId} (منبع مصنوعی: ${packCheck.rule.syntheticSourceRef})؛ مصالحه خارج از نرم‌افزار است.`,
    },
  ];
  const missingFacts: string[] = [];
  const reasonCodes: string[] = ['EXTERNAL_SETTLEMENT_ONLY'];

  const baseRes = resolveFactValue(input.baseAmountFact, { allowEstimated: false });
  if (!baseRes.resolved) {
    missingFacts.push('base_amount');
    reasonCodes.push(baseRes.code);
    trace.push({ step: 'base_amount', detailFa: baseRes.reasonFa });
  }

  const factorRes = resolveFactValue(input.adjustmentFactorFact, { allowEstimated: false });
  if (!factorRes.resolved) {
    missingFacts.push('inflation_adjustment_factor');
    reasonCodes.push(factorRes.code);
    trace.push({
      step: 'adjustment_factor',
      detailFa:
        'ضریب تعدیل تورم مشخص نشده است؛ انتخاب حدسی شاخص یا نرخ ارز به‌جای تورم ممنوع است.',
    });
  } else if (!factorRes.value.isPositive()) {
    missingFacts.push('valid_positive_adjustment_factor');
    reasonCodes.push('INVALID_ADJUSTMENT_FACTOR');
    trace.push({
      step: 'adjustment_factor',
      detailFa: 'ضریب تعدیل باید مثبت باشد.',
    });
  }

  // Enforce OWNER_CLARIFICATIONS_FA strict limits on 1/120: NEVER a general loan rate!
  if (input.scenarioKind === 'twelve_equal_installments_synthetic_1_120') {
    const plan = input.installmentPlan;
    if (!plan) {
      missingFacts.push('installment_plan');
      reasonCodes.push('MISSING_INSTALLMENT_PLAN');
      trace.push({
        step: 'installment_plan_guard',
        detailFa:
          'برنامه اقساط نامعلوم است؛ نسبت ۱/۱۲۰ بدون احراز ۱۲ قسط مساوی با یک قسط مشکوک اجرا نمی‌شود.',
      });
    } else if (
      plan.totalInstallments !== 12 ||
      !plan.areInstallmentsEqual ||
      plan.doubtfulInstallmentCount !== 1
    ) {
      reasonCodes.push('ONE_OVER_120_NOT_APPLICABLE_NON_STANDARD_PLAN');
      trace.push({
        step: 'installment_plan_guard',
        detailFa: `برنامه اقساط (${plan.totalInstallments} قسط، مساوی=${plan.areInstallmentsEqual ? 'بله' : 'خیر'}، تعداد قسط مشکوک=${plan.doubtfulInstallmentCount}) خارج از الگوی معمول ۱۲ قسط مساوی با یک قسط مشکوک است؛ ۱/۱۲۰ نرخ عمومی وام نیست و اعمال نشد.`,
      });
      return {
        lineId: input.lineId,
        labelFa: input.labelFa,
        resolutionStatus: 'requires_human_authority',
        rulingKind: 'synthetic_external_settlement_estimate',
        packId: packCheck.pack.packId,
        packVersion: packCheck.pack.packVersion,
        ruleId: packCheck.rule.ruleId,
        syntheticSourceRef: packCheck.rule.syntheticSourceRef,
        baseAmount: baseRes.resolved ? baseRes.value : undefined,
        externalReferral: externalNotice,
        missingFacts,
        reasonCodes,
        trace,
        nextActionFa:
          'ارائه جدول واقعی اقساط و منشأ پرداخت‌ها به وکیل شرعی دارای حکم رسمی؛ فرمول ۱/۱۲۰ به این وام تعمیم نمی‌یابد.',
      };
    }
  }

  if (missingFacts.length > 0 || !baseRes.resolved || !factorRes.resolved || !factorRes.value.isPositive()) {
    return {
      lineId: input.lineId,
      labelFa: input.labelFa,
      resolutionStatus: 'requires_human_authority',
      rulingKind: 'synthetic_external_settlement_estimate',
      packId: packCheck.pack.packId,
      packVersion: packCheck.pack.packVersion,
      ruleId: packCheck.rule.ruleId,
      syntheticSourceRef: packCheck.rule.syntheticSourceRef,
      baseAmount: baseRes.resolved ? baseRes.value : undefined,
      externalReferral: externalNotice,
      missingFacts,
      reasonCodes,
      trace,
      nextActionFa:
        'تکمیل داده مبنا/تعدیل و مراجعه بیرونی به وکیل شرعی دارای حکم رسمی لازم است.',
    };
  }

  const adjustedBase = baseRes.value.amount.mul(factorRes.value);
  const ratio =
    input.scenarioKind === 'twelve_equal_installments_synthetic_1_120'
      ? ExactRational.fromFraction(1n, 120n)
      : ExactRational.fromFraction(1n, 10n);

  const estimateAmount = adjustedBase.mul(ratio);

  trace.push({
    step: 'synthetic_estimate_computed',
    detailFa: `مبنای تعدیل‌شده (${baseRes.value.amount.toExactDisplayString()} × ${factorRes.value.toExactDisplayString()} = ${adjustedBase.toExactDisplayString()}) × نسبت برآورد ${ratio.toFractionString()} = ${estimateAmount.toExactDisplayString()} ${baseRes.value.unit}. این عدد برآورد برای ارائه بیرونی به وکیل است، نه مصالحه انجام‌شده.`,
  });

  // CRITICAL (P0-08 / A08): Even with 100% complete data, status stays requires_human_authority!
  return {
    lineId: input.lineId,
    labelFa: input.labelFa,
    resolutionStatus: 'requires_human_authority',
    rulingKind: 'synthetic_external_settlement_estimate',
    packId: packCheck.pack.packId,
    packVersion: packCheck.pack.packVersion,
    ruleId: packCheck.rule.ruleId,
    syntheticSourceRef: packCheck.rule.syntheticSourceRef,
    rawInputPreserved: baseRes.value.rawInput,
    baseAmount: baseRes.value,
    externalReferralEstimate: {
      amount: estimateAmount,
      unit: baseRes.value.unit,
    },
    externalReferral: externalNotice,
    missingFacts: [],
    reasonCodes: [
      ...reasonCodes,
      'ESTIMATE_READY_FOR_EXTERNAL_VAKIL_ONLY',
    ],
    trace,
    nextActionFa:
      'مراجعه بیرونی به وکیل شرعی دارای حکم رسمی برای بررسی و انجام مصالحه؛ نرم‌افزار مصالحه انجام نمی‌دهد.',
  };
}

function evaluateInstallmentWindowLine(
  input: InstallmentWindowLineInput,
  context: TaqlidContext,
  registry: SyntheticPackRegistry,
  deductionLedger: DeductionLedger
): CalculationLineResult {
  const packCheck = registry.resolveSyntheticRule(
    context,
    'SYNTH_TOPIC_INSTALLMENT_WINDOW'
  );
  if (!packCheck.ok) {
    return {
      lineId: input.lineId,
      labelFa: input.labelFa,
      resolutionStatus: 'out_of_pack_coverage',
      rulingKind: 'unassigned',
      packId: packCheck.packId,
      packVersion: packCheck.packVersion,
      missingFacts: [],
      reasonCodes: [packCheck.code],
      trace: [{ step: 'pack_lookup', detailFa: packCheck.messageFa }],
      nextActionFa: 'خارج از پوشش بسته مرجع منتخب.',
    };
  }

  const endDay = parseIsoDateToDayNumber(context.periodPolicy.periodEndDate);
  if (endDay === null) {
    return {
      lineId: input.lineId,
      labelFa: input.labelFa,
      resolutionStatus: 'incomplete_user_data',
      rulingKind: 'synthetic_test_rule',
      packId: packCheck.pack.packId,
      packVersion: packCheck.pack.packVersion,
      ruleId: packCheck.rule.ruleId,
      syntheticSourceRef: packCheck.rule.syntheticSourceRef,
      missingFacts: ['valid_period_end_date'],
      reasonCodes: ['INVALID_PERIOD_END_DATE'],
      trace: [
        {
          step: 'date_validation',
          detailFa: `تاریخ سرسال «${context.periodPolicy.periodEndDate}» قالب معتبر YYYY-MM-DD ندارد.`,
        },
      ],
      nextActionFa: 'اصلاح تاریخ سرسال دوره لازم است.',
    };
  }

  const trace: TraceEntry[] = [
    {
      step: 'synthetic_window_disclaimer',
      detailFa: `آزمون مرز زمانی مصنوعی تا ۵ روز پس از سرسال (${context.periodPolicy.periodEndDate})؛ این آزمون صرفاً فنی و غیرمنتسب به تأیید حکم واقعی است.`,
    },
  ];
  const reasonCodes: string[] = [];
  const missingFacts: string[] = [];

  let remainingBalance = input.yearEndBalance;
  let hadError = false;

  for (const inst of input.installments) {
    const dueDay = parseIsoDateToDayNumber(inst.dueDate);
    if (dueDay === null) {
      missingFacts.push(`installment_due_date:${inst.installmentId}`);
      reasonCodes.push('INVALID_INSTALLMENT_DATE');
      trace.push({
        step: `installment:${inst.installmentId}`,
        detailFa: `تاریخ سررسید قسط ${inst.installmentId} («${inst.dueDate}») نامعتبر است.`,
      });
      hadError = true;
      continue;
    }

    const daysAfterYearEnd = dueDay - endDay;
    if (daysAfterYearEnd < 0) {
      reasonCodes.push(`BEFORE_YEAR_END:${inst.installmentId}`);
      trace.push({
        step: `installment:${inst.installmentId}`,
        detailFa: `قسط ${inst.installmentId} (${inst.dueDate}) پیش از سرسال بوده (${daysAfterYearEnd} روز) و در بازه پس از سرسال قرار نمی‌گیرد.`,
      });
      continue;
    }

    if (daysAfterYearEnd > 5) {
      reasonCodes.push(`OUTSIDE_5D_WINDOW:${inst.installmentId}`);
      trace.push({
        step: `installment:${inst.installmentId}`,
        detailFa: `قسط ${inst.installmentId} (${inst.dueDate}، روز ${daysAfterYearEnd} پس از سرسال) خارج از مرز ۵ روز است و کسر نشد.`,
      });
      continue;
    }

    const applied = deductionLedger.applyDeduction({
      deductionId: inst.installmentId,
      targetLineId: input.lineId,
      currentBalance: remainingBalance,
      deductionAmount: inst.amount,
      reasonFa: `کسر آزمایشی قسط در روز ${daysAfterYearEnd} پس از سرسال`,
    });

    if (!applied.ok) {
      reasonCodes.push(applied.code);
      trace.push({
        step: `installment:${inst.installmentId}`,
        detailFa: applied.messageFa,
      });
      hadError = true;
      continue;
    }

    remainingBalance = applied.remainingBalance;
    reasonCodes.push(`DEDUCTED_WITHIN_5D:${inst.installmentId}`);
    trace.push({
      step: `installment:${inst.installmentId}`,
      detailFa: `قسط ${inst.installmentId} (${inst.dueDate}، روز ${daysAfterYearEnd} پس از سرسال) به مبلغ ${inst.amount.amount.toExactDisplayString()} ${inst.amount.unit} کسر شد؛ مانده جدید: ${remainingBalance.amount.toExactDisplayString()} ${remainingBalance.unit}.`,
    });
  }

  if (hadError) {
    return {
      lineId: input.lineId,
      labelFa: input.labelFa,
      resolutionStatus: 'incomplete_user_data',
      rulingKind: 'synthetic_test_rule',
      packId: packCheck.pack.packId,
      packVersion: packCheck.pack.packVersion,
      ruleId: packCheck.rule.ruleId,
      syntheticSourceRef: packCheck.rule.syntheticSourceRef,
      baseAmount: input.yearEndBalance,
      missingFacts,
      reasonCodes,
      trace,
      nextActionFa: 'برطرف‌کردن خطای شناسه تکراری، تاریخ نامعتبر یا کسری بیش از موجودی لازم است.',
    };
  }

  return {
    lineId: input.lineId,
    labelFa: input.labelFa,
    resolutionStatus: 'covered',
    rulingKind: 'synthetic_test_rule',
    packId: packCheck.pack.packId,
    packVersion: packCheck.pack.packVersion,
    ruleId: packCheck.rule.ruleId,
    syntheticSourceRef: packCheck.rule.syntheticSourceRef,
    baseAmount: input.yearEndBalance,
    calculatedAmount: remainingBalance,
    missingFacts: [],
    reasonCodes,
    trace,
    nextActionFa: 'مانده پس از آزمون مرز ۵ روزه مصنوعی (تأیید علمی حکم واقعی نیست).',
  };
}

function evaluateMixedPoolLine(
  input: MixedPoolLineInput,
  context: TaqlidContext,
  registry: SyntheticPackRegistry
): CalculationLineResult {
  const packCheck = registry.resolveSyntheticRule(context, 'SYNTH_TOPIC_MIXED_POOL');
  if (!packCheck.ok) {
    return {
      lineId: input.lineId,
      labelFa: input.labelFa,
      resolutionStatus: 'out_of_pack_coverage',
      rulingKind: 'unassigned',
      packId: packCheck.packId,
      packVersion: packCheck.packVersion,
      missingFacts: [],
      reasonCodes: [packCheck.code],
      trace: [{ step: 'pack_lookup', detailFa: packCheck.messageFa }],
      nextActionFa: 'خارج از پوشش بسته مرجع منتخب.',
    };
  }

  if (!input.explicitAllocationRuleRef) {
    return {
      lineId: input.lineId,
      labelFa: input.labelFa,
      resolutionStatus: 'requires_human_authority',
      rulingKind: 'synthetic_test_rule',
      packId: packCheck.pack.packId,
      packVersion: packCheck.pack.packVersion,
      ruleId: packCheck.rule.ruleId,
      syntheticSourceRef: packCheck.rule.syntheticSourceRef,
      missingFacts: ['authorized_mixed_pool_allocation_rule'],
      reasonCodes: ['MIXED_POOL_NO_DEFAULT_ALLOCATION'],
      trace: [
        {
          step: 'mixed_pool_guard',
          detailFa: `حساب ${input.accountId} دارای منشأهای مختلط (${input.distinctOrigins.join('، ')}) است؛ انتخاب خودکار FIFO/LIFO یا نسبت تناسبی ممنوع است.`,
        },
      ],
      nextActionFa: 'تعیین قاعده تخصیص معتبر یا مراجعه به صاحب اختیار لازم است.',
    };
  }

  return {
    lineId: input.lineId,
    labelFa: input.labelFa,
    resolutionStatus: 'conditional',
    rulingKind: 'synthetic_test_rule',
    packId: packCheck.pack.packId,
    packVersion: packCheck.pack.packVersion,
    ruleId: packCheck.rule.ruleId,
    syntheticSourceRef: packCheck.rule.syntheticSourceRef,
    missingFacts: [],
    reasonCodes: ['MIXED_POOL_EXPLICIT_RULE_REFERENCED'],
    trace: [
      {
        step: 'mixed_pool_guard',
        detailFa: `ارجاع به قاعده تخصیص صریح ${input.explicitAllocationRuleRef} ثبت شد (اجرای واقعی نیازمند G2).`,
      },
    ],
    nextActionFa: 'بررسی شروط تخصیص در مرحله G2.',
  };
}

/**
 * Pure evaluation function producing an immutable CalculationSnapshot.
 */
export function evaluateSyntheticCase(
  request: SyntheticEvaluationRequest,
  registry: SyntheticPackRegistry,
  metadata: {
    readonly snapshotId: string;
    readonly version: number;
    readonly supersedesSnapshotId?: string;
  }
): CalculationSnapshot {
  const deductionLedger = new DeductionLedger();
  const lineResults: CalculationLineResult[] = [];
  const packVersionsUsed: Record<string, string> = {};

  const primaryPack = registry.getPackForMarja(request.taqlidContext.primaryMarjaId);
  if (primaryPack) {
    packVersionsUsed[primaryPack.packId] = primaryPack.packVersion;
  }

  for (const line of request.lines) {
    let res: CalculationLineResult;
    switch (line.kind) {
      case 'synthetic_simple_share':
        res = evaluateSimpleShareLine(line, request.taqlidContext, registry);
        break;
      case 'synthetic_external_settlement_estimate':
        res = evaluateExternalSettlementLine(line, request.taqlidContext, registry);
        break;
      case 'synthetic_installment_window_5d':
        res = evaluateInstallmentWindowLine(
          line,
          request.taqlidContext,
          registry,
          deductionLedger
        );
        break;
      case 'synthetic_mixed_pool':
        res = evaluateMixedPoolLine(line, request.taqlidContext, registry);
        break;
    }
    if (res.packId && res.packVersion) {
      packVersionsUsed[res.packId] = res.packVersion;
    }
    lineResults.push(res);
  }

  const openLineCount = lineResults.filter(
    (l) => l.resolutionStatus !== 'covered'
  ).length;
  const externalAuthorityLineCount = lineResults.filter(
    (l) => l.resolutionStatus === 'requires_human_authority'
  ).length;
  const outOfCoverageLineCount = lineResults.filter(
    (l) => l.resolutionStatus === 'out_of_pack_coverage'
  ).length;

  const coveredWithAmount = lineResults.filter(
    (l): l is CalculationLineResult & { readonly calculatedAmount: MoneyAmount } =>
      l.resolutionStatus === 'covered' && l.calculatedAmount !== undefined
  );

  // Aggregate ONLY covered lines per currency; NEVER label partial sum as complete total (A07)
  const grouped = new Map<CurrencyUnit, { sum: ExactRational; lineIds: string[] }>();
  for (const line of coveredWithAmount) {
    const unit = line.calculatedAmount.unit;
    const prev = grouped.get(unit);
    if (!prev) {
      grouped.set(unit, {
        sum: line.calculatedAmount.amount,
        lineIds: [line.lineId],
      });
    } else {
      prev.sum = prev.sum.add(line.calculatedAmount.amount);
      prev.lineIds.push(line.lineId);
    }
  }

  const isComplete = lineResults.length > 0 && openLineCount === 0;
  const knownSubtotalsByCurrency: CurrencySubtotal[] = Array.from(grouped.entries()).map(
    ([unit, entry]) => ({
      unit,
      exactAmount: entry.sum,
      lineIds: entry.lineIds,
      isCompleteDefinitiveTotal: false, // In P0 synthetic core, NEVER claim definitive real total
      labelFa: isComplete
        ? `جمع اقلام روشن مصنوعی (${unit}) — خروجی آزمایشی P0 (غیرفتوایی)`
        : `جمع جزئی اقلام روشن (${unit}) — کل تکلیف قطعی نیست (اقلام باز/ناقص موجود است)`,
    })
  );

  let caseCompleteness: CaseCompletenessStatus;
  if (lineResults.length === 0 || coveredWithAmount.length === 0) {
    caseCompleteness = 'blocked_or_out_of_coverage';
  } else if (openLineCount > 0) {
    caseCompleteness = 'partial_with_open_items';
  } else {
    caseCompleteness = 'all_lines_covered_synthetic';
  }

  const inputFingerprint = computeDeterministicFingerprint({
    engineVersion: P0_ENGINE_VERSION,
    packVersionsUsed,
    taqlidContext: request.taqlidContext,
    exchangeRates: request.exchangeRates ?? [],
    lines: request.lines,
  });

  return {
    snapshotId: metadata.snapshotId,
    caseId: request.caseId,
    version: metadata.version,
    createdAt: request.evaluatedAt,
    engineVersion: P0_ENGINE_VERSION,
    isSyntheticP0Output: true,
    isRealFatwa: false,
    status: 'active',
    supersedesSnapshotId: metadata.supersedesSnapshotId,
    inputFingerprint,
    packVersionsUsed,
    taqlidContext: request.taqlidContext,
    caseCompleteness,
    lines: lineResults,
    knownSubtotalsByCurrency,
    openLineCount,
    externalAuthorityLineCount,
    outOfCoverageLineCount,
    openAssumptionsFa: [
      'این خروجی حاصل نمونه فنی P0 با داده و قواعد کاملاً مصنوعی است و فتوا یا تأیید علمی نیست.',
      'روش و شاخص واقعی تورم، سیاست گردکردن نهایی و تخصیص منشأ مختلط هنوز تصویب نشده‌اند.',
      'مصالحه در نرم‌افزار انجام نمی‌شود و نیازمند مراجعه بیرونی به وکیل شرعی دارای حکم رسمی است.',
    ],
  };
}

/**
 * In-memory immutable SnapshotStore (P0-09 / A11).
 * Never silently overwrites prior snapshots: changing inputs or pack versions
 * supersedes the prior snapshot with an explicit Persian invalidation reason.
 */
export class SnapshotStore {
  private readonly snapshotsByCase = new Map<string, CalculationSnapshot[]>();

  public evaluateAndRecord(
    request: SyntheticEvaluationRequest,
    registry: SyntheticPackRegistry
  ): {
    readonly snapshot: CalculationSnapshot;
    readonly invalidatedPrevious?: CalculationSnapshot;
  } {
    const history = this.snapshotsByCase.get(request.caseId) ?? [];
    const previousActive = history.find((s) => s.status === 'active');
    const nextVersion = history.length + 1;
    const snapshotId = `${request.caseId}-snap-v${nextVersion}`;

    const fresh = immutableCopy(evaluateSyntheticCase(request, registry, {
      snapshotId,
      version: nextVersion,
      supersedesSnapshotId: previousActive?.snapshotId,
    }));

    let invalidatedPrevious: CalculationSnapshot | undefined;

    if (previousActive) {
      const reasons: string[] = [];
      if (
        JSON.stringify(previousActive.packVersionsUsed) !==
        JSON.stringify(fresh.packVersionsUsed)
      ) {
        reasons.push('تغییر نسخه بسته قواعد مؤثر');
      }
      if (previousActive.inputFingerprint !== fresh.inputFingerprint && reasons.length === 0) {
        reasons.push('تغییر داده‌های ورودی یا نرخ/زمینه پرونده');
      } else if (previousActive.inputFingerprint !== fresh.inputFingerprint && reasons.length > 0) {
        reasons.push('تغییر اثرگذار در ورودی یا نسخه');
      } else {
        reasons.push('بازمحاسبه صریح نسخه جدید');
      }

      const reasonText = `${reasons.join(' و ')}؛ نسخه قبلی (${previousActive.snapshotId}) برای حفظ سابقه منقضی و با ${fresh.snapshotId} جایگزین شد.`;

      invalidatedPrevious = immutableCopy({
        ...previousActive,
        status: 'superseded',
        supersededBySnapshotId: fresh.snapshotId,
        invalidationReasonFa: reasonText,
      });

      const updatedHistory = history.map((s) =>
        s.snapshotId === previousActive.snapshotId ? invalidatedPrevious! : s
      );
      updatedHistory.push(fresh);
      this.snapshotsByCase.set(request.caseId, updatedHistory);
    } else {
      this.snapshotsByCase.set(request.caseId, [...history, fresh]);
    }

    return {
      snapshot: fresh,
      invalidatedPrevious,
    };
  }

  public getHistory(caseId: string): readonly CalculationSnapshot[] {
    return [...(this.snapshotsByCase.get(caseId) ?? [])];
  }

  public getActiveSnapshot(caseId: string): CalculationSnapshot | undefined {
    return (this.snapshotsByCase.get(caseId) ?? []).find((s) => s.status === 'active');
  }
}

export function getSelectedMarjaCount(): number {
  const ids: readonly SelectedMarjaId[] = ['khamenei', 'sistani', 'khomeini', 'makarem'];
  return ids.length;
}
