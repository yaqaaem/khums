import { describe, expect, it } from 'vitest';
import {
  AssetLedger,
  DeductionLedger,
  ExactRational,
  FIXED_IRR_TO_TOMAN_SCALE,
  FIXED_TOMAN_TO_IRR_SCALE,
  P0_ENGINE_VERSION,
  SELECTED_MARAJI,
  SELECTED_MARAJI_IDS,
  SnapshotStore,
  SyntheticPackRegistry,
  convertMoney,
  createDefaultSyntheticPacks,
  createMoney,
  estimatedAllowedFact,
  evaluateSyntheticCase,
  knownFact,
  parseMoneyInput,
  renderPersianTextReport,
  resolveFactValue,
  sumMoneyAmounts,
  unknownFact,
  type ExchangeRateRecord,
  type SyntheticEvaluationRequest,
  type SyntheticMarjaPack,
  type TaqlidContext,
} from '../src/core/index.js';

function makeContext(
  primaryMarjaId: TaqlidContext['primaryMarjaId'] = 'khamenei',
  periodEndDate = '2026-03-20'
): TaqlidContext {
  return {
    primaryMarjaId,
    effectiveDate: '2026-03-20',
    periodPolicy: {
      periodId: 'SYNTH-PERIOD-1404',
      periodMode: 'single_annual',
      calendarSystem: 'jalali',
      periodStartDate: '2025-03-21',
      periodEndDate,
    },
  };
}

describe('KhumsYar P0 Acceptance Criteria (A01–A12)', () => {
  describe('A01: Persian, Arabic-Indic, and Latin numeral normalization with preserved raw input', () => {
    it('parses Persian, Arabic-Indic, and Latin numbers with identical currency unit to equal ExactRational values', () => {
      const persian = parseMoneyInput('۱۲۵٬۰۰۰٫۵', 'TOMAN');
      const arabicIndic = parseMoneyInput('١٢٥٬٠٠٠٫٥', 'TOMAN');
      const latin = parseMoneyInput('125,000.5', 'TOMAN');

      expect(persian.ok).toBe(true);
      expect(arabicIndic.ok).toBe(true);
      expect(latin.ok).toBe(true);

      if (persian.ok && arabicIndic.ok && latin.ok) {
        expect(persian.value.amount.equals(latin.value.amount)).toBe(true);
        expect(arabicIndic.value.amount.equals(latin.value.amount)).toBe(true);
        expect(persian.value.amount.toExactDisplayString()).toBe('125000.5');
        expect(persian.value.unit).toBe('TOMAN');
        expect(persian.value.rawInput).toBe('۱۲۵٬۰۰۰٫۵');
        expect(arabicIndic.value.rawInput).toBe('١٢٥٬٠٠٠٫٥');
        expect(latin.value.rawInput).toBe('125,000.5');
      }
    });
  });

  describe('A02: Missing unit, empty amount, or unknown fact never coerces to 0 or false', () => {
    it('rejects missing unit and empty amount explicitly', () => {
      const noUnit = parseMoneyInput('۵۰۰۰۰۰۰', undefined);
      const emptyAmount = parseMoneyInput('   ', 'IRR');
      const unsupported = parseMoneyInput('100', 'BTC');

      expect(noUnit.ok).toBe(false);
      if (!noUnit.ok) {
        expect(noUnit.code).toBe('MISSING_UNIT');
        expect(noUnit.rawInput).toBe('۵۰۰۰۰۰۰');
      }

      expect(emptyAmount.ok).toBe(false);
      if (!emptyAmount.ok) {
        expect(emptyAmount.code).toBe('MISSING_AMOUNT');
      }

      expect(unsupported.ok).toBe(false);
      if (!unsupported.ok) {
        expect(unsupported.code).toBe('UNSUPPORTED_UNIT');
      }
    });

    it('keeps unknown amount and unknown boolean eligibility as incomplete_user_data without turning them into 0 or false', () => {
      const registry = new SyntheticPackRegistry(createDefaultSyntheticPacks());
      const snapshot = evaluateSyntheticCase(
        {
          caseId: 'CASE-A02',
          evaluatedAt: '2026-03-20T10:00:00Z',
          taqlidContext: makeContext('khamenei'),
          lines: [
            {
              kind: 'synthetic_simple_share',
              lineId: 'L-NO-UNIT',
              labelFa: 'قلم آزمایشی بدون واحد پول',
              rawAmount: '۱۰۰۰۰۰۰',
              unit: null,
              syntheticShareRatio: ExactRational.fromFraction(1n, 5n),
              subjectEligibleFact: knownFact(true),
            },
            {
              kind: 'synthetic_simple_share',
              lineId: 'L-UNKNOWN-ELIGIBILITY',
              labelFa: 'قلم آزمایشی با وضعیت شمول نامعلوم',
              rawAmount: '۲۰۰۰۰۰۰',
              unit: 'IRR',
              syntheticShareRatio: ExactRational.fromFraction(1n, 5n),
              subjectEligibleFact: unknownFact('اطلاعات منشأ این قلم هنوز نزد کاربر نامعلوم است.'),
            },
          ],
        },
        registry,
        { snapshotId: 'CASE-A02-v1', version: 1 }
      );

      expect(snapshot.lines).toHaveLength(2);
      for (const line of snapshot.lines) {
        expect(line.resolutionStatus).toBe('incomplete_user_data');
        expect(line.calculatedAmount).toBeUndefined();
      }
      expect(snapshot.lines[0]?.missingFacts).toContain('currency_unit');
      expect(snapshot.lines[1]?.missingFacts).toContain('subject_eligibility');
      expect(snapshot.knownSubtotalsByCurrency).toHaveLength(0);
    });

    it('enforces estimated_allowed only when explicitly permitted by the rule', () => {
      const est = estimatedAllowedFact(
        ExactRational.fromInteger(500n),
        'تخمین آزمایشی',
        'SYNTH-ALLOW-EST'
      );
      const denied = resolveFactValue(est, { allowEstimated: false });
      const allowed = resolveFactValue(est, { allowEstimated: true });

      expect(denied.resolved).toBe(false);
      if (!denied.resolved) {
        expect(denied.code).toBe('ESTIMATE_NOT_ALLOWED_FOR_RULE');
      }
      expect(allowed.resolved).toBe(true);
      if (allowed.resolved) {
        expect(allowed.isEstimate).toBe(true);
        expect(allowed.value.equals(ExactRational.fromInteger(500n))).toBe(true);
      }
    });
  });

  describe('A03: Multi-currency mismatch halt, fixed TOMAN/IRR scale, and directional FX', () => {
    it('halts summation across mismatched currencies without an explicit valid rate and preserves original amounts', () => {
      const irr = createMoney(ExactRational.fromInteger(10_000_000n), 'IRR');
      const usd = createMoney(ExactRational.fromInteger(250n), 'USD');

      const sumRes = sumMoneyAmounts([irr, usd]);
      expect(sumRes.ok).toBe(false);
      if (!sumRes.ok) {
        expect(sumRes.code).toBe('CURRENCY_MISMATCH_NO_RATE');
        expect(sumRes.preservedItems).toEqual([irr, usd]);
        expect(sumRes.unitsFound).toEqual(['IRR', 'USD']);
      }

      const convRes = convertMoney(usd, 'IRR', []);
      expect(convRes.ok).toBe(false);
      if (!convRes.ok) {
        expect(convRes.code).toBe('MISSING_EXCHANGE_RATE');
        expect(convRes.preservedOriginal).toEqual(usd);
      }
    });

    it('separates fixed TOMAN <-> IRR denomination scale (10:1) from directional floating FX rates', () => {
      const toman = createMoney(ExactRational.fromInteger(150_000n), 'TOMAN');
      const toIrr = convertMoney(toman, 'IRR');
      expect(toIrr.ok).toBe(true);
      if (toIrr.ok) {
        expect(toIrr.mechanism).toBe('fixed_denomination_scale');
        expect(toIrr.referenceId).toBe(FIXED_TOMAN_TO_IRR_SCALE.scaleId);
        expect(toIrr.value.amount.toExactDisplayString()).toBe('1500000');
        expect(toIrr.value.unit).toBe('IRR');
      }

      const backToToman = convertMoney(
        createMoney(ExactRational.fromInteger(1_500_005n), 'IRR'),
        'TOMAN'
      );
      expect(backToToman.ok).toBe(true);
      if (backToToman.ok) {
        expect(backToToman.mechanism).toBe('fixed_denomination_scale');
        expect(backToToman.referenceId).toBe(FIXED_IRR_TO_TOMAN_SCALE.scaleId);
        expect(backToToman.value.amount.toExactDisplayString()).toBe('150000.5');
      }

      const directionalRates: readonly ExchangeRateRecord[] = [
        {
          rateId: 'SYNTH-FX-USD-IRR-01',
          version: '2026-03-20-v1',
          fromUnit: 'USD',
          toUnit: 'IRR',
          rate: ExactRational.fromInteger(600_000n),
          effectiveDate: '2026-03-20',
          source: 'SYNTHETIC_TEST_FIXTURE',
          basis: 'synthetic_manual',
        },
      ];

      // Forward direction works
      const usdToIrr = convertMoney(
        createMoney(ExactRational.fromInteger(10n), 'USD'),
        'IRR',
        directionalRates
      );
      expect(usdToIrr.ok).toBe(true);
      if (usdToIrr.ok) {
        expect(usdToIrr.mechanism).toBe('exchange_rate');
        expect(usdToIrr.value.amount.toExactDisplayString()).toBe('6000000');
      }

      // Reverse direction must NOT silently invert a directional rate
      const irrToUsd = convertMoney(
        createMoney(ExactRational.fromInteger(6_000_000n), 'IRR'),
        'USD',
        directionalRates
      );
      expect(irrToUsd.ok).toBe(false);
      if (!irrToUsd.ok) {
        expect(irrToUsd.code).toBe('MISSING_EXCHANGE_RATE');
      }
    });
  });

  describe('A04: Exact arithmetic without silent intermediate rounding', () => {
    it('sums three 1/3 shares to exact 1 without floating-point or 0.33 rounding drift', () => {
      const third = ExactRational.fromFraction(1n, 3n);
      const sum = third.add(third).add(third);

      expect(sum.equals(ExactRational.ONE)).toBe(true);
      expect(sum.toExactDecimalString()).toBe('1');
      expect(third.toExactDecimalString()).toBeNull();
      expect(third.toExactDisplayString()).toBe('1/3');

      // Also verify inside the synthetic evaluation engine (3 lines of 100 * 1/3 = 100 exactly)
      const registry = new SyntheticPackRegistry(createDefaultSyntheticPacks());
      const snapshot = evaluateSyntheticCase(
        {
          caseId: 'CASE-A04',
          evaluatedAt: '2026-03-20T10:00:00Z',
          taqlidContext: makeContext('khamenei'),
          lines: [
            {
              kind: 'synthetic_simple_share',
              lineId: 'L1',
              labelFa: 'سهم یک‌سوم اول',
              rawAmount: '100',
              unit: 'USD',
              syntheticShareRatio: third,
              subjectEligibleFact: knownFact(true),
            },
            {
              kind: 'synthetic_simple_share',
              lineId: 'L2',
              labelFa: 'سهم یک‌سوم دوم',
              rawAmount: '100',
              unit: 'USD',
              syntheticShareRatio: third,
              subjectEligibleFact: knownFact(true),
            },
            {
              kind: 'synthetic_simple_share',
              lineId: 'L3',
              labelFa: 'سهم یک‌سوم سوم',
              rawAmount: '100',
              unit: 'USD',
              syntheticShareRatio: third,
              subjectEligibleFact: knownFact(true),
            },
          ],
        },
        registry,
        { snapshotId: 'CASE-A04-v1', version: 1 }
      );

      expect(snapshot.knownSubtotalsByCurrency).toHaveLength(1);
      expect(
        snapshot.knownSubtotalsByCurrency[0]?.exactAmount.equals(ExactRational.fromInteger(100n))
      ).toBe(true);
      expect(snapshot.lines[0]?.calculatedAmount?.amount.toExactDisplayString()).toBe('100/3');
    });
  });

  describe('A05: Atomic inter-account transfer prevents double-counting & mixed pool refuses guessing', () => {
    it('conserves exact total balance across accounts on transfer and blocks duplicate event replay', () => {
      const ledger = new AssetLedger();
      ledger.addLot({
        lotId: 'LOT-A-1',
        accountId: 'ACC-BANK-A',
        labelFa: 'موجودی آزمایشی حساب الف',
        originStatus: 'un_khumsed',
        initialAmount: createMoney(ExactRational.fromInteger(10_000_000n), 'TOMAN'),
        remainingAmount: createMoney(ExactRational.fromInteger(10_000_000n), 'TOMAN'),
      });

      const beforeTotal = ledger.getTotalBalanceForUnit('TOMAN');
      expect(beforeTotal.toExactDisplayString()).toBe('10000000');

      const transfer = ledger.transferBetweenAccounts({
        eventId: 'TX-001',
        occurredAt: '2026-03-10',
        sourceLotId: 'LOT-A-1',
        fromAccountId: 'ACC-BANK-A',
        toAccountId: 'ACC-BANK-B',
        destinationLotId: 'LOT-B-1',
        amount: createMoney(ExactRational.fromInteger(4_000_000n), 'TOMAN'),
      });

      expect(transfer.ok).toBe(true);
      if (transfer.ok) {
        expect(transfer.createdDestinationLot.parentLotId).toBe('LOT-A-1');
        expect(transfer.createdDestinationLot.originStatus).toBe('un_khumsed');
        expect(transfer.event.realizedProceedsDelta.amount.isZero()).toBe(true);
      }

      // Total conserved: 6M + 4M = 10M (no double counting!)
      expect(ledger.getAccountBalanceForUnit('ACC-BANK-A', 'TOMAN').toExactDisplayString()).toBe(
        '6000000'
      );
      expect(ledger.getAccountBalanceForUnit('ACC-BANK-B', 'TOMAN').toExactDisplayString()).toBe(
        '4000000'
      );
      expect(ledger.getTotalBalanceForUnit('TOMAN').equals(beforeTotal)).toBe(true);

      // Replaying the same transfer event ID is blocked
      const replay = ledger.transferBetweenAccounts({
        eventId: 'TX-001',
        occurredAt: '2026-03-10',
        sourceLotId: 'LOT-A-1',
        fromAccountId: 'ACC-BANK-A',
        toAccountId: 'ACC-BANK-B',
        destinationLotId: 'LOT-B-2',
        amount: createMoney(ExactRational.fromInteger(4_000_000n), 'TOMAN'),
      });
      expect(replay.ok).toBe(false);
      if (!replay.ok) {
        expect(replay.code).toBe('DUPLICATE_EVENT_ID');
      }
    });

    it('refuses automatic FIFO/LIFO/proportional allocation on mixed-origin accounts', () => {
      const ledger = new AssetLedger();
      ledger.addLot({
        lotId: 'LOT-KHUMSED',
        accountId: 'ACC-MIXED',
        labelFa: 'موجودی مخمس‌شده آزمایشی',
        originStatus: 'khumsed',
        initialAmount: createMoney(ExactRational.fromInteger(5_000_000n), 'TOMAN'),
        remainingAmount: createMoney(ExactRational.fromInteger(5_000_000n), 'TOMAN'),
      });
      ledger.addLot({
        lotId: 'LOT-UNKHUMSED',
        accountId: 'ACC-MIXED',
        labelFa: 'موجودی غیرمخمس آزمایشی',
        originStatus: 'un_khumsed',
        initialAmount: createMoney(ExactRational.fromInteger(5_000_000n), 'TOMAN'),
        remainingAmount: createMoney(ExactRational.fromInteger(5_000_000n), 'TOMAN'),
      });

      const check = ledger.checkMixedPoolWithdrawal('ACC-MIXED');
      expect(check.ok).toBe(false);
      if (!check.ok) {
        expect(check.code).toBe('MIXED_POOL_ALLOCATION_UNSPECIFIED');
        expect(check.distinctOrigins).toEqual(['khumsed', 'un_khumsed']);
      }

      // Also verify engine-level guard
      const registry = new SyntheticPackRegistry(createDefaultSyntheticPacks());
      const snapshot = evaluateSyntheticCase(
        {
          caseId: 'CASE-MIXED',
          evaluatedAt: '2026-03-20T10:00:00Z',
          taqlidContext: makeContext('khamenei'),
          lines: [
            {
              kind: 'synthetic_mixed_pool',
              lineId: 'L-MIXED-1',
              labelFa: 'برداشت از حساب مختلط آزمایشی',
              accountId: 'ACC-MIXED',
              distinctOrigins: ['khumsed', 'un_khumsed'],
            },
          ],
        },
        registry,
        { snapshotId: 'CASE-MIXED-v1', version: 1 }
      );
      expect(snapshot.lines[0]?.resolutionStatus).toBe('requires_human_authority');
      expect(snapshot.lines[0]?.reasonCodes).toContain('MIXED_POOL_NO_DEFAULT_ALLOCATION');
    });
  });

  describe('A06: Four selected maraji & strict out_of_pack_coverage without cross-marja fallback', () => {
    it('preserves all 4 selected maraji and returns out_of_pack_coverage (never another pack or zero) when coverage is empty', () => {
      expect(SELECTED_MARAJI_IDS).toEqual(['khamenei', 'sistani', 'khomeini', 'makarem']);
      expect(Object.keys(SELECTED_MARAJI)).toHaveLength(4);
      for (const id of SELECTED_MARAJI_IDS) {
        expect(SELECTED_MARAJI[id].scientificPackApproved).toBe(false);
      }

      const registry = new SyntheticPackRegistry(createDefaultSyntheticPacks());

      for (const uncoveredMarja of ['sistani', 'khomeini', 'makarem'] as const) {
        const snapshot = evaluateSyntheticCase(
          {
            caseId: `CASE-A06-${uncoveredMarja}`,
            evaluatedAt: '2026-03-20T10:00:00Z',
            taqlidContext: makeContext(uncoveredMarja),
            lines: [
              {
                kind: 'synthetic_simple_share',
                lineId: 'L1',
                labelFa: 'آزمون نبود پوشش مرجع منتخب',
                rawAmount: '5000000',
                unit: 'TOMAN',
                syntheticShareRatio: ExactRational.fromFraction(1n, 5n),
                subjectEligibleFact: knownFact(true),
              },
            ],
          },
          registry,
          { snapshotId: `CASE-A06-${uncoveredMarja}-v1`, version: 1 }
        );

        expect(snapshot.caseCompleteness).toBe('blocked_or_out_of_coverage');
        expect(snapshot.outOfCoverageLineCount).toBe(1);
        expect(snapshot.knownSubtotalsByCurrency).toHaveLength(0);
        expect(snapshot.lines[0]?.resolutionStatus).toBe('out_of_pack_coverage');
        expect(snapshot.lines[0]?.calculatedAmount).toBeUndefined();
        expect(snapshot.lines[0]?.packId).not.toContain('KHAMENEI');
      }

      // Also prove an empty registry yields out_of_pack_coverage for khamenei too
      const emptyRegistry = new SyntheticPackRegistry([]);
      const emptySnap = evaluateSyntheticCase(
        {
          caseId: 'CASE-A06-EMPTY',
          evaluatedAt: '2026-03-20T10:00:00Z',
          taqlidContext: makeContext('khamenei'),
          lines: [
            {
              kind: 'synthetic_simple_share',
              lineId: 'L1',
              labelFa: 'آزمون مخزن خالی',
              rawAmount: '1000',
              unit: 'IRR',
              syntheticShareRatio: ExactRational.fromFraction(1n, 5n),
              subjectEligibleFact: knownFact(true),
            },
          ],
        },
        emptyRegistry,
        { snapshotId: 'CASE-A06-EMPTY-v1', version: 1 }
      );
      expect(emptySnap.lines[0]?.resolutionStatus).toBe('out_of_pack_coverage');
      expect(emptySnap.lines[0]?.calculatedAmount).toBeUndefined();
    });
  });

  describe('A07: Separation of covered lines from open/incomplete lines; partial sum never labeled definitive total', () => {
    it('keeps clear and incomplete items separate and explicitly marks the partial subtotal as incomplete', () => {
      const registry = new SyntheticPackRegistry(createDefaultSyntheticPacks());
      const snapshot = evaluateSyntheticCase(
        {
          caseId: 'CASE-A07',
          evaluatedAt: '2026-03-20T10:00:00Z',
          taqlidContext: makeContext('khamenei'),
          lines: [
            {
              kind: 'synthetic_simple_share',
              lineId: 'L-CLEAR',
              labelFa: 'قلم روشن آزمایشی',
              rawAmount: '10,000,000',
              unit: 'TOMAN',
              syntheticShareRatio: ExactRational.fromFraction(1n, 5n),
              subjectEligibleFact: knownFact(true),
            },
            {
              kind: 'synthetic_simple_share',
              lineId: 'L-INCOMPLETE',
              labelFa: 'قلم ناقص آزمایشی',
              amountFact: unknownFact('ارزش این قلم هنوز مشخص نیست.'),
              syntheticShareRatio: ExactRational.fromFraction(1n, 5n),
              subjectEligibleFact: knownFact(true),
            },
          ],
        },
        registry,
        { snapshotId: 'CASE-A07-v1', version: 1 }
      );

      expect(snapshot.caseCompleteness).toBe('partial_with_open_items');
      expect(snapshot.openLineCount).toBe(1);
      expect(snapshot.lines[0]?.resolutionStatus).toBe('covered');
      expect(snapshot.lines[0]?.calculatedAmount?.amount.toExactDisplayString()).toBe('2000000');
      expect(snapshot.lines[1]?.resolutionStatus).toBe('incomplete_user_data');
      expect(snapshot.lines[1]?.calculatedAmount).toBeUndefined();

      expect(snapshot.knownSubtotalsByCurrency).toHaveLength(1);
      const subtotal = snapshot.knownSubtotalsByCurrency[0]!;
      expect(subtotal.exactAmount.toExactDisplayString()).toBe('2000000');
      expect(subtotal.lineIds).toEqual(['L-CLEAR']);
      expect(subtotal.isCompleteDefinitiveTotal).toBe(false);
      expect(subtotal.labelFa).toContain('کل تکلیف قطعی نیست');
    });
  });

  describe('A08: External settlement boundary (مصالحه) and strict 1/120 non-generalization', () => {
    it('keeps complete 1/10 and standard 12-installment 1/120 estimates as requires_human_authority with external referral only', () => {
      const registry = new SyntheticPackRegistry(createDefaultSyntheticPacks());
      const snapshot = evaluateSyntheticCase(
        {
          caseId: 'CASE-A08-VALID',
          evaluatedAt: '2026-03-20T10:00:00Z',
          taqlidContext: makeContext('khamenei'),
          lines: [
            {
              kind: 'synthetic_external_settlement_estimate',
              lineId: 'L-TENTH',
              labelFa: 'برآورد مصنوعی ۱/۱۰ نیازمند مصالحه بیرونی',
              scenarioKind: 'unknown_duration_synthetic_tenth',
              baseAmountFact: knownFact(
                createMoney(ExactRational.fromInteger(10_000_000n), 'TOMAN')
              ),
              adjustmentFactorFact: knownFact(ExactRational.fromFraction(12n, 10n)),
            },
            {
              kind: 'synthetic_external_settlement_estimate',
              lineId: 'L-1-120',
              labelFa: 'برآورد مصنوعی ۱/۱۲۰ فقط برای ۱۲ قسط مساوی با یک قسط مشکوک',
              scenarioKind: 'twelve_equal_installments_synthetic_1_120',
              baseAmountFact: knownFact(
                createMoney(ExactRational.fromInteger(120_000_000n), 'TOMAN')
              ),
              adjustmentFactorFact: knownFact(ExactRational.fromInteger(1n)),
              installmentPlan: {
                totalInstallments: 12,
                areInstallmentsEqual: true,
                doubtfulInstallmentCount: 1,
              },
            },
          ],
        },
        registry,
        { snapshotId: 'CASE-A08-VALID-v1', version: 1 }
      );

      expect(snapshot.externalAuthorityLineCount).toBe(2);
      // External settlement estimates are NEVER summed into covered knownSubtotals
      expect(snapshot.knownSubtotalsByCurrency).toHaveLength(0);

      const tenthLine = snapshot.lines[0]!;
      expect(tenthLine.resolutionStatus).toBe('requires_human_authority');
      expect(tenthLine.calculatedAmount).toBeUndefined();
      expect(tenthLine.externalReferral?.settlementExecutedInApp).toBe(false);
      expect(tenthLine.externalReferral?.requiresExternalAuthorizedVakil).toBe(true);
      // 10,000,000 * 1.2 * (1/10) = 1,200,000
      expect(tenthLine.externalReferralEstimate?.amount.toExactDisplayString()).toBe('1200000');

      const loan120Line = snapshot.lines[1]!;
      expect(loan120Line.resolutionStatus).toBe('requires_human_authority');
      expect(loan120Line.externalReferral?.settlementExecutedInApp).toBe(false);
      expect(loan120Line.externalReferral?.requiresExternalAuthorizedVakil).toBe(true);
      // 120,000,000 * 1 * (1/120) = 1,000,000
      expect(loan120Line.externalReferralEstimate?.amount.toExactDisplayString()).toBe('1000000');
    });

    it('refuses to apply 1/120 as a general loan rate for non-12 or unequal installment plans (OWNER_CLARIFICATIONS_FA)', () => {
      const registry = new SyntheticPackRegistry(createDefaultSyntheticPacks());
      const snapshot = evaluateSyntheticCase(
        {
          caseId: 'CASE-A08-NON-STANDARD-LOAN',
          evaluatedAt: '2026-03-20T10:00:00Z',
          taqlidContext: makeContext('khamenei'),
          lines: [
            {
              kind: 'synthetic_external_settlement_estimate',
              lineId: 'L-LOAN-24',
              labelFa: 'وام ۲۴ قسطی غیرمشابه الگوی ۱۲ قسط',
              scenarioKind: 'twelve_equal_installments_synthetic_1_120',
              baseAmountFact: knownFact(
                createMoney(ExactRational.fromInteger(120_000_000n), 'TOMAN')
              ),
              adjustmentFactorFact: knownFact(ExactRational.fromInteger(1n)),
              installmentPlan: {
                totalInstallments: 24,
                areInstallmentsEqual: true,
                doubtfulInstallmentCount: 1,
              },
            },
          ],
        },
        registry,
        { snapshotId: 'CASE-A08-NON-STANDARD-v1', version: 1 }
      );

      const line = snapshot.lines[0]!;
      expect(line.resolutionStatus).toBe('requires_human_authority');
      expect(line.externalReferralEstimate).toBeUndefined();
      expect(line.reasonCodes).toContain('ONE_OVER_120_NOT_APPLICABLE_NON_STANDARD_PLAN');
      expect(line.externalReferral?.settlementExecutedInApp).toBe(false);
    });
  });

  describe('A09: Synthetic 5-day post-year-end installment boundary check', () => {
    it('deducts installment due on day +5 and excludes installment due on day +6 with explicit non-fatwa trace', () => {
      const registry = new SyntheticPackRegistry(createDefaultSyntheticPacks());
      const snapshot = evaluateSyntheticCase(
        {
          caseId: 'CASE-A09',
          evaluatedAt: '2026-03-20T10:00:00Z',
          taqlidContext: makeContext('khamenei', '2026-03-20'),
          lines: [
            {
              kind: 'synthetic_installment_window_5d',
              lineId: 'L-INST-5D',
              labelFa: 'آزمون مرز زمانی ۵ روز پس از سرسال (مصنوعی)',
              yearEndBalance: createMoney(ExactRational.fromInteger(20_000_000n), 'TOMAN'),
              installments: [
                {
                  installmentId: 'INST-DAY-5',
                  labelFa: 'قسط روز پنجم پس از سرسال',
                  dueDate: '2026-03-25',
                  amount: createMoney(ExactRational.fromInteger(3_000_000n), 'TOMAN'),
                },
                {
                  installmentId: 'INST-DAY-6',
                  labelFa: 'قسط روز ششم پس از سرسال',
                  dueDate: '2026-03-26',
                  amount: createMoney(ExactRational.fromInteger(4_000_000n), 'TOMAN'),
                },
              ],
            },
          ],
        },
        registry,
        { snapshotId: 'CASE-A09-v1', version: 1 }
      );

      const line = snapshot.lines[0]!;
      expect(line.resolutionStatus).toBe('covered');
      // 20,000,000 - 3,000,000 = 17,000,000 (day +6 installment of 4M excluded)
      expect(line.calculatedAmount?.amount.toExactDisplayString()).toBe('17000000');
      expect(line.reasonCodes).toContain('DEDUCTED_WITHIN_5D:INST-DAY-5');
      expect(line.reasonCodes).toContain('OUTSIDE_5D_WINDOW:INST-DAY-6');
      expect(line.trace[0]?.detailFa).toContain('غیرمنتسب به تأیید حکم واقعی');
    });
  });

  describe('A10: Duplicate deduction ID blocking and negative-clamping prohibition', () => {
    it('blocks re-applying the same deduction/installment ID and rejects deductions exceeding balance without clamping to zero', () => {
      const ledger = new DeductionLedger();
      const first = ledger.applyDeduction({
        deductionId: 'DED-001',
        targetLineId: 'L1',
        currentBalance: createMoney(ExactRational.fromInteger(5_000_000n), 'TOMAN'),
        deductionAmount: createMoney(ExactRational.fromInteger(2_000_000n), 'TOMAN'),
        reasonFa: 'کسر آزمایشی اول',
      });
      expect(first.ok).toBe(true);

      const duplicate = ledger.applyDeduction({
        deductionId: 'DED-001',
        targetLineId: 'L1',
        currentBalance: createMoney(ExactRational.fromInteger(3_000_000n), 'TOMAN'),
        deductionAmount: createMoney(ExactRational.fromInteger(2_000_000n), 'TOMAN'),
        reasonFa: 'تکرار کسر آزمایشی',
      });
      expect(duplicate.ok).toBe(false);
      if (!duplicate.ok) {
        expect(duplicate.code).toBe('DUPLICATE_DEDUCTION_ID');
      }

      const exceeds = ledger.applyDeduction({
        deductionId: 'DED-002',
        targetLineId: 'L1',
        currentBalance: createMoney(ExactRational.fromInteger(3_000_000n), 'TOMAN'),
        deductionAmount: createMoney(ExactRational.fromInteger(4_000_000n), 'TOMAN'),
        reasonFa: 'کسر بیش از موجودی',
      });
      expect(exceeds.ok).toBe(false);
      if (!exceeds.ok) {
        expect(exceeds.code).toBe('DEDUCTION_EXCEEDS_BALANCE');
      }

      // Also verify duplicate installment ID inside the evaluation engine halts the line
      const registry = new SyntheticPackRegistry(createDefaultSyntheticPacks());
      const dupSnap = evaluateSyntheticCase(
        {
          caseId: 'CASE-A10-DUP',
          evaluatedAt: '2026-03-20T10:00:00Z',
          taqlidContext: makeContext('khamenei', '2026-03-20'),
          lines: [
            {
              kind: 'synthetic_installment_window_5d',
              lineId: 'L-DUP',
              labelFa: 'آزمون تکرار شناسه قسط',
              yearEndBalance: createMoney(ExactRational.fromInteger(10_000_000n), 'TOMAN'),
              installments: [
                {
                  installmentId: 'INST-SAME',
                  labelFa: 'قسط اول',
                  dueDate: '2026-03-22',
                  amount: createMoney(ExactRational.fromInteger(1_000_000n), 'TOMAN'),
                },
                {
                  installmentId: 'INST-SAME',
                  labelFa: 'قسط تکراری',
                  dueDate: '2026-03-23',
                  amount: createMoney(ExactRational.fromInteger(1_000_000n), 'TOMAN'),
                },
              ],
            },
          ],
        },
        registry,
        { snapshotId: 'CASE-A10-DUP-v1', version: 1 }
      );
      expect(dupSnap.lines[0]?.resolutionStatus).toBe('incomplete_user_data');
      expect(dupSnap.lines[0]?.reasonCodes).toContain('DUPLICATE_DEDUCTION_ID');
      expect(dupSnap.lines[0]?.calculatedAmount).toBeUndefined();
    });
  });

  describe('A11: Immutable versioned SnapshotStore on data change and pack upgrade', () => {
    it('creates a new versioned snapshot and marks prior snapshot superseded with explicit Persian reason without overwriting history', () => {
      const store = new SnapshotStore();
      const packsV1 = createDefaultSyntheticPacks();
      const registryV1 = new SyntheticPackRegistry(packsV1);

      const reqV1: SyntheticEvaluationRequest = {
        caseId: 'CASE-A11',
        evaluatedAt: '2026-03-20T10:00:00Z',
        taqlidContext: makeContext('khamenei'),
        lines: [
          {
            kind: 'synthetic_simple_share',
            lineId: 'L1',
            labelFa: 'دارایی آزمایشی نسخه ۱',
            rawAmount: '5,000,000',
            unit: 'TOMAN',
            syntheticShareRatio: ExactRational.fromFraction(1n, 5n),
            subjectEligibleFact: knownFact(true),
          },
        ],
      };

      const run1 = store.evaluateAndRecord(reqV1, registryV1);
      expect(run1.snapshot.version).toBe(1);
      expect(run1.snapshot.status).toBe('active');
      expect(run1.invalidatedPrevious).toBeUndefined();

      // 1) Change input data -> creates v2, supersedes v1
      const reqV2: SyntheticEvaluationRequest = {
        ...reqV1,
        evaluatedAt: '2026-03-21T10:00:00Z',
        lines: [
          {
            kind: 'synthetic_simple_share',
            lineId: 'L1',
            labelFa: 'دارایی آزمایشی نسخه ۲',
            rawAmount: '8,000,000',
            unit: 'TOMAN',
            syntheticShareRatio: ExactRational.fromFraction(1n, 5n),
            subjectEligibleFact: knownFact(true),
          },
        ],
      };

      const run2 = store.evaluateAndRecord(reqV2, registryV1);
      expect(run2.snapshot.version).toBe(2);
      expect(run2.snapshot.supersedesSnapshotId).toBe(run1.snapshot.snapshotId);
      expect(run2.invalidatedPrevious?.status).toBe('superseded');
      expect(run2.invalidatedPrevious?.supersededBySnapshotId).toBe(run2.snapshot.snapshotId);
      expect(run2.invalidatedPrevious?.invalidationReasonFa).toContain('تغییر داده‌های ورودی');

      // 2) Upgrade synthetic pack version -> creates v3, supersedes v2
      const upgradedKhameneiPack: SyntheticMarjaPack = {
        ...packsV1[0]!,
        packVersion: '0.2.0-synthetic-p0',
      };
      const registryV2 = new SyntheticPackRegistry([upgradedKhameneiPack, ...packsV1.slice(1)]);

      const run3 = store.evaluateAndRecord(
        { ...reqV2, evaluatedAt: '2026-03-22T10:00:00Z' },
        registryV2
      );
      expect(run3.snapshot.version).toBe(3);
      expect(run3.invalidatedPrevious?.status).toBe('superseded');
      expect(run3.invalidatedPrevious?.invalidationReasonFa).toContain('تغییر نسخه بسته قواعد مؤثر');

      const history = store.getHistory('CASE-A11');
      expect(history).toHaveLength(3);
      expect(history[0]?.status).toBe('superseded');
      expect(history[0]?.lines[0]?.calculatedAmount?.amount.toExactDisplayString()).toBe('1000000');
      expect(history[1]?.status).toBe('superseded');
      expect(history[1]?.lines[0]?.calculatedAmount?.amount.toExactDisplayString()).toBe('1600000');
      expect(history[2]?.status).toBe('active');
      expect(history[2]?.packVersionsUsed['SYNTH-PACK-KHAMENEI-P0']).toBe('0.2.0-synthetic-p0');
      expect(history[2]?.engineVersion).toBe(P0_ENGINE_VERSION);
    });
  });

  describe('A12: Readable Persian plain-text report with explicit disclaimers and separated open items', () => {
    it('renders complete Persian text report with amounts, units, synthetic source refs, open statuses, and non-fatwa/non-receipt notices', () => {
      const registry = new SyntheticPackRegistry(createDefaultSyntheticPacks());
      const snapshot = evaluateSyntheticCase(
        {
          caseId: 'CASE-A12',
          evaluatedAt: '2026-03-20T12:30:00Z',
          taqlidContext: makeContext('khamenei'),
          lines: [
            {
              kind: 'synthetic_simple_share',
              lineId: 'L-CLEAR',
              labelFa: 'موجودی روشن آزمایشی',
              rawAmount: '۱۲٬۵۰۰٬۰۰۰',
              unit: 'TOMAN',
              syntheticShareRatio: ExactRational.fromFraction(1n, 5n),
              subjectEligibleFact: knownFact(true),
            },
            {
              kind: 'synthetic_external_settlement_estimate',
              lineId: 'L-SETTLE',
              labelFa: 'قلم نیازمند مصالحه بیرونی',
              scenarioKind: 'unknown_duration_synthetic_tenth',
              baseAmountFact: knownFact(
                createMoney(ExactRational.fromInteger(10_000_000n), 'TOMAN')
              ),
              adjustmentFactorFact: knownFact(ExactRational.fromInteger(1n)),
            },
            {
              kind: 'synthetic_simple_share',
              lineId: 'L-OPEN',
              labelFa: 'قلم دارای داده نامعلوم',
              rawAmount: '۱۰۰۰۰۰۰',
              unit: undefined,
              syntheticShareRatio: ExactRational.fromFraction(1n, 5n),
              subjectEligibleFact: knownFact(true),
            },
          ],
        },
        registry,
        { snapshotId: 'CASE-A12-v1', version: 1 }
      );

      const report = renderPersianTextReport(snapshot);

      expect(report).toContain('گزارش متنی نمونه فنی P0 — پروژه خمس‌یار (KhumsYar)');
      expect(report).toContain('فتوا، تأیید علمی، قبض رسمی دفتر یا مصالحه انجام‌شده نیست');
      expect(report).toContain('متن ورودی خام محفوظ: «۱۲٬۵۰۰٬۰۰۰»');
      expect(report).toContain('2500000 TOMAN (تومان)');
      expect(report).toContain('SYNTH-FIXTURE-P0/SIMPLE-SHARE/v1');
      expect(report).toContain('مصالحه در نرم‌افزار انجام یا صادر نمی‌شود');
      expect(report).toContain('1000000 TOMAN (تومان)');
      expect(report).toContain('داده ناقص / نامعلوم (بدون تبدیل به صفر)');
      expect(report).toContain('کل تکلیف قطعی نیست');
      expect(report).toContain('تعداد ردیف‌های باز/غیرمشمول جمع روشن: 2');
    });
  });
});
