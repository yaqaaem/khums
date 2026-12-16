/**
 * P0-03: Epistemic fact representation (known / estimated_allowed / unknown).
 *
 * Unknown or empty values are NEVER silently converted to 0 or false.
 */

export type FactStatus = 'known' | 'estimated_allowed' | 'unknown';

export interface KnownFact<T> {
  readonly status: 'known';
  readonly value: T;
  readonly evidenceRef?: string;
}

export interface EstimatedAllowedFact<T> {
  readonly status: 'estimated_allowed';
  readonly value: T;
  readonly basisNoteFa: string;
  readonly ruleAllowingEstimateRef: string;
}

export interface UnknownFact {
  readonly status: 'unknown';
  readonly reasonFa: string;
}

export type FactValue<T> = KnownFact<T> | EstimatedAllowedFact<T> | UnknownFact;

export function knownFact<T>(value: T, evidenceRef?: string): KnownFact<T> {
  return { status: 'known', value, evidenceRef };
}

export function estimatedAllowedFact<T>(
  value: T,
  basisNoteFa: string,
  ruleAllowingEstimateRef: string
): EstimatedAllowedFact<T> {
  return {
    status: 'estimated_allowed',
    value,
    basisNoteFa,
    ruleAllowingEstimateRef,
  };
}

export function unknownFact(reasonFa = 'داده نامعلوم است.'): UnknownFact {
  return { status: 'unknown', reasonFa };
}

export function isKnownFact<T>(fact: FactValue<T>): fact is KnownFact<T> {
  return (
    typeof fact === 'object' &&
    fact !== null &&
    fact.status === 'known' &&
    'value' in fact &&
    fact.value !== undefined &&
    fact.value !== null
  );
}

export function isEstimatedAllowedFact<T>(
  fact: FactValue<T>
): fact is EstimatedAllowedFact<T> {
  return (
    typeof fact === 'object' &&
    fact !== null &&
    fact.status === 'estimated_allowed' &&
    'value' in fact &&
    fact.value !== undefined &&
    fact.value !== null &&
    typeof fact.basisNoteFa === 'string' &&
    fact.basisNoteFa.trim().length > 0 &&
    typeof fact.ruleAllowingEstimateRef === 'string' &&
    fact.ruleAllowingEstimateRef.trim().length > 0
  );
}

export function isUnknownFact<T>(fact: FactValue<T>): fact is UnknownFact {
  return typeof fact === 'object' && fact !== null && fact.status === 'unknown';
}

/**
 * Extracts a usable value ONLY when either:
 * - status is 'known' with a non-null/defined value, OR
 * - status is 'estimated_allowed' with valid metadata AND allowEstimated === true.
 * Never coerces 'unknown' or malformed structures to 0 or false.
 */
export function resolveFactValue<T>(
  fact: FactValue<T>,
  options: { readonly allowEstimated: boolean }
): { readonly resolved: true; readonly value: T; readonly isEstimate: boolean } | {
  readonly resolved: false;
  readonly code:
    | 'FACT_UNKNOWN'
    | 'ESTIMATE_NOT_ALLOWED_FOR_RULE'
    | 'INVALID_FACT_STRUCTURE';
  readonly reasonFa: string;
} {
  if (typeof fact !== 'object' || fact === null || Array.isArray(fact)) {
    return {
      resolved: false,
      code: 'INVALID_FACT_STRUCTURE',
      reasonFa: 'ساختار داده حقیقت (FactValue) نامعتبر یا تهی است؛ مقدار نامعلوم به صفر یا نادرست تبدیل نمی‌شود.',
    };
  }

  if (
    typeof options !== 'object' ||
    options === null ||
    typeof options.allowEstimated !== 'boolean'
  ) {
    return {
      resolved: false,
      code: 'INVALID_FACT_STRUCTURE',
      reasonFa: 'تنظیمات بررسی تخمین (allowEstimated) نامعتبر است.',
    };
  }

  if (fact.status === 'known') {
    if (!('value' in fact) || fact.value === undefined || fact.value === null) {
      return {
        resolved: false,
        code: 'INVALID_FACT_STRUCTURE',
        reasonFa: 'داده با وضعیت known فاقد مقدار معتبر (value) است؛ تبدیل به صفر یا نادرست ممنوع است.',
      };
    }
    return { resolved: true, value: fact.value, isEstimate: false };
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
      return {
        resolved: false,
        code: 'INVALID_FACT_STRUCTURE',
        reasonFa: 'داده تخمینی (estimated_allowed) فاقد مقدار یا مستند/مرجع مجوز تخمین است.',
      };
    }
    if (!options.allowEstimated) {
      return {
        resolved: false,
        code: 'ESTIMATE_NOT_ALLOWED_FOR_RULE',
        reasonFa: 'تخمین برای این قاعده مجاز اعلام نشده است؛ داده معلوم لازم است.',
      };
    }
    return { resolved: true, value: fact.value, isEstimate: true };
  }

  if (fact.status === 'unknown') {
    const rawReason = (fact as { readonly reasonFa?: unknown }).reasonFa;
    const reasonFa =
      typeof rawReason === 'string' && rawReason.trim().length > 0
        ? rawReason
        : 'داده نامعلوم است.';
    return {
      resolved: false,
      code: 'FACT_UNKNOWN',
      reasonFa,
    };
  }

  const rawStatus = (fact as { readonly status?: unknown }).status;
  return {
    resolved: false,
    code: 'INVALID_FACT_STRUCTURE',
    reasonFa: `وضعیت داده «${String(rawStatus)}» در قرارداد FactValue معتبر نیست.`,
  };
}
