import {
  ExactRational,
  type AssetLot,
  type SelectedMarjaId,
  type SyntheticEvaluationRequest,
  type SyntheticMarjaPack,
  estimatedAllowedFact,
  knownFact,
  parseMoneyInput,
  unknownFact,
} from '../core/index.js';
import type { SyntheticPackCatalogAdapter, SyntheticSampleTemplate } from './types.js';

function mustMoney(raw: string, unit: 'IRR' | 'TOMAN' | 'IQD' | 'USD' | 'EUR') {
  const parsed = parseMoneyInput(raw, unit);
  if (!parsed.ok) {
    throw new Error(`Invalid synthetic fixture money: ${parsed.messageFa}`);
  }
  return parsed.value;
}

const DEFAULT_SYNTHETIC_PACKS: readonly SyntheticMarjaPack[] = Object.freeze([
  {
    packId: 'SYNTH-PACK-KHAMENEI-P1A',
    marjaId: 'khamenei',
    packVersion: '0.1.0-synthetic',
    packKind: 'SYNTHETIC_P0_TEST_PACK',
    isRealFatwa: false,
    coverageStatus: 'covered_synthetic',
    supportedPeriodModes: ['single_annual'],
    rules: [
      {
        ruleId: 'SYNTH-KH-R01',
        topicId: 'SYNTH_TOPIC_SIMPLE_SHARE',
        titleFa: 'قاعده مصنوعی سهم ساده (آزمایشی — غیرفتوایی)',
        syntheticSourceRef: 'SYNTHETIC-DOC-P1A/KH-SIMPLE',
        isSyntheticTestRule: true,
        allowsEstimatedFacts: true,
        requiresExternalAuthorizedVakil: false,
      },
      {
        ruleId: 'SYNTH-KH-R02',
        topicId: 'SYNTH_TOPIC_EXTERNAL_SETTLEMENT',
        titleFa: 'قاعده مصنوعی برآورد مصالحه بیرونی (نیازمند وکیل شرعی)',
        syntheticSourceRef: 'SYNTHETIC-DOC-P1A/KH-SETTLEMENT',
        isSyntheticTestRule: true,
        allowsEstimatedFacts: true,
        requiresExternalAuthorizedVakil: true,
      },
      {
        ruleId: 'SYNTH-KH-R03',
        topicId: 'SYNTH_TOPIC_INSTALLMENT_WINDOW',
        titleFa: 'قاعده مصنوعی پنجره ۵ روزه اقساط پس از سرسال (آزمایشی)',
        syntheticSourceRef: 'SYNTHETIC-DOC-P1A/KH-INSTALLMENT-5D',
        isSyntheticTestRule: true,
        allowsEstimatedFacts: false,
        requiresExternalAuthorizedVakil: false,
      },
      {
        ruleId: 'SYNTH-KH-R04',
        topicId: 'SYNTH_TOPIC_MIXED_POOL',
        titleFa: 'قاعده مصنوعی کنترل منشأ مختلط (آزمایشی)',
        syntheticSourceRef: 'SYNTHETIC-DOC-P1A/KH-MIXED-POOL',
        isSyntheticTestRule: true,
        allowsEstimatedFacts: false,
        requiresExternalAuthorizedVakil: false,
      },
    ],
  },
  {
    packId: 'SYNTH-PACK-SISTANI-P1A',
    marjaId: 'sistani',
    packVersion: '0.1.0-synthetic',
    packKind: 'SYNTHETIC_P0_TEST_PACK',
    isRealFatwa: false,
    coverageStatus: 'covered_synthetic',
    supportedPeriodModes: ['single_annual'],
    rules: [
      {
        ruleId: 'SYNTH-SI-R01',
        topicId: 'SYNTH_TOPIC_SIMPLE_SHARE',
        titleFa: 'قاعده مصنوعی سهم ساده بسته سیستانی (آزمایشی — غیرفتوایی)',
        syntheticSourceRef: 'SYNTHETIC-DOC-P1A/SI-SIMPLE',
        isSyntheticTestRule: true,
        allowsEstimatedFacts: false,
        requiresExternalAuthorizedVakil: false,
      },
      {
        ruleId: 'SYNTH-SI-R04',
        topicId: 'SYNTH_TOPIC_MIXED_POOL',
        titleFa: 'قاعده مصنوعی منشأ مختلط بسته سیستانی (آزمایشی)',
        syntheticSourceRef: 'SYNTHETIC-DOC-P1A/SI-MIXED',
        isSyntheticTestRule: true,
        allowsEstimatedFacts: false,
        requiresExternalAuthorizedVakil: false,
      },
    ],
  },
  {
    packId: 'SYNTH-PACK-KHOMEINI-EMPTY-P1A',
    marjaId: 'khomeini',
    packVersion: '0.1.0-synthetic',
    packKind: 'SYNTHETIC_P0_TEST_PACK',
    isRealFatwa: false,
    coverageStatus: 'empty_not_covered',
    supportedPeriodModes: [],
    rules: [],
  },
  {
    packId: 'SYNTH-PACK-MAKAREM-P1A',
    marjaId: 'makarem',
    packVersion: '0.1.0-synthetic',
    packKind: 'SYNTHETIC_P0_TEST_PACK',
    isRealFatwa: false,
    coverageStatus: 'covered_synthetic',
    supportedPeriodModes: ['single_annual', 'dual_business_personal'],
    rules: [
      {
        ruleId: 'SYNTH-MK-R01',
        topicId: 'SYNTH_TOPIC_SIMPLE_SHARE',
        titleFa: 'قاعده مصنوعی سهم ساده بسته مکارم (آزمایشی — غیرفتوایی)',
        syntheticSourceRef: 'SYNTHETIC-DOC-P1A/MK-SIMPLE',
        isSyntheticTestRule: true,
        allowsEstimatedFacts: true,
        requiresExternalAuthorizedVakil: false,
      },
    ],
  },
]);

const SAMPLE_TEMPLATES: readonly SyntheticSampleTemplate[] = Object.freeze([
  {
    templateId: 'SYNTH-SAMPLE-MIXED-STATES',
    titleFa: 'نمونه مصنوعی ۱ — ترکیب معلوم، نامعلوم و نیازمند صاحب اختیار',
    summaryFa:
      'شامل یک ردیف معلوم (۱/۵)، یک ردیف با مبلغ نامعلوم (نتیجه جزئی)، یک برآورد مصالحه ۱/۱۰ بیرونی و دو جزء دارایی در دفتر.',
    buildRequest: ({ caseId, evaluatedAt }): SyntheticEvaluationRequest => ({
      caseId,
      evaluatedAt,
      taqlidContext: {
        primaryMarjaId: 'khamenei',
        effectiveDate: '2026-03-21',
        periodPolicy: {
          periodId: 'SYNTH-PERIOD-1405',
          periodMode: 'single_annual',
          calendarSystem: 'jalali',
          periodStartDate: '2025-03-21',
          periodEndDate: '2026-03-21',
        },
      },
      exchangeRates: [
        {
          rateId: 'SYNTH-FX-USD-IRR-01',
          version: '1.0.0-synthetic',
          fromUnit: 'USD',
          toUnit: 'IRR',
          rate: ExactRational.fromInteger(900000n),
          effectiveDate: '2026-03-21',
          source: 'SYNTHETIC-FIXTURE-RATE',
          basis: 'synthetic_manual',
        },
      ],
      lines: [
        {
          kind: 'synthetic_simple_share',
          lineId: 'SYNTH-L01',
          labelFa: 'موجودی مازاد آزمایشی پایان سال (داده معلوم)',
          rawAmount: '۱۲٬۵۰۰٬۰۰۰',
          unit: 'TOMAN',
          syntheticShareRatio: ExactRational.fromFraction(1n, 5n),
          subjectEligibleFact: knownFact(true, 'SYNTH-EVIDENCE-01'),
        },
        {
          kind: 'synthetic_simple_share',
          lineId: 'SYNTH-L02',
          labelFa: 'دارایی با ارزش نامعلوم (نمایش تفکیک موارد باز)',
          amountFact: unknownFact('قیمت روز این قلم مصنوعی هنوز مشخص نیست.'),
          syntheticShareRatio: ExactRational.fromFraction(1n, 5n),
          subjectEligibleFact: knownFact(true),
        },
        {
          kind: 'synthetic_external_settlement_estimate',
          lineId: 'SYNTH-L03',
          labelFa: 'برآورد مصنوعی مدت نامعلوم ۱/۱۰ (ارجاع بیرونی به وکیل)',
          scenarioKind: 'unknown_duration_synthetic_tenth',
          baseAmountFact: estimatedAllowedFact(
            mustMoney('30000000', 'TOMAN'),
            'مبلغ آزمایشی با تخمین مجاز برای آزمون برآورد ارجاع',
            'SYNTH-KH-R02'
          ),
          adjustmentFactorFact: knownFact(
            ExactRational.fromFraction(12n, 10n),
            'SYNTH-TEST-FACTOR-1.2'
          ),
        },
      ],
    }),
    buildInitialLots: (): readonly AssetLot[] => [
      {
        lotId: 'SYNTH-LOT-ACC1-A',
        accountId: 'SYNTH-ACC-MAIN',
        labelFa: 'موجودی حقوق آزمایشی (تخمیس‌نشده)',
        originStatus: 'un_khumsed',
        initialAmount: mustMoney('15000000', 'TOMAN'),
        remainingAmount: mustMoney('15000000', 'TOMAN'),
      },
      {
        lotId: 'SYNTH-LOT-ACC2-B',
        accountId: 'SYNTH-ACC-SAVINGS',
        labelFa: 'پس‌انداز آزمایشی دارای سابقه تخمیس',
        originStatus: 'khumsed',
        initialAmount: mustMoney('8000000', 'TOMAN'),
        remainingAmount: mustMoney('8000000', 'TOMAN'),
      },
    ],
  },
  {
    templateId: 'SYNTH-SAMPLE-1-120-AND-5D',
    titleFa: 'نمونه مصنوعی ۲ — مرز ۱/۱۲۰ و پنجره ۵ روزه اقساط',
    summaryFa:
      'آزمون سناریوی محدود ۱۲ قسط مساوی با ۱ قسط مشکوک (ارجاع بیرونی) در کنار پنجره ۵ روزه اقساط پس از سرسال.',
    buildRequest: ({ caseId, evaluatedAt }): SyntheticEvaluationRequest => ({
      caseId,
      evaluatedAt,
      taqlidContext: {
        primaryMarjaId: 'khamenei',
        effectiveDate: '2026-03-21',
        periodPolicy: {
          periodId: 'SYNTH-PERIOD-1405-B',
          periodMode: 'single_annual',
          calendarSystem: 'jalali',
          periodStartDate: '2025-03-21',
          periodEndDate: '2026-03-21',
        },
      },
      lines: [
        {
          kind: 'synthetic_external_settlement_estimate',
          lineId: 'SYNTH-L120',
          labelFa: 'خرید قسطی آزمایشی ۱۲ قسط مساوی (برآورد ۱/۱۲۰ جهت ارجاع)',
          scenarioKind: 'twelve_equal_installments_synthetic_1_120',
          baseAmountFact: knownFact(mustMoney('120000000', 'TOMAN'), 'SYNTH-LOAN-01'),
          adjustmentFactorFact: knownFact(
            ExactRational.fromFraction(15n, 10n),
            'SYNTH-FACTOR-1.5'
          ),
          installmentPlan: {
            totalInstallments: 12,
            areInstallmentsEqual: true,
            doubtfulInstallmentCount: 1,
          },
        },
        {
          kind: 'synthetic_installment_window_5d',
          lineId: 'SYNTH-L5D',
          labelFa: 'موجودی پایان سال و اقساط سررسید نزدیک سرسال (مرز ۵ روز)',
          yearEndBalance: mustMoney('25000000', 'TOMAN'),
          installments: [
            {
              installmentId: 'SYNTH-INST-DAY5',
              labelFa: 'قسط روز پنجم پس از سرسال (در بازه ۵ روزه)',
              dueDate: '2026-03-26',
              amount: mustMoney('4000000', 'TOMAN'),
            },
            {
              installmentId: 'SYNTH-INST-DAY6',
              labelFa: 'قسط روز ششم پس از سرسال (خارج از بازه ۵ روزه)',
              dueDate: '2026-03-27',
              amount: mustMoney('3000000', 'TOMAN'),
            },
          ],
        },
      ],
    }),
  },
  {
    templateId: 'SYNTH-SAMPLE-OUT-OF-COVERAGE',
    titleFa: 'نمونه مصنوعی ۳ — نبود پوشش بسته (بدون جایگزینی مرجع دیگر)',
    summaryFa:
      'مرجع با بسته مصنوعی خالی (`empty_not_covered`) برای آزمودن نمایش `out_of_pack_coverage` بدون عدد صفر یا قرض‌گرفتن حکم.',
    buildRequest: ({ caseId, evaluatedAt }): SyntheticEvaluationRequest => ({
      caseId,
      evaluatedAt,
      taqlidContext: {
        primaryMarjaId: 'khomeini',
        effectiveDate: '2026-03-21',
        periodPolicy: {
          periodId: 'SYNTH-PERIOD-OOC',
          periodMode: 'single_annual',
          calendarSystem: 'gregorian',
          periodStartDate: '2025-03-21',
          periodEndDate: '2026-03-21',
        },
      },
      lines: [
        {
          kind: 'synthetic_simple_share',
          lineId: 'SYNTH-L-OOC',
          labelFa: 'ردیف آزمایشی در مرجع فاقد بسته پوششی',
          rawAmount: '10000000',
          unit: 'IRR',
          syntheticShareRatio: ExactRational.fromFraction(1n, 5n),
          subjectEligibleFact: knownFact(true),
        },
      ],
    }),
  },
  {
    templateId: 'SYNTH-SAMPLE-MIXED-POOL',
    titleFa: 'نمونه مصنوعی ۴ — حساب مختلط و انتقال بین‌حسابی',
    summaryFa:
      'حساب دارای دو منشأ متفاوت (تخمیس‌شده و تخمیس‌نشده) بدون قاعده تخصیص صریح برای آزمودن منع فرض FIFO/نسبتی.',
    buildRequest: ({ caseId, evaluatedAt }): SyntheticEvaluationRequest => ({
      caseId,
      evaluatedAt,
      taqlidContext: {
        primaryMarjaId: 'sistani',
        effectiveDate: '2026-03-21',
        periodPolicy: {
          periodId: 'SYNTH-PERIOD-MIXED',
          periodMode: 'single_annual',
          calendarSystem: 'jalali',
          periodStartDate: '2025-03-21',
          periodEndDate: '2026-03-21',
        },
      },
      lines: [
        {
          kind: 'synthetic_mixed_pool',
          lineId: 'SYNTH-L-MIXED',
          labelFa: 'برداشت آزمایشی از حساب با منشأ مختلط بدون قاعده',
          accountId: 'SYNTH-ACC-MIXED',
          distinctOrigins: ['khumsed', 'un_khumsed'],
        },
      ],
    }),
    buildInitialLots: (): readonly AssetLot[] => [
      {
        lotId: 'SYNTH-LOT-MX1',
        accountId: 'SYNTH-ACC-MIXED',
        labelFa: 'بخش تخمیس‌شده حساب مختلط',
        originStatus: 'khumsed',
        initialAmount: mustMoney('10000000', 'TOMAN'),
        remainingAmount: mustMoney('10000000', 'TOMAN'),
      },
      {
        lotId: 'SYNTH-LOT-MX2',
        accountId: 'SYNTH-ACC-MIXED',
        labelFa: 'بخش تخمیس‌نشده حساب مختلط',
        originStatus: 'un_khumsed',
        initialAmount: mustMoney('12000000', 'TOMAN'),
        remainingAmount: mustMoney('12000000', 'TOMAN'),
      },
    ],
  },
]);

export function createSyntheticPackCatalogAdapter(): SyntheticPackCatalogAdapter {
  return {
    getDefaultSyntheticPacks(): readonly SyntheticMarjaPack[] {
      return DEFAULT_SYNTHETIC_PACKS;
    },
    getEmptySyntheticPack(marjaId: SelectedMarjaId): SyntheticMarjaPack {
      return {
        packId: `SYNTH-PACK-${marjaId.toUpperCase()}-EMPTY`,
        marjaId,
        packVersion: '0.1.0-synthetic-empty',
        packKind: 'SYNTHETIC_P0_TEST_PACK',
        isRealFatwa: false,
        coverageStatus: 'empty_not_covered',
        supportedPeriodModes: [],
        rules: [],
      };
    },
    getSampleTemplates(): readonly SyntheticSampleTemplate[] {
      return SAMPLE_TEMPLATES;
    },
  };
}
