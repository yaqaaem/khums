/**
 * P0-02: Explicit currency units, fixed TOMAN/IRR denomination scale,
 * directional exchange rates, and safe same-unit summation.
 */

import { ExactRational } from './exact-rational.js';

export type CurrencyUnit = 'IRR' | 'TOMAN' | 'IQD' | 'USD' | 'EUR';

export const SUPPORTED_CURRENCY_UNITS: readonly CurrencyUnit[] = [
  'IRR',
  'TOMAN',
  'IQD',
  'USD',
  'EUR',
] as const;

export const CURRENCY_METADATA: Readonly<
  Record<
    CurrencyUnit,
    {
      readonly labelFa: string;
      readonly isIso4217: boolean;
      readonly noteFa?: string;
    }
  >
> = {
  IRR: { labelFa: 'ریال ایران', isIso4217: true },
  TOMAN: {
    labelFa: 'تومان',
    isIso4217: false,
    noteFa: 'واحد نمایشی/محلی غیر-ISO با ضریب ثابت ۱۰ ریال در قرارداد فعلی',
  },
  IQD: { labelFa: 'دینار عراق', isIso4217: true },
  USD: { labelFa: 'دلار آمریکا', isIso4217: true },
  EUR: { labelFa: 'یورو', isIso4217: true },
};

export interface MoneyAmount {
  readonly amount: ExactRational;
  readonly unit: CurrencyUnit;
  readonly rawInput?: string;
  readonly normalizedInput?: string;
}

export type ParseMoneyResult =
  | { readonly ok: true; readonly value: MoneyAmount }
  | {
      readonly ok: false;
      readonly code:
        | 'MISSING_AMOUNT'
        | 'MISSING_UNIT'
        | 'UNSUPPORTED_UNIT'
        | 'INVALID_AMOUNT';
      readonly rawInput?: string;
      readonly messageFa: string;
    };

export interface FixedDenominationScale {
  readonly scaleId: string;
  readonly version: string;
  readonly fromUnit: CurrencyUnit;
  readonly toUnit: CurrencyUnit;
  /** Number of toUnit per 1 fromUnit */
  readonly factor: ExactRational;
}

export const FIXED_TOMAN_TO_IRR_SCALE: FixedDenominationScale = {
  scaleId: 'FIXED-SCALE-TOMAN-IRR',
  version: '1.0.0-p0',
  fromUnit: 'TOMAN',
  toUnit: 'IRR',
  factor: ExactRational.fromInteger(10n),
};

export const FIXED_IRR_TO_TOMAN_SCALE: FixedDenominationScale = {
  scaleId: 'FIXED-SCALE-IRR-TOMAN',
  version: '1.0.0-p0',
  fromUnit: 'IRR',
  toUnit: 'TOMAN',
  factor: ExactRational.fromFraction(1n, 10n),
};

export interface ExchangeRateRecord {
  readonly rateId: string;
  readonly version: string;
  readonly fromUnit: CurrencyUnit;
  readonly toUnit: CurrencyUnit;
  /** Directional rate: 1 fromUnit = rate toUnit (must be strictly > 0) */
  readonly rate: ExactRational;
  readonly effectiveDate: string;
  readonly source: string;
  readonly basis: 'bid' | 'ask' | 'mid' | 'synthetic_manual';
}

export type MoneyConversionResult =
  | {
      readonly ok: true;
      readonly value: MoneyAmount;
      readonly mechanism: 'identity' | 'fixed_denomination_scale' | 'exchange_rate';
      readonly referenceId: string;
      readonly referenceVersion: string;
    }
  | {
      readonly ok: false;
      readonly code: 'MISSING_EXCHANGE_RATE' | 'INVALID_EXCHANGE_RATE';
      readonly preservedOriginal: MoneyAmount;
      readonly targetUnit: CurrencyUnit;
      readonly messageFa: string;
    };

export type SumMoneyResult =
  | {
      readonly ok: true;
      readonly total: MoneyAmount;
      readonly itemCount: number;
    }
  | {
      readonly ok: false;
      readonly code: 'EMPTY_COLLECTION' | 'CURRENCY_MISMATCH_NO_RATE';
      readonly preservedItems: readonly MoneyAmount[];
      readonly unitsFound: readonly CurrencyUnit[];
      readonly messageFa: string;
    };

export function isSupportedCurrencyUnit(unit: string): unit is CurrencyUnit {
  return (SUPPORTED_CURRENCY_UNITS as readonly string[]).includes(unit);
}

/**
 * Parses raw numeric string + explicit currency unit.
 * Never coerces missing unit or empty amount into zero.
 */
export function parseMoneyInput(
  rawAmount: string | null | undefined,
  unit: string | null | undefined
): ParseMoneyResult {
  if (rawAmount === null || rawAmount === undefined || rawAmount.trim() === '') {
    return {
      ok: false,
      code: 'MISSING_AMOUNT',
      rawInput: rawAmount ?? undefined,
      messageFa: 'مبلغ وارد نشده است؛ مقدار نامعلوم به صفر تبدیل نمی‌شود.',
    };
  }

  if (unit === null || unit === undefined || unit.trim() === '') {
    return {
      ok: false,
      code: 'MISSING_UNIT',
      rawInput: rawAmount,
      messageFa: 'واحد پول مشخص نشده است؛ مبلغ فاقد واحد قابل محاسبه یا جمع نیست.',
    };
  }

  const normalizedUnit = unit.trim().toUpperCase();
  if (!isSupportedCurrencyUnit(normalizedUnit)) {
    return {
      ok: false,
      code: 'UNSUPPORTED_UNIT',
      rawInput: rawAmount,
      messageFa: `واحد پول «${unit}» در فهرست واحدهای مجاز پروژه نیست.`,
    };
  }

  const parsed = ExactRational.parse(rawAmount);
  if (!parsed.ok) {
    return {
      ok: false,
      code: 'INVALID_AMOUNT',
      rawInput: rawAmount,
      messageFa: parsed.messageFa,
    };
  }

  return {
    ok: true,
    value: {
      amount: parsed.value,
      unit: normalizedUnit,
      rawInput: parsed.rawInput,
      normalizedInput: parsed.normalizedInput,
    },
  };
}

export function createMoney(
  amount: ExactRational,
  unit: CurrencyUnit,
  rawInput?: string
): MoneyAmount {
  return { amount, unit, rawInput };
}

/**
 * Converts a MoneyAmount to targetUnit using:
 * 1) identity if same unit,
 * 2) fixed TOMAN <-> IRR denomination scale (distinct from floating FX),
 * 3) an explicitly supplied directional ExchangeRateRecord.
 *
 * Without a valid rate/scale, conversion halts and preserves the original amount.
 */
export function convertMoney(
  money: MoneyAmount,
  targetUnit: CurrencyUnit,
  exchangeRates: readonly ExchangeRateRecord[] = []
): MoneyConversionResult {
  if (money.unit === targetUnit) {
    return {
      ok: true,
      value: money,
      mechanism: 'identity',
      referenceId: 'IDENTITY',
      referenceVersion: '1.0.0',
    };
  }

  if (money.unit === 'TOMAN' && targetUnit === 'IRR') {
    return {
      ok: true,
      value: {
        amount: money.amount.mul(FIXED_TOMAN_TO_IRR_SCALE.factor),
        unit: 'IRR',
        rawInput: money.rawInput,
      },
      mechanism: 'fixed_denomination_scale',
      referenceId: FIXED_TOMAN_TO_IRR_SCALE.scaleId,
      referenceVersion: FIXED_TOMAN_TO_IRR_SCALE.version,
    };
  }

  if (money.unit === 'IRR' && targetUnit === 'TOMAN') {
    return {
      ok: true,
      value: {
        amount: money.amount.mul(FIXED_IRR_TO_TOMAN_SCALE.factor),
        unit: 'TOMAN',
        rawInput: money.rawInput,
      },
      mechanism: 'fixed_denomination_scale',
      referenceId: FIXED_IRR_TO_TOMAN_SCALE.scaleId,
      referenceVersion: FIXED_IRR_TO_TOMAN_SCALE.version,
    };
  }

  const matchingRate = exchangeRates.find(
    (r) => r.fromUnit === money.unit && r.toUnit === targetUnit
  );

  if (!matchingRate) {
    return {
      ok: false,
      code: 'MISSING_EXCHANGE_RATE',
      preservedOriginal: money,
      targetUnit,
      messageFa: `نرخ تبدیل جهت‌دار معتبر از ${money.unit} به ${targetUnit} موجود نیست؛ مبلغ اصلی محفوظ ماند.`,
    };
  }

  if (!matchingRate.rate.isPositive()) {
    return {
      ok: false,
      code: 'INVALID_EXCHANGE_RATE',
      preservedOriginal: money,
      targetUnit,
      messageFa: `نرخ تبدیل ${matchingRate.rateId} مثبت و معتبر نیست؛ تبدیل متوقف شد.`,
    };
  }

  return {
    ok: true,
    value: {
      amount: money.amount.mul(matchingRate.rate),
      unit: targetUnit,
      rawInput: money.rawInput,
    },
    mechanism: 'exchange_rate',
    referenceId: matchingRate.rateId,
    referenceVersion: matchingRate.version,
  };
}

/**
 * Sums amounts strictly when all share the same currency unit (or optionally
 * when converted to a target unit using valid explicit scales/rates).
 * Never silently mixes different units.
 */
export function sumMoneyAmounts(
  items: readonly MoneyAmount[],
  options?: {
    readonly targetUnit?: CurrencyUnit;
    readonly exchangeRates?: readonly ExchangeRateRecord[];
  }
): SumMoneyResult {
  if (items.length === 0) {
    return {
      ok: false,
      code: 'EMPTY_COLLECTION',
      preservedItems: items,
      unitsFound: [],
      messageFa: 'هیچ قلم پولی برای جمع وجود ندارد.',
    };
  }

  const distinctUnits = Array.from(new Set(items.map((i) => i.unit)));
  const targetUnit = options?.targetUnit ?? (distinctUnits.length === 1 ? distinctUnits[0] : undefined);

  if (!targetUnit) {
    return {
      ok: false,
      code: 'CURRENCY_MISMATCH_NO_RATE',
      preservedItems: items,
      unitsFound: distinctUnits,
      messageFa: `اقلام دارای واحدهای متفاوت (${distinctUnits.join('، ')}) بدون نرخ یا واحد مقصد معتبر قابل جمع نیستند؛ مبالغ اصلی محفوظ ماندند.`,
    };
  }

  let acc = ExactRational.ZERO;
  for (const item of items) {
    const converted = convertMoney(item, targetUnit, options?.exchangeRates ?? []);
    if (!converted.ok) {
      return {
        ok: false,
        code: 'CURRENCY_MISMATCH_NO_RATE',
        preservedItems: items,
        unitsFound: distinctUnits,
        messageFa: converted.messageFa,
      };
    }
    acc = acc.add(converted.value.amount);
  }

  return {
    ok: true,
    total: { amount: acc, unit: targetUnit },
    itemCount: items.length,
  };
}
