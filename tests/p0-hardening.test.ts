import { describe, expect, it } from 'vitest';
import {
  AssetLedger,
  CURRENCY_METADATA,
  DeductionLedger,
  ExactRational,
  FIXED_TOMAN_TO_IRR_SCALE,
  SELECTED_MARAJI,
  SnapshotStore,
  SyntheticPackRegistry,
  computeDeterministicFingerprint,
  convertMoney,
  createDefaultSyntheticPacks,
  createMoney,
  evaluateSyntheticCase,
  knownFact,
  parseIsoDateToDayNumber,
  parseMoneyInput,
  renderPersianTextReport,
  resolveFactValue,
  sumMoneyAmounts,
  type ExchangeRateRecord,
  type SyntheticEvaluationRequest,
  type SyntheticMarjaPack,
  type TaqlidContext,
} from '../src/core/index.js';

function makeContext(
  overrides?: Partial<{
    primaryMarjaId: TaqlidContext['primaryMarjaId'];
    periodStartDate: string;
    periodEndDate: string;
    effectiveDate: string;
  }>
): TaqlidContext {
  return {
    primaryMarjaId: overrides?.primaryMarjaId ?? 'khamenei',
    effectiveDate: overrides?.effectiveDate ?? '2026-03-20',
    periodPolicy: {
      periodId: 'SYNTH-PERIOD-HARDENING',
      periodMode: 'single_annual',
      calendarSystem: 'jalali',
      periodStartDate: overrides?.periodStartDate ?? '2025-03-21',
      periodEndDate: overrides?.periodEndDate ?? '2026-03-20',
    },
  };
}

describe('P0 Hardening — 1. Runtime input validation (untrusted JSON/JS inputs)', () => {
  it('H-01: rejects malformed FactValue objects and never coerces missing/wrong-type known values to 0 or false', () => {
    const nullFact = resolveFactValue(null as never, { allowEstimated: false });
    expect(nullFact.resolved).toBe(false);
    if (!nullFact.resolved) {
      expect(nullFact.code).toBe('INVALID_FACT_STRUCTURE');
      expect(nullFact.reasonFa.length).toBeGreaterThan(0);
    }

    const missingValueFact = resolveFactValue({ status: 'known' } as never, {
      allowEstimated: false,
    });
    expect(missingValueFact.resolved).toBe(false);
    if (!missingValueFact.resolved) {
      expect(missingValueFact.code).toBe('INVALID_FACT_STRUCTURE');
    }

    const badStatusFact = resolveFactValue({ status: 'guessed', value: true } as never, {
      allowEstimated: true,
    });
    expect(badStatusFact.resolved).toBe(false);
    if (!badStatusFact.resolved) {
      expect(badStatusFact.code).toBe('INVALID_FACT_STRUCTURE');
    }

    const incompleteEstimate = resolveFactValue(
      { status: 'estimated_allowed', value: 100, basisNoteFa: '', ruleAllowingEstimateRef: '' } as never,
      { allowEstimated: true }
    );
    expect(incompleteEstimate.resolved).toBe(false);
    if (!incompleteEstimate.resolved) {
      expect(incompleteEstimate.code).toBe('INVALID_FACT_STRUCTURE');
    }

    // Engine must NOT coerce missing or string/numeric eligibility fact into false/0 or true!
    const registry = new SyntheticPackRegistry(createDefaultSyntheticPacks());
    const snap = evaluateSyntheticCase(
      {
        caseId: 'CASE-H01-FACT',
        evaluatedAt: '2026-03-20T00:00:00Z',
        taqlidContext: makeContext(),
        lines: [
          {
            kind: 'synthetic_simple_share',
            lineId: 'L-MISSING-VAL',
            labelFa: 'ورودی خراب از JSON بدون value',
            rawAmount: '5000000',
            unit: 'TOMAN',
            syntheticShareRatio: ExactRational.fromFraction(1n, 5n),
            subjectEligibleFact: { status: 'known' } as never,
          },
          {
            kind: 'synthetic_simple_share',
            lineId: 'L-STRING-BOOL',
            labelFa: 'ورودی رشته‌ای به جای boolean',
            rawAmount: '5000000',
            unit: 'TOMAN',
            syntheticShareRatio: ExactRational.fromFraction(1n, 5n),
            subjectEligibleFact: knownFact('false' as unknown as boolean),
          },
          {
            kind: 'synthetic_simple_share',
            lineId: 'L-BAD-MONEY-FACT',
            labelFa: 'مبلغ نامعتبر در amountFact',
            amountFact: knownFact({ amount: 5000, unit: 'TOMAN' } as never),
            syntheticShareRatio: ExactRational.fromFraction(1n, 5n),
            subjectEligibleFact: knownFact(true),
          },
        ],
      },
      registry,
      { snapshotId: 'CASE-H01-v1', version: 1 }
    );

    expect(snap.lines).toHaveLength(3);
    for (const line of snap.lines) {
      expect(line.resolutionStatus).toBe('incomplete_user_data');
      expect(line.calculatedAmount).toBeUndefined();
    }
    expect(snap.knownSubtotalsByCurrency).toHaveLength(0);
  });

  it('H-02: rejects non-string/malformed money inputs, unsupported currency identity conversions, and malformed or ambiguous FX rates', () => {
    const numRaw = parseMoneyInput(12345 as unknown as string, 'TOMAN');
    expect(numRaw.ok).toBe(false);
    if (!numRaw.ok) expect(numRaw.code).toBe('INVALID_AMOUNT');

    const objUnit = parseMoneyInput('1000', {} as unknown as string);
    expect(objUnit.ok).toBe(false);
    if (!objUnit.ok) expect(objUnit.code).toBe('UNSUPPORTED_UNIT');

    const trailingDot = ExactRational.parse('12.');
    expect(trailingDot.ok).toBe(false);
    if (!trailingDot.ok) expect(trailingDot.code).toBe('INVALID_FORMAT');

    const commaOnly = ExactRational.parse(',');
    expect(commaOnly.ok).toBe(false);
    if (!commaOnly.ok) expect(commaOnly.code).toBe('INVALID_FORMAT');

    const nonStringParse = ExactRational.parse(42 as unknown as string);
    expect(nonStringParse.ok).toBe(false);
    if (!nonStringParse.ok) expect(nonStringParse.code).toBe('INVALID_FORMAT');

    expect(() => createMoney(100 as unknown as ExactRational, 'TOMAN')).toThrow();
    expect(() => createMoney(ExactRational.ONE, 'BTC' as never)).toThrow();

    // Unsupported currency must NOT succeed on identity conversion
    const fakeIdentity = convertMoney(
      { amount: ExactRational.ONE, unit: 'BTC' as never },
      'BTC' as never
    );
    expect(fakeIdentity.ok).toBe(false);

    // Malformed rate (number instead of ExactRational from JSON) must return error cleanly, not throw
    const badFx = convertMoney(
      createMoney(ExactRational.fromInteger(10n), 'USD'),
      'IRR',
      [
        {
          rateId: 'BAD-FX',
          version: '1',
          fromUnit: 'USD',
          toUnit: 'IRR',
          rate: 600000 as unknown as ExactRational,
          effectiveDate: '2026-03-20',
          source: 'JSON',
          basis: 'synthetic_manual',
        },
      ]
    );
    expect(badFx.ok).toBe(false);
    if (!badFx.ok) expect(badFx.code).toBe('INVALID_EXCHANGE_RATE');

    // Duplicate conflicting directional FX rates must NOT silently pick the first
    const conflictingRates: readonly ExchangeRateRecord[] = [
      {
        rateId: 'FX-1',
        version: 'v1',
        fromUnit: 'USD',
        toUnit: 'IRR',
        rate: ExactRational.fromInteger(600_000n),
        effectiveDate: '2026-03-20',
        source: 'SYNTH-A',
        basis: 'synthetic_manual',
      },
      {
        rateId: 'FX-2',
        version: 'v2',
        fromUnit: 'USD',
        toUnit: 'IRR',
        rate: ExactRational.fromInteger(650_000n),
        effectiveDate: '2026-03-20',
        source: 'SYNTH-B',
        basis: 'synthetic_manual',
      },
    ];
    const ambigFx = convertMoney(
      createMoney(ExactRational.fromInteger(10n), 'USD'),
      'IRR',
      conflictingRates
    );
    expect(ambigFx.ok).toBe(false);
    if (!ambigFx.ok) expect(ambigFx.code).toBe('INVALID_EXCHANGE_RATE');

    // sumMoneyAmounts rejects malformed items cleanly
    const badSum = sumMoneyAmounts([{ amount: 10, unit: 'IRR' } as never]);
    expect(badSum.ok).toBe(false);
  });

  it('H-03: blocks colliding destinationLotId in AssetLedger.transferBetweenAccounts and validates lot/deduction inputs', () => {
    const ledger = new AssetLedger();
    ledger.addLot({
      lotId: 'LOT-A',
      accountId: 'ACC-A',
      labelFa: 'موجودی الف',
      originStatus: 'un_khumsed',
      initialAmount: createMoney(ExactRational.fromInteger(10_000n), 'TOMAN'),
      remainingAmount: createMoney(ExactRational.fromInteger(10_000n), 'TOMAN'),
    });
    ledger.addLot({
      lotId: 'LOT-B-EXISTING',
      accountId: 'ACC-B',
      labelFa: 'موجودی قبلی حساب ب',
      originStatus: 'khumsed',
      initialAmount: createMoney(ExactRational.fromInteger(7_000n), 'TOMAN'),
      remainingAmount: createMoney(ExactRational.fromInteger(7_000n), 'TOMAN'),
    });

    // Attempting to transfer into an existing destinationLotId must fail without overwriting LOT-B-EXISTING
    const collision = ledger.transferBetweenAccounts({
      eventId: 'TX-COLLIDE',
      occurredAt: '2026-03-10',
      sourceLotId: 'LOT-A',
      fromAccountId: 'ACC-A',
      toAccountId: 'ACC-B',
      destinationLotId: 'LOT-B-EXISTING',
      amount: createMoney(ExactRational.fromInteger(3_000n), 'TOMAN'),
    });
    expect(collision.ok).toBe(false);
    if (!collision.ok) {
      expect(collision.code).toBe('DUPLICATE_DESTINATION_LOT_ID');
    }
    // Total balance (10,000 + 7,000 = 17,000) must remain completely intact
    expect(ledger.getTotalBalanceForUnit('TOMAN').toExactDisplayString()).toBe('17000');
    expect(ledger.getLot('LOT-B-EXISTING')?.remainingAmount.amount.toExactDisplayString()).toBe('7000');

    // Invalid lot inputs rejected
    expect(() =>
      ledger.addLot({
        lotId: '   ',
        accountId: 'ACC-A',
        labelFa: 'خالی',
        originStatus: 'khumsed',
        initialAmount: createMoney(ExactRational.fromInteger(100n), 'TOMAN'),
        remainingAmount: createMoney(ExactRational.fromInteger(100n), 'TOMAN'),
      })
    ).toThrow();
    expect(() =>
      ledger.addLot({
        lotId: 'LOT-OVER',
        accountId: 'ACC-A',
        labelFa: 'مانده بیشتر از اولیه',
        originStatus: 'khumsed',
        initialAmount: createMoney(ExactRational.fromInteger(100n), 'TOMAN'),
        remainingAmount: createMoney(ExactRational.fromInteger(200n), 'TOMAN'),
      })
    ).toThrow();

    // DeductionLedger rejects blank ID and negative balance
    const ded = new DeductionLedger();
    const blankDed = ded.applyDeduction({
      deductionId: '   ',
      targetLineId: 'L1',
      currentBalance: createMoney(ExactRational.fromInteger(1000n), 'TOMAN'),
      deductionAmount: createMoney(ExactRational.fromInteger(100n), 'TOMAN'),
      reasonFa: 'تست',
    });
    expect(blankDed.ok).toBe(false);
  });

  it('H-04 & H-05: handles unknown marja, invalid share ratio, negative settlement base, unknown scenarioKind, duplicate lineId, and unknown line.kind cleanly', () => {
    const registry = new SyntheticPackRegistry(createDefaultSyntheticPacks());

    // Unknown marjaId from JSON must return out_of_pack_coverage (and render report safely without crashing)
    const unknownMarjaSnap = evaluateSyntheticCase(
      {
        caseId: 'CASE-UNKNOWN-MARJA',
        evaluatedAt: '2026-03-20T00:00:00Z',
        taqlidContext: makeContext({ primaryMarjaId: 'unknown_marja' as never }),
        lines: [
          {
            kind: 'synthetic_simple_share',
            lineId: 'L1',
            labelFa: 'تست مرجع نامعتبر',
            rawAmount: '1000',
            unit: 'TOMAN',
            syntheticShareRatio: ExactRational.fromFraction(1n, 5n),
            subjectEligibleFact: knownFact(true),
          },
        ],
      },
      registry,
      { snapshotId: 'CASE-UNKNOWN-MARJA-v1', version: 1 }
    );
    expect(unknownMarjaSnap.lines[0]?.resolutionStatus).toBe('out_of_pack_coverage');
    expect(unknownMarjaSnap.lines[0]?.calculatedAmount).toBeUndefined();
    expect(() => renderPersianTextReport(unknownMarjaSnap)).not.toThrow();

    // Runtime validation inside lines: bad ratio, negative settlement base, unknown scenarioKind, non-boolean plan, duplicate lineId, unknown kind
    const snap = evaluateSyntheticCase(
      {
        caseId: 'CASE-H05-LINES',
        evaluatedAt: '2026-03-20T00:00:00Z',
        taqlidContext: makeContext(),
        lines: [
          {
            kind: 'synthetic_simple_share',
            lineId: 'L-NEG-RATIO',
            labelFa: 'نسبت منفی',
            rawAmount: '1000',
            unit: 'TOMAN',
            syntheticShareRatio: ExactRational.fromFraction(-1n, 5n),
            subjectEligibleFact: knownFact(true),
          },
          {
            kind: 'synthetic_simple_share',
            lineId: 'L-GT1-RATIO',
            labelFa: 'نسبت بیشتر از یک',
            rawAmount: '1000',
            unit: 'TOMAN',
            syntheticShareRatio: ExactRational.fromFraction(6n, 5n),
            subjectEligibleFact: knownFact(true),
          },
          {
            kind: 'synthetic_external_settlement_estimate',
            lineId: 'L-NEG-SETTLE-BASE',
            labelFa: 'مبنای منفی مصالحه',
            scenarioKind: 'unknown_duration_synthetic_tenth',
            baseAmountFact: knownFact(createMoney(ExactRational.fromInteger(-1000n), 'TOMAN')),
            adjustmentFactorFact: knownFact(ExactRational.ONE),
          },
          {
            kind: 'synthetic_external_settlement_estimate',
            lineId: 'L-BAD-SCENARIO',
            labelFa: 'سناریوی نامعتبر از JSON',
            scenarioKind: 'unrecognized_scenario' as never,
            baseAmountFact: knownFact(createMoney(ExactRational.fromInteger(1000n), 'TOMAN')),
            adjustmentFactorFact: knownFact(ExactRational.ONE),
          },
          {
            kind: 'synthetic_external_settlement_estimate',
            lineId: 'L-STR-EQUAL',
            labelFa: 'areInstallmentsEqual رشته‌ای',
            scenarioKind: 'twelve_equal_installments_synthetic_1_120',
            baseAmountFact: knownFact(createMoney(ExactRational.fromInteger(120_000n), 'TOMAN')),
            adjustmentFactorFact: knownFact(ExactRational.ONE),
            installmentPlan: {
              totalInstallments: 12,
              areInstallmentsEqual: 'true' as unknown as boolean,
              doubtfulInstallmentCount: 1,
            },
          },
          {
            kind: 'synthetic_simple_share',
            lineId: 'L-DUP-ID',
            labelFa: 'ردیف اصلی',
            rawAmount: '5000',
            unit: 'TOMAN',
            syntheticShareRatio: ExactRational.fromFraction(1n, 5n),
            subjectEligibleFact: knownFact(true),
          },
          {
            kind: 'synthetic_simple_share',
            lineId: 'L-DUP-ID',
            labelFa: 'ردیف با شناسه تکراری',
            rawAmount: '5000',
            unit: 'TOMAN',
            syntheticShareRatio: ExactRational.fromFraction(1n, 5n),
            subjectEligibleFact: knownFact(true),
          },
          {
            kind: 'unknown_line_kind',
            lineId: 'L-UNKNOWN-KIND',
            labelFa: 'نوع ردیف ناشناخته',
          } as never,
        ],
      },
      registry,
      { snapshotId: 'CASE-H05-v1', version: 1 }
    );

    expect(snap.lines[0]?.resolutionStatus).toBe('incomplete_user_data');
    expect(snap.lines[0]?.reasonCodes).toContain('INVALID_SHARE_RATIO');
    expect(snap.lines[1]?.resolutionStatus).toBe('incomplete_user_data');
    expect(snap.lines[1]?.reasonCodes).toContain('INVALID_SHARE_RATIO');

    expect(snap.lines[2]?.resolutionStatus).toBe('requires_human_authority');
    expect(snap.lines[2]?.externalReferralEstimate).toBeUndefined();
    expect(snap.lines[2]?.reasonCodes).toContain('NEGATIVE_BASE_NOT_ALLOWED');

    expect(snap.lines[3]?.resolutionStatus).toBe('requires_human_authority');
    expect(snap.lines[3]?.externalReferralEstimate).toBeUndefined();
    expect(snap.lines[3]?.reasonCodes).toContain('INVALID_SCENARIO_KIND');

    expect(snap.lines[4]?.resolutionStatus).toBe('requires_human_authority');
    expect(snap.lines[4]?.externalReferralEstimate).toBeUndefined();
    expect(snap.lines[4]?.reasonCodes).toContain('ONE_OVER_120_NOT_APPLICABLE_NON_STANDARD_PLAN');

    // First L-DUP-ID covered (1000 TOMAN), second L-DUP-ID blocked without double-summing
    expect(snap.lines[5]?.resolutionStatus).toBe('covered');
    expect(snap.lines[6]?.resolutionStatus).toBe('incomplete_user_data');
    expect(snap.lines[6]?.reasonCodes).toContain('DUPLICATE_LINE_ID');
    expect(snap.lines[6]?.calculatedAmount).toBeUndefined();
    expect(snap.knownSubtotalsByCurrency).toHaveLength(1);
    expect(snap.knownSubtotalsByCurrency[0]?.exactAmount.toExactDisplayString()).toBe('1000');

    expect(snap.lines[7]?.resolutionStatus).toBe('incomplete_user_data');
    expect(snap.lines[7]?.reasonCodes).toContain('UNSUPPORTED_LINE_KIND');
  });
});

describe('P0 Hardening — 2. Dates, leap years, month/year crossings, and timezone independence', () => {
  it('H-06: validates leap years, century non-leap years, invalid dates, non-string inputs, and 0001..9999 deterministically', () => {
    expect(parseIsoDateToDayNumber(null as unknown as string)).toBeNull();
    expect(parseIsoDateToDayNumber(20260320 as unknown as string)).toBeNull();
    expect(parseIsoDateToDayNumber('2026-03-20T00:00:00Z')).toBeNull();
    expect(parseIsoDateToDayNumber('2025-02-29')).toBeNull(); // non-leap year
    expect(parseIsoDateToDayNumber('1900-02-29')).toBeNull(); // century non-leap
    expect(parseIsoDateToDayNumber('2026-04-31')).toBeNull();
    expect(parseIsoDateToDayNumber('2026-00-10')).toBeNull();
    expect(parseIsoDateToDayNumber('2026-13-01')).toBeNull();

    // Leap years 2024 and 2000 are valid; day arithmetic across Feb 28 -> Feb 29 -> Mar 1 is exact
    const feb28_2024 = parseIsoDateToDayNumber('2024-02-28');
    const feb29_2024 = parseIsoDateToDayNumber('2024-02-29');
    const mar01_2024 = parseIsoDateToDayNumber('2024-03-01');
    expect(feb28_2024).not.toBeNull();
    expect(feb29_2024).toBe(feb28_2024! + 1);
    expect(mar01_2024).toBe(feb29_2024! + 1);
    expect(parseIsoDateToDayNumber('2000-02-29')).not.toBeNull();

    // Exact Unix-epoch civil day numbers (pure integer arithmetic, zero host-timezone dependence)
    expect(parseIsoDateToDayNumber('1970-01-01')).toBe(0);
    expect(parseIsoDateToDayNumber('2024-02-29')).toBe(19782);
    expect(parseIsoDateToDayNumber('2026-03-20')).toBe(20532);

    // Year 0050 must NOT be mangled to 1950 by JS Date.UTC quirk
    expect(parseIsoDateToDayNumber('0050-01-01')).not.toBeNull();
    expect(parseIsoDateToDayNumber('0050-01-02')).toBe(parseIsoDateToDayNumber('0050-01-01')! + 1);
  });

  it('H-06: handles leap-year crossing, year-end crossing (Dec -> Jan), day -1/0/+5/+6, and invalid period range', () => {
    const registry = new SyntheticPackRegistry(createDefaultSyntheticPacks());

    // Leap year: 2024-02-26 -> +5 days is 2024-03-02, +6 days is 2024-03-03
    const leapSnap = evaluateSyntheticCase(
      {
        caseId: 'CASE-LEAP-2024',
        evaluatedAt: '2024-02-26T00:00:00Z',
        taqlidContext: makeContext({
          periodStartDate: '2023-02-27',
          periodEndDate: '2024-02-26',
          effectiveDate: '2024-02-26',
        }),
        lines: [
          {
            kind: 'synthetic_installment_window_5d',
            lineId: 'L-LEAP',
            labelFa: 'عبور از ۲۹ فوریه سال کبیسه',
            yearEndBalance: createMoney(ExactRational.fromInteger(10_000n), 'TOMAN'),
            installments: [
              {
                installmentId: 'INST-D0',
                labelFa: 'روز صفر (خود سرسال)',
                dueDate: '2024-02-26',
                amount: createMoney(ExactRational.fromInteger(1_000n), 'TOMAN'),
              },
              {
                installmentId: 'INST-D5-LEAP',
                labelFa: 'روز پنجم با عبور از ۲۹ فوریه',
                dueDate: '2024-03-02',
                amount: createMoney(ExactRational.fromInteger(2_000n), 'TOMAN'),
              },
              {
                installmentId: 'INST-D6-LEAP',
                labelFa: 'روز ششم با عبور از ۲۹ فوریه',
                dueDate: '2024-03-03',
                amount: createMoney(ExactRational.fromInteger(3_000n), 'TOMAN'),
              },
            ],
          },
        ],
      },
      registry,
      { snapshotId: 'CASE-LEAP-2024-v1', version: 1 }
    );
    expect(leapSnap.lines[0]?.resolutionStatus).toBe('covered');
    expect(leapSnap.lines[0]?.calculatedAmount?.amount.toExactDisplayString()).toBe('7000');
    expect(leapSnap.lines[0]?.reasonCodes).toContain('DEDUCTED_WITHIN_5D:INST-D0');
    expect(leapSnap.lines[0]?.reasonCodes).toContain('DEDUCTED_WITHIN_5D:INST-D5-LEAP');
    expect(leapSnap.lines[0]?.reasonCodes).toContain('OUTSIDE_5D_WINDOW:INST-D6-LEAP');

    // Year crossing: 2025-12-28 -> +5 days is 2026-01-02, +6 days is 2026-01-03, -1 day is 2025-12-27
    const yearCrossSnap = evaluateSyntheticCase(
      {
        caseId: 'CASE-YEAR-CROSS',
        evaluatedAt: '2025-12-28T00:00:00Z',
        taqlidContext: makeContext({
          periodStartDate: '2024-12-29',
          periodEndDate: '2025-12-28',
          effectiveDate: '2025-12-28',
        }),
        lines: [
          {
            kind: 'synthetic_installment_window_5d',
            lineId: 'L-YC',
            labelFa: 'عبور از پایان سال میلادی',
            yearEndBalance: createMoney(ExactRational.fromInteger(10_000n), 'TOMAN'),
            installments: [
              {
                installmentId: 'INST-BEFORE',
                labelFa: 'روز قبل از سرسال',
                dueDate: '2025-12-27',
                amount: createMoney(ExactRational.fromInteger(500n), 'TOMAN'),
              },
              {
                installmentId: 'INST-JAN2',
                labelFa: 'روز پنجم در سال جدید',
                dueDate: '2026-01-02',
                amount: createMoney(ExactRational.fromInteger(1_500n), 'TOMAN'),
              },
              {
                installmentId: 'INST-JAN3',
                labelFa: 'روز ششم در سال جدید',
                dueDate: '2026-01-03',
                amount: createMoney(ExactRational.fromInteger(2_500n), 'TOMAN'),
              },
            ],
          },
        ],
      },
      registry,
      { snapshotId: 'CASE-YEAR-CROSS-v1', version: 1 }
    );
    expect(yearCrossSnap.lines[0]?.resolutionStatus).toBe('covered');
    expect(yearCrossSnap.lines[0]?.calculatedAmount?.amount.toExactDisplayString()).toBe('8500');
    expect(yearCrossSnap.lines[0]?.reasonCodes).toContain('BEFORE_YEAR_END:INST-BEFORE');
    expect(yearCrossSnap.lines[0]?.reasonCodes).toContain('DEDUCTED_WITHIN_5D:INST-JAN2');
    expect(yearCrossSnap.lines[0]?.reasonCodes).toContain('OUTSIDE_5D_WINDOW:INST-JAN3');

    // Invalid period range (start > end) halted cleanly
    const badRangeSnap = evaluateSyntheticCase(
      {
        caseId: 'CASE-BAD-RANGE',
        evaluatedAt: '2026-03-20T00:00:00Z',
        taqlidContext: makeContext({
          periodStartDate: '2026-04-01',
          periodEndDate: '2026-03-20',
        }),
        lines: [
          {
            kind: 'synthetic_installment_window_5d',
            lineId: 'L-BAD-RANGE',
            labelFa: 'بازه معکوس دوره',
            yearEndBalance: createMoney(ExactRational.fromInteger(5_000n), 'TOMAN'),
            installments: [],
          },
        ],
      },
      registry,
      { snapshotId: 'CASE-BAD-RANGE-v1', version: 1 }
    );
    expect(badRangeSnap.lines[0]?.resolutionStatus).toBe('incomplete_user_data');
    expect(badRangeSnap.lines[0]?.reasonCodes).toContain('INVALID_PERIOD_RANGE');
  });
});

describe('P0 Hardening — 3. Deep immutability & history protection without freezing caller inputs', () => {
  it('H-04: isolates SyntheticPackRegistry internal packs from caller mutation without freezing caller objects', () => {
    const callerPack: SyntheticMarjaPack = {
      packId: 'SYNTH-PACK-KHAMENEI-MUT',
      marjaId: 'khamenei',
      packVersion: '0.1.0-synthetic-p0',
      packKind: 'SYNTHETIC_P0_TEST_PACK',
      isRealFatwa: false,
      coverageStatus: 'covered_synthetic',
      supportedPeriodModes: ['single_annual'],
      rules: [
        {
          ruleId: 'SYNTH-RULE-MUT-01',
          topicId: 'SYNTH_TOPIC_SIMPLE_SHARE',
          titleFa: 'قاعده آزمایشی',
          syntheticSourceRef: 'SYNTH-REF/v1',
          isSyntheticTestRule: true,
          allowsEstimatedFacts: false,
          requiresExternalAuthorizedVakil: false,
        },
      ],
    };

    const registry = new SyntheticPackRegistry([callerPack]);

    // Caller's own object must NOT have been frozen
    expect(Object.isFrozen(callerPack)).toBe(false);
    expect(Object.isFrozen(callerPack.rules)).toBe(false);

    // Mutate caller's pack & nested rules after registration
    Reflect.set(callerPack, 'packVersion', '9.9.9-hacked');
    (callerPack.rules as unknown[]).length = 0;

    const stored = registry.getPackForMarja('khamenei')!;
    expect(stored.packVersion).toBe('0.1.0-synthetic-p0');
    expect(stored.rules).toHaveLength(1);
    expect(Object.isFrozen(stored)).toBe(true);
    expect(Object.isFrozen(stored.rules)).toBe(true);
    expect(Object.isFrozen(stored.rules[0])).toBe(true);
  });

  it('H-03 & H-05: freezes direct evaluateSyntheticCase output, transfer/deduction results, ExactRational, and exported constants without freezing caller inputs', () => {
    const callerContext = makeContext();
    const callerAmount = createMoney(ExactRational.fromInteger(5000n), 'TOMAN');
    const registry = new SyntheticPackRegistry(createDefaultSyntheticPacks());

    const snap = evaluateSyntheticCase(
      {
        caseId: 'CASE-DIRECT-FREEZE',
        evaluatedAt: '2026-03-20T00:00:00Z',
        taqlidContext: callerContext,
        lines: [
          {
            kind: 'synthetic_simple_share',
            lineId: 'L1',
            labelFa: 'تست فریز مستقیم',
            amountFact: knownFact(callerAmount),
            syntheticShareRatio: ExactRational.fromFraction(1n, 5n),
            subjectEligibleFact: knownFact(true),
          },
        ],
      },
      registry,
      { snapshotId: 'CASE-DIRECT-v1', version: 1 }
    );

    // Caller's own inputs remain mutable
    expect(Object.isFrozen(callerContext)).toBe(false);
    expect(Object.isFrozen(callerAmount)).toBe(false);
    Reflect.set(callerContext.periodPolicy, 'periodId', 'mutated-by-caller');
    Reflect.set(callerAmount, 'unit', 'USD');

    // Direct snapshot is deeply frozen and unaffected
    expect(Object.isFrozen(snap)).toBe(true);
    expect(Object.isFrozen(snap.taqlidContext.periodPolicy)).toBe(true);
    expect(snap.taqlidContext.periodPolicy.periodId).toBe('SYNTH-PERIOD-HARDENING');
    expect(snap.lines[0]?.baseAmount?.unit).toBe('TOMAN');

    // Transfer & deduction return frozen owned records while leaving caller params mutable
    const ledger = new AssetLedger();
    ledger.addLot({
      lotId: 'L-1',
      accountId: 'A1',
      labelFa: 'مبدا',
      originStatus: 'un_khumsed',
      initialAmount: createMoney(ExactRational.fromInteger(1000n), 'TOMAN'),
      remainingAmount: createMoney(ExactRational.fromInteger(1000n), 'TOMAN'),
    });
    const txAmount = createMoney(ExactRational.fromInteger(400n), 'TOMAN');
    const txRes = ledger.transferBetweenAccounts({
      eventId: 'EV-1',
      occurredAt: '2026-03-10',
      sourceLotId: 'L-1',
      fromAccountId: 'A1',
      toAccountId: 'A2',
      destinationLotId: 'L-2',
      amount: txAmount,
    });
    expect(Object.isFrozen(txAmount)).toBe(false);
    expect(txRes.ok).toBe(true);
    if (txRes.ok) {
      expect(Object.isFrozen(txRes.event)).toBe(true);
      expect(Object.isFrozen(txRes.createdDestinationLot)).toBe(true);
      Reflect.set(txAmount, 'unit', 'EUR');
      expect(txRes.event.amount.unit).toBe('TOMAN');
    }

    const ded = new DeductionLedger();
    const dedAmount = createMoney(ExactRational.fromInteger(200n), 'TOMAN');
    const dedRes = ded.applyDeduction({
      deductionId: 'D-1',
      targetLineId: 'L1',
      currentBalance: createMoney(ExactRational.fromInteger(1000n), 'TOMAN'),
      deductionAmount: dedAmount,
      reasonFa: 'تست',
    });
    expect(Object.isFrozen(dedAmount)).toBe(false);
    expect(dedRes.ok).toBe(true);
    if (dedRes.ok) {
      expect(Object.isFrozen(dedRes.applied)).toBe(true);
      Reflect.set(dedAmount, 'unit', 'USD');
      expect(dedRes.applied.amount.unit).toBe('TOMAN');
    }

    // ExactRational instances and exported constant registries are frozen
    expect(Object.isFrozen(ExactRational.ONE)).toBe(true);
    expect(Object.isFrozen(SELECTED_MARAJI)).toBe(true);
    expect(Object.isFrozen(SELECTED_MARAJI.khamenei)).toBe(true);
    expect(Object.isFrozen(CURRENCY_METADATA.TOMAN)).toBe(true);
    expect(Object.isFrozen(FIXED_TOMAN_TO_IRR_SCALE)).toBe(true);
  });
});

describe('P0 Hardening — 4. Determinism, reproducibility & versioning separation', () => {
  it('H-07: separates execution timestamp & snapshot ID from arithmetic result/fingerprint and detects pack rule changes even under same version', () => {
    const registry = new SyntheticPackRegistry(createDefaultSyntheticPacks());
    const baseRequest: SyntheticEvaluationRequest = {
      caseId: 'CASE-DET',
      evaluatedAt: '2026-03-20T08:00:00Z',
      taqlidContext: makeContext(),
      lines: [
        {
          kind: 'synthetic_simple_share',
          lineId: 'L1',
          labelFa: 'آزمون تکرارپذیری',
          rawAmount: '12,000,000',
          unit: 'TOMAN',
          syntheticShareRatio: ExactRational.fromFraction(1n, 5n),
          subjectEligibleFact: knownFact(true),
        },
      ],
    };

    const runA = evaluateSyntheticCase(baseRequest, registry, {
      snapshotId: 'SNAP-A',
      version: 1,
    });
    const runB = evaluateSyntheticCase(
      { ...baseRequest, evaluatedAt: '2026-04-01T23:59:59Z' },
      registry,
      { snapshotId: 'SNAP-B', version: 9 }
    );

    // Metadata differs, calculation & trace & fingerprint are 100% identical
    expect(runA.snapshotId).not.toBe(runB.snapshotId);
    expect(runA.createdAt).not.toBe(runB.createdAt);
    expect(runA.inputFingerprint).toBe(runB.inputFingerprint);
    expect(runA.lines).toEqual(runB.lines);
    expect(runA.knownSubtotalsByCurrency).toEqual(runB.knownSubtotalsByCurrency);

    // Changing effective pack rule content under the same packVersion MUST change fingerprint
    const packs = createDefaultSyntheticPacks();
    const tweakedPack: SyntheticMarjaPack = {
      ...packs[0]!,
      rules: packs[0]!.rules.map((r) =>
        r.topicId === 'SYNTH_TOPIC_SIMPLE_SHARE'
          ? { ...r, allowsEstimatedFacts: true }
          : r
      ),
    };
    const registryTweaked = new SyntheticPackRegistry([tweakedPack, ...packs.slice(1)]);
    const runTweaked = evaluateSyntheticCase(baseRequest, registryTweaked, {
      snapshotId: 'SNAP-C',
      version: 2,
    });
    expect(runTweaked.inputFingerprint).not.toBe(runA.inputFingerprint);

    // canonicalStringify handles raw BigInt without throwing and avoids string/ExactRational collision
    expect(() => computeDeterministicFingerprint({ big: 123456789012345678901234567890n })).not.toThrow();
    expect(computeDeterministicFingerprint(ExactRational.fromFraction(1n, 3n))).not.toBe(
      computeDeterministicFingerprint('RATIONAL:1/3')
    );

    // SnapshotStore rejects empty caseId
    const store = new SnapshotStore();
    expect(() =>
      store.evaluateAndRecord({ ...baseRequest, caseId: '   ' }, registry)
    ).toThrow();
  });
});

describe('P0 Hardening — 5. Exact arithmetic boundary tests (large numbers, decimals, fractions, div-by-zero)', () => {
  it('handles huge BigInt amounts (> Number.MAX_SAFE_INTEGER), deep decimals, negative signs, and division by zero cleanly', () => {
    const huge = ExactRational.parse('999999999999999999999999999999.1234567890123456789');
    expect(huge.ok).toBe(true);
    if (huge.ok) {
      const doubled = huge.value.add(huge.value);
      expect(doubled.sub(huge.value).equals(huge.value)).toBe(true);
      expect(huge.value.toExactDecimalString()).toBe(
        '999999999999999999999999999999.1234567890123456789'
      );
    }

    // Exact fractional sum: 1/7 + 2/7 + 4/7 === 1 exactly
    const sumSevenths = ExactRational.fromFraction(1n, 7n)
      .add(ExactRational.fromFraction(2n, 7n))
      .add(ExactRational.fromFraction(4n, 7n));
    expect(sumSevenths.equals(ExactRational.ONE)).toBe(true);
    expect(ExactRational.fromFraction(1n, 7n).toExactDecimalString()).toBeNull();
    expect(ExactRational.fromFraction(1n, 7n).toExactDisplayString()).toBe('1/7');

    // Negative zero normalization & negative denominator normalization
    const negZero = ExactRational.parse('-0.000');
    expect(negZero.ok).toBe(true);
    if (negZero.ok) {
      expect(negZero.value.isZero()).toBe(true);
      expect(negZero.value.isNegative()).toBe(false);
      expect(negZero.value.toExactDisplayString()).toBe('0');
    }
    const negBoth = ExactRational.fromFraction(-3n, -6n);
    expect(negBoth.toFractionString()).toBe('1/2');
    expect(negBoth.toExactDecimalString()).toBe('0.5');

    // Division by zero & invalid runtime rational arguments throw clearly
    expect(() => ExactRational.fromFraction(1n, 0n)).toThrow(RangeError);
    expect(() => ExactRational.ONE.div(ExactRational.ZERO)).toThrow(RangeError);
    expect(() => ExactRational.fromInteger(10 as unknown as bigint)).toThrow(TypeError);
    expect(() => ExactRational.ONE.add(1 as unknown as ExactRational)).toThrow(TypeError);

    const zeroDenParse = ExactRational.parse('5/0');
    expect(zeroDenParse.ok).toBe(false);
    if (!zeroDenParse.ok) expect(zeroDenParse.code).toBe('ZERO_DENOMINATOR');
  });
});
