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
  return fact.status === 'known';
}

export function isEstimatedAllowedFact<T>(
  fact: FactValue<T>
): fact is EstimatedAllowedFact<T> {
  return fact.status === 'estimated_allowed';
}

export function isUnknownFact<T>(fact: FactValue<T>): fact is UnknownFact {
  return fact.status === 'unknown';
}

/**
 * Extracts a usable value ONLY when either:
 * - status is 'known', OR
 * - status is 'estimated_allowed' AND the caller explicitly passes allowEstimated: true.
 * Never coerces 'unknown' to a default value like 0 or false.
 */
export function resolveFactValue<T>(
  fact: FactValue<T>,
  options: { readonly allowEstimated: boolean }
): { readonly resolved: true; readonly value: T; readonly isEstimate: boolean } | {
  readonly resolved: false;
  readonly code: 'FACT_UNKNOWN' | 'ESTIMATE_NOT_ALLOWED_FOR_RULE';
  readonly reasonFa: string;
} {
  if (fact.status === 'known') {
    return { resolved: true, value: fact.value, isEstimate: false };
  }
  if (fact.status === 'estimated_allowed') {
    if (!options.allowEstimated) {
      return {
        resolved: false,
        code: 'ESTIMATE_NOT_ALLOWED_FOR_RULE',
        reasonFa: 'تخمین برای این قاعده مجاز اعلام نشده است؛ داده معلوم لازم است.',
      };
    }
    return { resolved: true, value: fact.value, isEstimate: true };
  }
  return {
    resolved: false,
    code: 'FACT_UNKNOWN',
    reasonFa: fact.reasonFa,
  };
}
