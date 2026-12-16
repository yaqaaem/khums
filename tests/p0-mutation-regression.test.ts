import { describe, it, expect } from 'vitest';
import { SnapshotStore, SyntheticPackRegistry, createDefaultSyntheticPacks, AssetLedger, ExactRational, createMoney } from '../src/core/index.js';

describe('P0 owned history cannot be changed by callers', () => {
  it('keeps a frozen snapshot independent of the input and returned references', () => {
    const context = { primaryMarjaId: 'khamenei' as const, effectiveDate: '2026-03-20', periodPolicy: { periodId: 'p', periodMode: 'single_annual' as const, calendarSystem: 'jalali' as const, periodStartDate: '2025-03-21', periodEndDate: '2026-03-20' } };
    const store = new SnapshotStore();
    const result = store.evaluateAndRecord({ caseId: 'mutation', evaluatedAt: '2026-03-20T00:00:00Z', taqlidContext: context, lines: [] }, new SyntheticPackRegistry(createDefaultSyntheticPacks()));
    context.periodPolicy.periodId = 'changed';
    expect(Reflect.set(result.snapshot, 'status', 'superseded')).toBe(false);
    expect(store.getActiveSnapshot('mutation')).toBeDefined();
    expect(Object.isFrozen(store.getHistory('mutation')[0])).toBe(true);
  });
  it('owns lot balances instead of retaining caller objects', () => {
    const ledger = new AssetLedger();
    const balance = createMoney(ExactRational.fromInteger(100n), 'TOMAN');
    ledger.addLot({ lotId: 'lot', accountId: 'a', labelFa: 'synthetic', originStatus: 'khumsed', initialAmount: balance, remainingAmount: balance });
    Reflect.set(balance, 'amount', ExactRational.ZERO);
    expect(ledger.getTotalBalanceForUnit('TOMAN').toExactDisplayString()).toBe('100');
    expect(Reflect.set(ledger.getLot('lot')!, 'accountId', 'changed')).toBe(false);
  });
});
