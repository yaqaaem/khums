/**
 * P0-01: Four selected maraji model, period policy, packSet context,
 * and strict no-fallback coverage lookup.
 *
 * All packs in P0 are explicitly marked SYNTHETIC_P0_TEST_PACK and NEVER
 * represent approved religious rulings (fatwas).
 */

import { immutableCopy } from './immutable.js';

export type SelectedMarjaId = 'khamenei' | 'sistani' | 'khomeini' | 'makarem';

export interface SelectedMarjaProfile {
  readonly marjaId: SelectedMarjaId;
  readonly displayNameFa: string;
  readonly scientificPackApproved: false;
}

export const SELECTED_MARAJI: Readonly<Record<SelectedMarjaId, SelectedMarjaProfile>> =
  immutableCopy({
    khamenei: {
      marjaId: 'khamenei',
      displayNameFa: 'سید علی حسینی خامنه‌ای',
      scientificPackApproved: false,
    },
    sistani: {
      marjaId: 'sistani',
      displayNameFa: 'سید علی حسینی سیستانی',
      scientificPackApproved: false,
    },
    khomeini: {
      marjaId: 'khomeini',
      displayNameFa: 'سید روح‌الله موسوی خمینی',
      scientificPackApproved: false,
    },
    makarem: {
      marjaId: 'makarem',
      displayNameFa: 'ناصر مکارم شیرازی',
      scientificPackApproved: false,
    },
  });

export const SELECTED_MARAJI_IDS: readonly SelectedMarjaId[] = Object.freeze([
  'khamenei',
  'sistani',
  'khomeini',
  'makarem',
] as const);

export function isSelectedMarjaId(value: unknown): value is SelectedMarjaId {
  return (
    typeof value === 'string' &&
    (SELECTED_MARAJI_IDS as readonly string[]).includes(value)
  );
}

export type PeriodMode =
  | 'single_annual'
  | 'per_income_anniversary'
  | 'dual_business_personal'
  | 'unestablished';

export type CalendarSystem = 'jalali' | 'hijri_lunar' | 'gregorian';

export interface PeriodPolicy {
  readonly periodId: string;
  readonly periodMode: PeriodMode;
  readonly calendarSystem: CalendarSystem;
  /** ISO calendar date YYYY-MM-DD (used for deterministic P0 synthetic date checks) */
  readonly periodStartDate: string;
  /** ISO calendar date YYYY-MM-DD representing synthetic khums year-end */
  readonly periodEndDate: string;
}

export interface TaqlidContext {
  readonly primaryMarjaId: SelectedMarjaId;
  readonly baqaPermissionMarjaId?: SelectedMarjaId;
  readonly precautionFallbackMarjaId?: SelectedMarjaId;
  readonly effectiveDate: string;
  readonly periodPolicy: PeriodPolicy;
}

export type SyntheticTopicId =
  | 'SYNTH_TOPIC_SIMPLE_SHARE'
  | 'SYNTH_TOPIC_EXTERNAL_SETTLEMENT'
  | 'SYNTH_TOPIC_INSTALLMENT_WINDOW'
  | 'SYNTH_TOPIC_MIXED_POOL';

export interface SyntheticRuleDefinition {
  readonly ruleId: string;
  readonly topicId: SyntheticTopicId;
  readonly titleFa: string;
  readonly syntheticSourceRef: string;
  /** Explicit reminder that this is a synthetic P0 rule, never a real fatwa */
  readonly isSyntheticTestRule: true;
  readonly allowsEstimatedFacts: boolean;
  readonly requiresExternalAuthorizedVakil: boolean;
}

export interface SyntheticMarjaPack {
  readonly packId: string;
  readonly marjaId: SelectedMarjaId;
  readonly packVersion: string;
  readonly packKind: 'SYNTHETIC_P0_TEST_PACK';
  readonly isRealFatwa: false;
  readonly coverageStatus: 'covered_synthetic' | 'empty_not_covered';
  readonly supportedPeriodModes: readonly PeriodMode[];
  readonly rules: readonly SyntheticRuleDefinition[];
}

export interface PackResolutionResult {
  readonly ok: true;
  readonly pack: SyntheticMarjaPack;
  readonly rule: SyntheticRuleDefinition;
}

export interface PackOutOfCoverageResult {
  readonly ok: false;
  readonly code:
    | 'UNSUPPORTED_MARJA'
    | 'PACK_NOT_REGISTERED'
    | 'PACK_COVERAGE_EMPTY'
    | 'PERIOD_MODE_NOT_COVERED'
    | 'TOPIC_NOT_COVERED';
  readonly marjaId: SelectedMarjaId | string;
  readonly packId?: string;
  readonly packVersion?: string;
  readonly messageFa: string;
}

export class SyntheticPackRegistry {
  private readonly packs = new Map<SelectedMarjaId, SyntheticMarjaPack>();

  public constructor(initialPacks: readonly SyntheticMarjaPack[] = []) {
    if (!Array.isArray(initialPacks)) {
      throw new TypeError('initialPacks must be an array of SyntheticMarjaPack.');
    }
    for (const pack of initialPacks) {
      this.register(pack);
    }
  }

  public register(pack: SyntheticMarjaPack): void {
    if (typeof pack !== 'object' || pack === null || Array.isArray(pack)) {
      throw new TypeError('SyntheticMarjaPack must be a non-null object.');
    }
    if (pack.packKind !== 'SYNTHETIC_P0_TEST_PACK' || pack.isRealFatwa !== false) {
      throw new Error('P0 registry accepts only explicitly marked SYNTHETIC_P0_TEST_PACK packs.');
    }
    if (!isSelectedMarjaId(pack.marjaId)) {
      throw new RangeError(`Unsupported marjaId in synthetic pack: ${String(pack.marjaId)}`);
    }
    if (typeof pack.packId !== 'string' || pack.packId.trim().length === 0) {
      throw new TypeError('SyntheticMarjaPack.packId must be a non-empty string.');
    }
    if (typeof pack.packVersion !== 'string' || pack.packVersion.trim().length === 0) {
      throw new TypeError('SyntheticMarjaPack.packVersion must be a non-empty string.');
    }
    if (
      pack.coverageStatus !== 'covered_synthetic' &&
      pack.coverageStatus !== 'empty_not_covered'
    ) {
      throw new RangeError(`Invalid pack coverageStatus: ${String(pack.coverageStatus)}`);
    }
    if (!Array.isArray(pack.supportedPeriodModes) || !Array.isArray(pack.rules)) {
      throw new TypeError('SyntheticMarjaPack.supportedPeriodModes and rules must be arrays.');
    }
    for (const rule of pack.rules) {
      if (
        typeof rule !== 'object' ||
        rule === null ||
        rule.isSyntheticTestRule !== true ||
        typeof rule.ruleId !== 'string' ||
        rule.ruleId.trim().length === 0 ||
        typeof rule.syntheticSourceRef !== 'string' ||
        rule.syntheticSourceRef.trim().length === 0
      ) {
        throw new Error('Every rule in a P0 synthetic pack must explicitly set isSyntheticTestRule: true and non-empty ruleId/syntheticSourceRef.');
      }
    }
    this.packs.set(pack.marjaId, immutableCopy(pack));
  }

  public getPackForMarja(marjaId: SelectedMarjaId): SyntheticMarjaPack | undefined {
    if (!isSelectedMarjaId(marjaId)) {
      return undefined;
    }
    return this.packs.get(marjaId);
  }

  /**
   * Strict lookup for the exact selected primaryMarjaId.
   * NEVER falls back to another marja's pack and NEVER produces zero obligation.
   */
  public resolveSyntheticRule(
    context: TaqlidContext,
    topicId: SyntheticTopicId
  ): PackResolutionResult | PackOutOfCoverageResult {
    if (
      typeof context !== 'object' ||
      context === null ||
      !isSelectedMarjaId(context.primaryMarjaId)
    ) {
      return {
        ok: false,
        code: 'UNSUPPORTED_MARJA',
        marjaId: String((context as { readonly primaryMarjaId?: unknown } | null)?.primaryMarjaId ?? ''),
        messageFa:
          'شناسه مرجع منتخب در فهرست چهار مرجع پروژه معتبر نیست؛ جایگزینی با بسته مرجع دیگر یا مبلغ صفر ممنوع است.',
      };
    }

    const pack = this.packs.get(context.primaryMarjaId);
    const marjaName = SELECTED_MARAJI[context.primaryMarjaId].displayNameFa;

    if (!pack) {
      return {
        ok: false,
        code: 'PACK_NOT_REGISTERED',
        marjaId: context.primaryMarjaId,
        messageFa: `بسته‌ای برای مرجع منتخب (${marjaName}) ثبت نشده است؛ جایگزینی با بسته مرجع دیگر یا مبلغ صفر ممنوع است.`,
      };
    }

    if (pack.coverageStatus === 'empty_not_covered') {
      return {
        ok: false,
        code: 'PACK_COVERAGE_EMPTY',
        marjaId: context.primaryMarjaId,
        packId: pack.packId,
        packVersion: pack.packVersion,
        messageFa: `بسته مرجع منتخب (${marjaName}) در وضعیت پوشش خالی قرار دارد؛ نتیجه خارج از پوشش است و بسته مرجع دیگر جایگزین نمی‌شود.`,
      };
    }

    const periodMode = context.periodPolicy?.periodMode;
    if (typeof periodMode !== 'string' || !pack.supportedPeriodModes.includes(periodMode)) {
      return {
        ok: false,
        code: 'PERIOD_MODE_NOT_COVERED',
        marjaId: context.primaryMarjaId,
        packId: pack.packId,
        packVersion: pack.packVersion,
        messageFa: `حالت دوره «${String(periodMode ?? '')}» در بسته مصنوعی ${pack.packId} پوشش ندارد.`,
      };
    }

    const rule = pack.rules.find((r) => r.topicId === topicId);
    if (!rule) {
      return {
        ok: false,
        code: 'TOPIC_NOT_COVERED',
        marjaId: context.primaryMarjaId,
        packId: pack.packId,
        packVersion: pack.packVersion,
        messageFa: `موضوع «${topicId}» در بسته مصنوعی ${pack.packId} پوشش ندارد؛ نتیجه خارج از پوشش است.`,
      };
    }

    return { ok: true, pack, rule };
  }
}

/**
 * Default P0 synthetic packs:
 * - Provides an explicitly synthetic test pack for ONE marja when tests need
 *   covered synthetic rules, while keeping the other 3 selected maraji in
 *   explicit `empty_not_covered` state (matching A06).
 * - Callers/tests can also construct custom registries with any marja empty or covered.
 */
export function createDefaultSyntheticPacks(): readonly SyntheticMarjaPack[] {
  const syntheticDemoRules: readonly SyntheticRuleDefinition[] = [
    {
      ruleId: 'SYNTH-RULE-SHARE-01',
      topicId: 'SYNTH_TOPIC_SIMPLE_SHARE',
      titleFa: 'قاعده مصنوعی نسبت ساده (صرفاً آزمون فنی P0)',
      syntheticSourceRef: 'SYNTH-FIXTURE-P0/SIMPLE-SHARE/v1',
      isSyntheticTestRule: true,
      allowsEstimatedFacts: false,
      requiresExternalAuthorizedVakil: false,
    },
    {
      ruleId: 'SYNTH-RULE-SETTLEMENT-EST-01',
      topicId: 'SYNTH_TOPIC_EXTERNAL_SETTLEMENT',
      titleFa: 'قاعده مصنوعی برآورد نیازمند مصالحه بیرونی (صرفاً آزمون فنی P0)',
      syntheticSourceRef: 'SYNTH-FIXTURE-P0/EXTERNAL-SETTLEMENT/v1',
      isSyntheticTestRule: true,
      allowsEstimatedFacts: false,
      requiresExternalAuthorizedVakil: true,
    },
    {
      ruleId: 'SYNTH-RULE-INSTALLMENT-5D-01',
      topicId: 'SYNTH_TOPIC_INSTALLMENT_WINDOW',
      titleFa: 'قاعده مصنوعی مرز زمانی ۵ روز پس از سرسال (صرفاً آزمون فنی P0؛ غیرمنتسب به فتوا)',
      syntheticSourceRef: 'SYNTH-FIXTURE-P0/INSTALLMENT-5D/v1',
      isSyntheticTestRule: true,
      allowsEstimatedFacts: false,
      requiresExternalAuthorizedVakil: false,
    },
    {
      ruleId: 'SYNTH-RULE-MIXED-POOL-01',
      topicId: 'SYNTH_TOPIC_MIXED_POOL',
      titleFa: 'قاعده مصنوعی تشخیص موجودی مختلط بدون قاعده تخصیص',
      syntheticSourceRef: 'SYNTH-FIXTURE-P0/MIXED-POOL/v1',
      isSyntheticTestRule: true,
      allowsEstimatedFacts: false,
      requiresExternalAuthorizedVakil: true,
    },
  ];

  return [
    {
      packId: 'SYNTH-PACK-KHAMENEI-P0',
      marjaId: 'khamenei',
      packVersion: '0.1.0-synthetic-p0',
      packKind: 'SYNTHETIC_P0_TEST_PACK',
      isRealFatwa: false,
      coverageStatus: 'covered_synthetic',
      supportedPeriodModes: ['single_annual'],
      rules: syntheticDemoRules,
    },
    {
      packId: 'SYNTH-PACK-SISTANI-P0-EMPTY',
      marjaId: 'sistani',
      packVersion: '0.0.0-empty-p0',
      packKind: 'SYNTHETIC_P0_TEST_PACK',
      isRealFatwa: false,
      coverageStatus: 'empty_not_covered',
      supportedPeriodModes: [],
      rules: [],
    },
    {
      packId: 'SYNTH-PACK-KHOMEINI-P0-EMPTY',
      marjaId: 'khomeini',
      packVersion: '0.0.0-empty-p0',
      packKind: 'SYNTHETIC_P0_TEST_PACK',
      isRealFatwa: false,
      coverageStatus: 'empty_not_covered',
      supportedPeriodModes: [],
      rules: [],
    },
    {
      packId: 'SYNTH-PACK-MAKAREM-P0-EMPTY',
      marjaId: 'makarem',
      packVersion: '0.0.0-empty-p0',
      packKind: 'SYNTHETIC_P0_TEST_PACK',
      isRealFatwa: false,
      coverageStatus: 'empty_not_covered',
      supportedPeriodModes: [],
      rules: [],
    },
  ];
}
