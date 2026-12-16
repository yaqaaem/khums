import { describe, expect, it } from 'vitest';
import { ExactRational, computeDeterministicFingerprint, parseMoneyInput } from '../src/core/index.js';

describe('Codex hardening boundary regressions', () => {
  it('distinguishes typed numbers from JSON objects imitating internal tags', () => {
    expect(computeDeterministicFingerprint(ExactRational.fromFraction(1n, 3n)))
      .not.toBe(computeDeterministicFingerprint({ __type: 'ExactRational', v: '1/3' }));
    expect(computeDeterministicFingerprint(12n))
      .not.toBe(computeDeterministicFingerprint({ __type: 'BigInt', v: '12' }));
    expect(computeDeterministicFingerprint([undefined])).not.toBe(computeDeterministicFingerprint([null]));
    expect(computeDeterministicFingerprint({ b: 2, a: 1 })).toBe(computeDeterministicFingerprint({ a: 1, b: 2 }));
    const cyclic: { self?: unknown } = {};
    cyclic.self = cyclic;
    expect(() => computeDeterministicFingerprint(cyclic)).toThrow(TypeError);
    expect(() => computeDeterministicFingerprint(Number.NaN)).toThrow(TypeError);
  });
  it('rejects malformed numeric grouping instead of silently changing the amount', () => {
    for (const text of ['1,2', '12,34', '1_2', '1 2', ',123', '123,', '1,,000']) {
      expect(parseMoneyInput(text, 'TOMAN').ok, text).toBe(false);
    }
    for (const text of ['1,234.50', '۱٬۲۳۴٫۵۰', '1 234.50', '1_234.50']) {
      const result = parseMoneyInput(text, 'TOMAN');
      expect(result.ok, text).toBe(true);
      if (result.ok) expect(result.value.amount.toExactDisplayString()).toBe('1234.5');
    }
  });
});
