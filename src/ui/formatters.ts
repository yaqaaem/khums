import {
  CURRENCY_METADATA,
  SELECTED_MARAJI,
  type CalendarSystem,
  type CaseCompletenessStatus,
  type CurrencyUnit,
  type FactValue,
  type LotOriginStatus,
  type MoneyAmount,
  type PeriodMode,
  type ResolutionStatus,
  type SelectedMarjaId,
} from '../core/index.js';

export const PERIOD_MODE_LABELS_FA: Readonly<Record<PeriodMode, string>> = {
  single_annual: 'سال خمسی واحد (single_annual)',
  per_income_anniversary: 'سال جداگانه هر درآمد (per_income_anniversary)',
  dual_business_personal: 'دوره دوگانه کسب‌وکار و شخصی (dual_business_personal)',
  unestablished: 'تثبیت‌نشده (unestablished)',
};

export const CALENDAR_SYSTEM_LABELS_FA: Readonly<Record<CalendarSystem, string>> = {
  jalali: 'هجری شمسی (نمایشی روی ISO مبنا)',
  hijri_lunar: 'هجری قمری (نمایشی — تطبیق هلال باز)',
  gregorian: 'میلادی (ISO مبنا)',
};

export const LOT_ORIGIN_LABELS_FA: Readonly<Record<LotOriginStatus, string>> = {
  khumsed: 'تخمیس‌شده (khumsed)',
  un_khumsed: 'تخمیس‌نشده (un_khumsed)',
  exempt_synthetic: 'معاف مصنوعی (exempt_synthetic)',
  mixed_unknown: 'مختلط / نامعلوم (mixed_unknown)',
};

export const RESOLUTION_STATUS_META: Readonly<
  Record<
    ResolutionStatus,
    { readonly labelFa: string; readonly tone: 'emerald' | 'amber' | 'rose' | 'indigo' | 'slate' }
  >
> = {
  covered: { labelFa: 'دارای پوشش مصنوعی', tone: 'emerald' },
  conditional: { labelFa: 'مشروط', tone: 'amber' },
  incomplete_user_data: { labelFa: 'داده ناقص / نامعلوم', tone: 'amber' },
  out_of_pack_coverage: { labelFa: 'خارج از پوشش بسته مرجع', tone: 'rose' },
  requires_human_authority: { labelFa: 'نیازمند صاحب اختیار (وکیل شرعی)', tone: 'indigo' },
  rule_conflict_or_suspended: { labelFa: 'تعارض یا تعلیق قاعده', tone: 'rose' },
};

export const COMPLETENESS_STATUS_META: Readonly<
  Record<
    CaseCompletenessStatus,
    { readonly labelFa: string; readonly descriptionFa: string; readonly tone: 'emerald' | 'amber' | 'rose' }
  >
> = {
  all_lines_covered_synthetic: {
    labelFa: 'تمام ردیف‌ها دارای پوشش مصنوعی',
    descriptionFa:
      'تمام ردیف‌های این پرونده آزمایشی در بسته مصنوعی پوشش دارند (این خروجی همچنان غیرفتوایی است).',
    tone: 'emerald',
  },
  partial_with_open_items: {
    labelFa: 'نتیجه جزئی همراه با موارد باز',
    descriptionFa:
      'جمع جزئی فقط مربوط به ردیف‌های معلوم دارای پوشش است و کل تکلیف قطعی محسوب نمی‌شود.',
    tone: 'amber',
  },
  blocked_or_out_of_coverage: {
    labelFa: 'متوقف یا فاقد پوشش بسته',
    descriptionFa:
      'هیچ ردیف پوشیده‌شده‌ای برای جمع جزئی وجود ندارد؛ موارد خارج از پوشش، نامعلوم یا نیازمند صاحب اختیار را بررسی کنید.',
    tone: 'rose',
  },
};

export function formatMarjaNameFa(marjaId: SelectedMarjaId): string {
  return SELECTED_MARAJI[marjaId].displayNameFa;
}

export function formatCurrencyUnitFa(unit: CurrencyUnit): string {
  return `${CURRENCY_METADATA[unit].labelFa} (${unit})`;
}

export function formatMoneyExactFa(money: MoneyAmount): string {
  const exact = money.amount.toExactDisplayString();
  return `${exact} ${CURRENCY_METADATA[money.unit].labelFa} (${money.unit})`;
}

export function formatFactSummaryFa<T>(
  fact: FactValue<T>,
  formatValue: (val: T) => string
): string {
  if (fact.status === 'known') {
    return `معلوم: ${formatValue(fact.value)}`;
  }
  if (fact.status === 'estimated_allowed') {
    return `تخمین مجاز: ${formatValue(fact.value)} — مبنا: ${fact.basisNoteFa}`;
  }
  return `نامعلوم (مساوی صفر/خیر نیست): ${fact.reasonFa}`;
}

export function toneClasses(
  tone: 'emerald' | 'amber' | 'rose' | 'indigo' | 'slate'
): string {
  switch (tone) {
    case 'emerald':
      return 'bg-emerald-50 text-emerald-950 border-emerald-200';
    case 'amber':
      return 'bg-amber-50 text-amber-950 border-amber-300';
    case 'rose':
      return 'bg-rose-50 text-rose-950 border-rose-300';
    case 'indigo':
      return 'bg-indigo-50 text-indigo-950 border-indigo-200';
    default:
      return 'bg-stone-100 text-slate-900 border-stone-200';
  }
}
