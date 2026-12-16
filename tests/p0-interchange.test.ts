import { describe, expect, it } from 'vitest';
import {
  AssetLedger,
  DeductionLedger,
  ExactRational,
  NON_CRYPTOGRAPHIC_FINGERPRINT_NOTE,
  P0_INTERCHANGE_FORMAT_ID,
  P0_INTERCHANGE_SCHEMA_VERSION,
  SELECTED_MARAJI_IDS,
  SnapshotStore,
  SyntheticPackRegistry,
  UNVERIFIED_IMPORTED_REPORT_STATUS,
  createDefaultSyntheticPacks,
  createMoney,
  decodeExactBigInt,
  decodeInterchangeJson,
  encodeCalculationReportJson,
  encodeCaseInputJson,
  encodeExactBigInt,
  encodeWorkspaceBundleJson,
  estimatedAllowedFact,
  evaluateSyntheticCase,
  exportAssetLedgerData,
  exportDeductionLedgerData,
  knownFact,
  restoreWorkspaceStateFromJson,
  unknownFact,
  verifyImportedSnapshot,
  type ExchangeRateRecord,
  type SyntheticEvaluationRequest,
  type SyntheticMarjaPack,
  type SyntheticWorkspaceState,
  type TaqlidContext,
} from '../src/core/index.js';

function makeContext(overrides?: Partial<TaqlidContext>): TaqlidContext {
  return {
    primaryMarjaId: overrides?.primaryMarjaId ?? 'khamenei',
    baqaPermissionMarjaId: overrides?.baqaPermissionMarjaId,
    precautionFallbackMarjaId: overrides?.precautionFallbackMarjaId,
    effectiveDate: overrides?.effectiveDate ?? '2026-03-20',
    periodPolicy: overrides?.periodPolicy ?? {
      periodId: 'SYNTH-PERIOD-JSON-01',
      periodMode: 'single_annual',
      calendarSystem: 'jalali',
      periodStartDate: '2025-03-21',
      periodEndDate: '2026-03-20',
    },
  };
}

function makeRichCaseInput(): SyntheticEvaluationRequest {
  const rates: ExchangeRateRecord[] = [
    {
      rateId: 'SYNTH-FX-USD-IRR-01',
      version: '1.0.0-synth',
      fromUnit: 'USD',
      toUnit: 'IRR',
      rate: ExactRational.fromFraction(600_000_001n, 1n),
      effectiveDate: '2026-03-20',
      source: 'SYNTHETIC-FIXTURE-RATE',
      basis: 'synthetic_manual',
    },
  ];

  return {
    caseId: 'CASE-INTERCHANGE-01',
    evaluatedAt: '2026-03-20T12:00:00Z',
    taqlidContext: makeContext({
      primaryMarjaId: 'khamenei',
      precautionFallbackMarjaId: 'sistani',
    }),
    exchangeRates: rates,
    lines: [
      {
        kind: 'synthetic_simple_share',
        lineId: 'L-EXACT-THIRD',
        labelFa: 'آزمون کسر تکرارشونده ۱/۳ و عدد بزرگ',
        amountFact: knownFact(
          createMoney(
            ExactRational.fromFraction(999_999_999_999_999_999_999_999_999n, 1n),
            'TOMAN',
            '999999999999999999999999999'
          ),
          'DOC-SYNTH-01'
        ),
        syntheticShareRatio: ExactRational.fromFraction(1n, 3n),
        subjectEligibleFact: knownFact(true, 'ELIG-SYNTH-01'),
      },
      {
        kind: 'synthetic_simple_share',
        lineId: 'L-ESTIMATED-FACT',
        labelFa: 'آزمون داده تخمینی مجاز',
        amountFact: estimatedAllowedFact(
          createMoney(ExactRational.fromFraction(10_000n, 3n), 'IRR'),
          'تخمین صرفاً آزمایشی برای بررسی حفظ فراداده',
          'SYNTH-EST-ALLOW-REF-01'
        ),
        syntheticShareRatio: ExactRational.fromFraction(1n, 5n),
        subjectEligibleFact: knownFact(true),
      },
      {
        kind: 'synthetic_simple_share',
        lineId: 'L-UNKNOWN-FACT',
        labelFa: 'آزمون داده نامعلوم بدون تبدیل به صفر یا false',
        amountFact: unknownFact('مبلغ این ردیف نامعلوم است.'),
        syntheticShareRatio: ExactRational.fromFraction(1n, 5n),
        subjectEligibleFact: unknownFact('شمول این ردیف نامعلوم است.'),
      },
      {
        kind: 'synthetic_external_settlement_estimate',
        lineId: 'L-SETTLE-120',
        labelFa: 'برآورد مصالحه بیرونی ۱/۱۲۰',
        scenarioKind: 'twelve_equal_installments_synthetic_1_120',
        baseAmountFact: knownFact(createMoney(ExactRational.fromInteger(120_000_000n), 'TOMAN')),
        adjustmentFactorFact: knownFact(ExactRational.fromFraction(6n, 5n)),
        installmentPlan: {
          totalInstallments: 12,
          areInstallmentsEqual: true,
          doubtfulInstallmentCount: 1,
        },
      },
      {
        kind: 'synthetic_installment_window_5d',
        lineId: 'L-WINDOW-5D',
        labelFa: 'آزمون مرز ۵ روز پس از سرسال',
        yearEndBalance: createMoney(ExactRational.fromInteger(50_000_000n), 'TOMAN'),
        installments: [
          {
            installmentId: 'INST-D5',
            labelFa: 'قسط روز پنجم',
            dueDate: '2026-03-25',
            amount: createMoney(ExactRational.fromInteger(5_000_000n), 'TOMAN'),
          },
        ],
      },
      {
        kind: 'synthetic_mixed_pool',
        lineId: 'L-MIXED',
        labelFa: 'حساب با منشأ مختلط',
        accountId: 'ACC-MIX-01',
        distinctOrigins: ['khumsed', 'un_khumsed'],
      },
    ],
  };
}

function makeRichLedgers(): { assetLedger: AssetLedger; deductionLedger: DeductionLedger } {
  const assetLedger = new AssetLedger();
  assetLedger.addLot({
    lotId: 'LOT-ROOT-1',
    accountId: 'ACC-1',
    labelFa: 'موجودی اولیه مصنوعی',
    originStatus: 'un_khumsed',
    initialAmount: createMoney(ExactRational.fromFraction(10_000_000_000_000_000_000n, 3n), 'TOMAN'),
    remainingAmount: createMoney(ExactRational.fromFraction(10_000_000_000_000_000_000n, 3n), 'TOMAN'),
  });
  const tx1 = assetLedger.transferBetweenAccounts({
    eventId: 'TX-1',
    occurredAt: '2026-03-01',
    sourceLotId: 'LOT-ROOT-1',
    fromAccountId: 'ACC-1',
    toAccountId: 'ACC-2',
    destinationLotId: 'LOT-CHILD-1',
    amount: createMoney(ExactRational.fromFraction(4_000_000_000_000_000_000n, 3n), 'TOMAN'),
    labelFa: 'بخش منتقل‌شده به حساب دوم',
  });
  expect(tx1.ok).toBe(true);

  const tx2 = assetLedger.transferBetweenAccounts({
    eventId: 'TX-2',
    occurredAt: '2026-03-05',
    sourceLotId: 'LOT-CHILD-1',
    fromAccountId: 'ACC-2',
    toAccountId: 'ACC-3',
    destinationLotId: 'LOT-GRANDCHILD-1',
    amount: createMoney(ExactRational.fromFraction(1_000_000_000_000_000_000n, 3n), 'TOMAN'),
  });
  expect(tx2.ok).toBe(true);

  const deductionLedger = new DeductionLedger();
  const ded = deductionLedger.applyDeduction({
    deductionId: 'DED-JSON-01',
    targetLineId: 'L-WINDOW-5D',
    currentBalance: createMoney(ExactRational.fromInteger(50_000_000n), 'TOMAN'),
    deductionAmount: createMoney(ExactRational.fromInteger(5_000_000n), 'TOMAN'),
    reasonFa: 'کسر قسط آزمایشی',
  });
  expect(ded.ok).toBe(true);

  return { assetLedger, deductionLedger };
}

describe('P0 Data Interchange — 1. Exact round-trip, BigInt/ExactRational precision & 3 FactValue states', () => {
  it('round-trips synthetic_case_input preserving huge BigInt, 1/3 repeating fractions, units, and all 3 FactValue statuses without Number loss', () => {
    const hugeBig = 9876543210987654321098765432109876543210n;
    expect(decodeExactBigInt(encodeExactBigInt(hugeBig))).toBe(hugeBig);

    const caseInput = makeRichCaseInput();
    const { assetLedger, deductionLedger } = makeRichLedgers();
    const packs = createDefaultSyntheticPacks();

    const json = encodeCaseInputJson(
      {
        caseInput,
        expectedPackVersions: {
          'SYNTH-PACK-KHAMENEI-P0': '0.1.0-synthetic-p0',
        },
        syntheticPacks: packs,
        assetLedger: exportAssetLedgerData(assetLedger),
        deductionLedger: exportDeductionLedgerData(deductionLedger),
      },
      { exportedAt: '2026-03-20T12:30:00Z', pretty: true }
    );

    // Ensure numerator/denominator are encoded as exact base-10 strings, not JS numbers
    expect(json).toContain('"numerator": "1"');
    expect(json).toContain('"denominator": "3"');
    expect(json).toContain('"numerator": "999999999999999999999999999"');

    const decoded = decodeInterchangeJson(json);
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;

    expect(decoded.envelope.formatId).toBe(P0_INTERCHANGE_FORMAT_ID);
    expect(decoded.envelope.schemaVersion).toBe(P0_INTERCHANGE_SCHEMA_VERSION);
    expect(decoded.envelope.documentKind).toBe('synthetic_case_input');
    expect(decoded.envelope.boundaries.isSyntheticP0Data).toBe(true);
    expect(decoded.envelope.boundaries.isRealFatwa).toBe(false);
    expect(decoded.envelope.boundaries.isScientificApproval).toBe(false);
    expect(decoded.envelope.boundaries.isOfficialReceiptOrSettlement).toBe(false);
    expect(decoded.envelope.boundaries.isAuthoritativeCalculation).toBe(false);
    expect(decoded.envelope.boundaries.isEncryptedOrSigned).toBe(false);

    if (decoded.envelope.documentKind !== 'synthetic_case_input') return;
    const restoredInput = decoded.envelope.payload.caseInput;

    // 1/3 exact repeating fraction preserved identically (1/3 + 1/3 + 1/3 === 1)
    const firstLine = restoredInput.lines[0]!;
    expect(firstLine.kind).toBe('synthetic_simple_share');
    if (firstLine.kind === 'synthetic_simple_share') {
      expect(firstLine.syntheticShareRatio).toBeInstanceOf(ExactRational);
      expect(firstLine.syntheticShareRatio.toFractionString()).toBe('1/3');
      expect(
        firstLine.syntheticShareRatio
          .add(firstLine.syntheticShareRatio)
          .add(firstLine.syntheticShareRatio)
          .equals(ExactRational.ONE)
      ).toBe(true);

      // Huge BigInt amount (> Number.MAX_SAFE_INTEGER) exact bit-for-bit
      expect(firstLine.amountFact?.status).toBe('known');
      if (firstLine.amountFact?.status === 'known') {
        expect(firstLine.amountFact.evidenceRef).toBe('DOC-SYNTH-01');
        expect(firstLine.amountFact.value.unit).toBe('TOMAN');
        expect(firstLine.amountFact.value.amount.toFractionString()).toBe(
          '999999999999999999999999999'
        );
      }
    }

    // estimated_allowed metadata preserved intact
    const secondLine = restoredInput.lines[1]!;
    if (secondLine.kind === 'synthetic_simple_share') {
      expect(secondLine.amountFact?.status).toBe('estimated_allowed');
      if (secondLine.amountFact?.status === 'estimated_allowed') {
        expect(secondLine.amountFact.basisNoteFa).toContain('تخمین صرفاً آزمایشی');
        expect(secondLine.amountFact.ruleAllowingEstimateRef).toBe('SYNTH-EST-ALLOW-REF-01');
        expect(secondLine.amountFact.value.amount.toFractionString()).toBe('10000/3');
        expect(secondLine.amountFact.value.unit).toBe('IRR');
      }
    }

    // unknown facts NEVER coerce to 0, null, or false
    const thirdLine = restoredInput.lines[2]!;
    if (thirdLine.kind === 'synthetic_simple_share') {
      expect(thirdLine.amountFact?.status).toBe('unknown');
      expect(thirdLine.subjectEligibleFact.status).toBe('unknown');
      expect('value' in (thirdLine.amountFact ?? {})).toBe(false);
      expect('value' in thirdLine.subjectEligibleFact).toBe(false);
    }

    // Re-evaluating original vs restored caseInput produces identical snapshot fingerprint and amounts
    const origRegistry = new SyntheticPackRegistry(packs);
    const restoredRegistry = new SyntheticPackRegistry(decoded.envelope.payload.syntheticPacks!);
    const origSnap = evaluateSyntheticCase(caseInput, origRegistry, {
      snapshotId: 'SNAP-ORIG',
      version: 1,
    });
    const restoredSnap = evaluateSyntheticCase(restoredInput, restoredRegistry, {
      snapshotId: 'SNAP-ORIG',
      version: 1,
    });
    expect(restoredSnap.inputFingerprint).toBe(origSnap.inputFingerprint);
    expect(restoredSnap.lines).toEqual(origSnap.lines);
    expect(restoredSnap.knownSubtotalsByCurrency).toEqual(origSnap.knownSubtotalsByCurrency);
  });

  it('preserves all 4 selected maraji and keeps empty_not_covered packs strictly out_of_pack_coverage after round-trip', () => {
    const packs = createDefaultSyntheticPacks();
    expect(packs.map((p) => p.marjaId)).toEqual(SELECTED_MARAJI_IDS);

    for (const marjaId of ['sistani', 'khomeini', 'makarem'] as const) {
      const req: SyntheticEvaluationRequest = {
        caseId: `CASE-MARJA-${marjaId}`,
        evaluatedAt: '2026-03-20T00:00:00Z',
        taqlidContext: makeContext({ primaryMarjaId: marjaId }),
        lines: [
          {
            kind: 'synthetic_simple_share',
            lineId: 'L1',
            labelFa: 'آزمون نبود پوشش مرجع منتخب',
            rawAmount: '1000000',
            unit: 'TOMAN',
            syntheticShareRatio: ExactRational.fromFraction(1n, 5n),
            subjectEligibleFact: knownFact(true),
          },
        ],
      };

      const json = encodeCaseInputJson({
        caseInput: req,
        syntheticPacks: packs,
      });
      const decoded = decodeInterchangeJson(json);
      expect(decoded.ok).toBe(true);
      if (!decoded.ok || decoded.envelope.documentKind !== 'synthetic_case_input') return;

      const reg = new SyntheticPackRegistry(decoded.envelope.payload.syntheticPacks!);
      const snap = evaluateSyntheticCase(decoded.envelope.payload.caseInput, reg, {
        snapshotId: `SNAP-${marjaId}`,
        version: 1,
      });
      expect(snap.lines[0]?.resolutionStatus).toBe('out_of_pack_coverage');
      expect(snap.lines[0]?.calculatedAmount).toBeUndefined();
      expect(snap.knownSubtotalsByCurrency).toHaveLength(0);
    }
  });
});

describe('P0 Data Interchange — 2. Calculation report vs Case input separation & snapshot re-verification', () => {
  it('round-trips versioned SnapshotStore history as synthetic_calculation_report and verifies or catches tampering on recomputation', () => {
    const packs = createDefaultSyntheticPacks();
    const registry = new SyntheticPackRegistry(packs);
    const store = new SnapshotStore();

    const inputV1 = makeRichCaseInput();
    const { snapshot: snapV1 } = store.evaluateAndRecord(inputV1, registry);

    const inputV2: SyntheticEvaluationRequest = {
      ...inputV1,
      evaluatedAt: '2026-03-21T08:00:00Z',
      lines: [
        {
          kind: 'synthetic_simple_share',
          lineId: 'L-EXACT-THIRD',
          labelFa: 'آزمون نسخه دوم با تغییر مقدار',
          amountFact: knownFact(createMoney(ExactRational.fromInteger(30_000_000n), 'TOMAN')),
          syntheticShareRatio: ExactRational.fromFraction(1n, 3n),
          subjectEligibleFact: knownFact(true),
        },
        ...inputV1.lines.slice(1),
      ],
    };
    const { snapshot: snapV2 } = store.evaluateAndRecord(inputV2, registry);
    const history = store.getHistory(inputV1.caseId);
    expect(history).toHaveLength(2);
    expect(history[0]?.status).toBe('superseded');
    expect(history[1]?.status).toBe('active');
    expect(snapV1.snapshotId).not.toBe(snapV2.snapshotId);

    const reportJson = encodeCalculationReportJson({
      snapshots: history,
      sourceCaseInput: inputV2,
    });

    const decoded = decodeInterchangeJson(reportJson);
    expect(decoded.ok).toBe(true);
    if (!decoded.ok || decoded.envelope.documentKind !== 'synthetic_calculation_report') return;

    // Report explicitly declares unverified imported status & non-cryptographic fingerprint
    expect(decoded.envelope.payload.reportTrustStatus).toBe(UNVERIFIED_IMPORTED_REPORT_STATUS);
    expect(decoded.envelope.payload.fingerprintNote).toBe(NON_CRYPTOGRAPHIC_FINGERPRINT_NOTE);
    expect(decoded.envelope.payload.snapshots).toHaveLength(2);
    expect(decoded.envelope.payload.snapshots[0]?.status).toBe('superseded');
    expect(decoded.envelope.payload.snapshots[0]?.supersededBySnapshotId).toBe(snapV2.snapshotId);
    expect(decoded.envelope.payload.snapshots[1]?.status).toBe('active');
    expect(decoded.envelope.payload.snapshots[1]?.supersedesSnapshotId).toBe(snapV1.snapshotId);

    // Re-verifying imported active snapshot against sourceCaseInput & registry succeeds cleanly
    const verification = verifyImportedSnapshot(
      decoded.envelope.payload.snapshots[1]!,
      decoded.envelope.payload.sourceCaseInput!,
      registry
    );
    expect(verification.matched).toBe(true);
    expect(verification.isIndependentScientificApproval).toBe(false);
    expect(verification.fingerprintIsCryptographicSignature).toBe(false);
    expect(verification.mismatches).toHaveLength(0);

    // Tamper with imported snapshot JSON amount (change 10,000,000 -> 1) and verify recomputation catches it!
    const parsedReport = JSON.parse(reportJson) as {
      payload: {
        snapshots: Array<{
          lines: Array<{ calculatedAmount?: { amount: { numerator: string; denominator: string } } }>;
        }>;
      };
    };
    parsedReport.payload.snapshots[1]!.lines[0]!.calculatedAmount!.amount.numerator = '1';
    const tamperedDecoded = decodeInterchangeJson(JSON.stringify(parsedReport));
    expect(tamperedDecoded.ok).toBe(true);
    if (
      !tamperedDecoded.ok ||
      tamperedDecoded.envelope.documentKind !== 'synthetic_calculation_report'
    ) {
      return;
    }

    const tamperedCheck = verifyImportedSnapshot(
      tamperedDecoded.envelope.payload.snapshots[1]!,
      tamperedDecoded.envelope.payload.sourceCaseInput!,
      registry
    );
    expect(tamperedCheck.matched).toBe(false);
    expect(tamperedCheck.linesMatched).toBe(false);
    expect(tamperedCheck.mismatches.length).toBeGreaterThan(0);

    // Changing pack version in registry also invalidates imported snapshot verification
    const upgradedPack: SyntheticMarjaPack = {
      ...packs[0]!,
      packVersion: '0.2.0-synthetic-p0',
    };
    const upgradedRegistry = new SyntheticPackRegistry([upgradedPack, ...packs.slice(1)]);
    const versionMismatch = verifyImportedSnapshot(
      decoded.envelope.payload.snapshots[1]!,
      decoded.envelope.payload.sourceCaseInput!,
      upgradedRegistry
    );
    expect(versionMismatch.matched).toBe(false);
    expect(versionMismatch.packVersionsMatched).toBe(false);
    expect(versionMismatch.fingerprintMatched).toBe(false);
  });
});

describe('P0 Data Interchange — 3. Untrusted JSON rejection, anti-forgery, prototype pollution & bounds', () => {
  it('rejects broken JSON, unknown formatId/schemaVersion/documentKind, missing fields, zero denominator, invalid currency/marja, and inconsistent IDs', () => {
    const badSyntax = decodeInterchangeJson('{broken-json');
    expect(badSyntax.ok).toBe(false);
    if (!badSyntax.ok) expect(badSyntax.error.code).toBe('INVALID_JSON_SYNTAX');

    const validJson = encodeCaseInputJson({ caseInput: makeRichCaseInput() });
    const baseObj = JSON.parse(validJson) as Record<string, unknown>;

    // Unknown formatId
    const badFormat = decodeInterchangeJson(
      JSON.stringify({ ...baseObj, formatId: 'other.format' })
    );
    expect(badFormat.ok).toBe(false);
    if (!badFormat.ok) expect(badFormat.error.code).toBe('UNSUPPORTED_FORMAT_ID');

    // Unknown schemaVersion
    const badVer = decodeInterchangeJson(JSON.stringify({ ...baseObj, schemaVersion: '2.0.0' }));
    expect(badVer.ok).toBe(false);
    if (!badVer.ok) expect(badVer.error.code).toBe('UNSUPPORTED_SCHEMA_VERSION');

    // Unknown documentKind
    const badKind = decodeInterchangeJson(
      JSON.stringify({ ...baseObj, documentKind: 'official_receipt' })
    );
    expect(badKind.ok).toBe(false);
    if (!badKind.ok) expect(badKind.error.code).toBe('UNSUPPORTED_DOCUMENT_KIND');

    // Missing required field (taqlidContext)
    const missingField = JSON.parse(validJson) as {
      payload: { caseInput: Record<string, unknown> };
    };
    delete missingField.payload.caseInput.taqlidContext;
    const missingRes = decodeInterchangeJson(JSON.stringify(missingField));
    expect(missingRes.ok).toBe(false);
    if (!missingRes.ok) expect(missingRes.error.code).toBe('INVALID_FIELD_TYPE');

    // Zero denominator in ExactRational
    const zeroDen = JSON.parse(validJson) as {
      payload: {
        caseInput: { lines: Array<{ syntheticShareRatio: { denominator: string } }> };
      };
    };
    zeroDen.payload.caseInput.lines[0]!.syntheticShareRatio.denominator = '0';
    const zeroDenRes = decodeInterchangeJson(JSON.stringify(zeroDen));
    expect(zeroDenRes.ok).toBe(false);
    if (!zeroDenRes.ok) expect(zeroDenRes.error.code).toBe('ZERO_DENOMINATOR');

    // JS number instead of canonical integer string in ExactRational
    const floatNum = JSON.parse(validJson) as {
      payload: {
        caseInput: { lines: Array<{ syntheticShareRatio: { numerator: unknown } }> };
      };
    };
    floatNum.payload.caseInput.lines[0]!.syntheticShareRatio.numerator = 1;
    const floatNumRes = decodeInterchangeJson(JSON.stringify(floatNum));
    expect(floatNumRes.ok).toBe(false);
    if (!floatNumRes.ok) expect(floatNumRes.error.code).toBe('INVALID_EXACT_RATIONAL');

    // Invalid currency unit
    const badUnit = JSON.parse(validJson) as {
      payload: {
        caseInput: { lines: Array<{ amountFact: { value: { unit: string } } }> };
      };
    };
    badUnit.payload.caseInput.lines[0]!.amountFact.value.unit = 'BTC';
    const badUnitRes = decodeInterchangeJson(JSON.stringify(badUnit));
    expect(badUnitRes.ok).toBe(false);
    if (!badUnitRes.ok) expect(badUnitRes.error.code).toBe('INVALID_CURRENCY_UNIT');

    // Invalid marja ID
    const badMarja = JSON.parse(validJson) as {
      payload: { caseInput: { taqlidContext: { primaryMarjaId: string } } };
    };
    badMarja.payload.caseInput.taqlidContext.primaryMarjaId = 'non_selected_marja';
    const badMarjaRes = decodeInterchangeJson(JSON.stringify(badMarja));
    expect(badMarjaRes.ok).toBe(false);
    if (!badMarjaRes.ok) expect(badMarjaRes.error.code).toBe('INVALID_MARJA_ID');

    // Duplicate lineId in caseInput
    const dupLine = JSON.parse(validJson) as {
      payload: { caseInput: { lines: Array<Record<string, unknown>> } };
    };
    dupLine.payload.caseInput.lines.push({ ...dupLine.payload.caseInput.lines[0]! });
    const dupLineRes = decodeInterchangeJson(JSON.stringify(dupLine));
    expect(dupLineRes.ok).toBe(false);
    if (!dupLineRes.ok) expect(dupLineRes.error.code).toBe('INCONSISTENT_IDS_OR_HISTORY');

    // Unknown fact illegally carrying a value
    const badUnknownFact = JSON.parse(validJson) as {
      payload: { caseInput: { lines: Array<{ amountFact: Record<string, unknown> }> } };
    };
    badUnknownFact.payload.caseInput.lines[2]!.amountFact.value = 0;
    const badUnknownRes = decodeInterchangeJson(JSON.stringify(badUnknownFact));
    expect(badUnknownRes.ok).toBe(false);
    if (!badUnknownRes.ok) expect(badUnknownRes.error.code).toBe('UNKNOWN_FIELD');
  });

  it('blocks attempts to forge real fatwa, scientific approval, official receipt, executed settlement, or tag-based class revival', () => {
    const packs = createDefaultSyntheticPacks();
    const registry = new SyntheticPackRegistry(packs);
    const input = makeRichCaseInput();
    const snap = evaluateSyntheticCase(input, registry, { snapshotId: 'SNAP-1', version: 1 });
    const reportJson = encodeCalculationReportJson({ snapshots: [snap], sourceCaseInput: input });

    // 1. Forge boundary flags (real fatwa / scientific approval / official receipt / authoritative calc)
    for (const flag of [
      'isRealFatwa',
      'isScientificApproval',
      'isOfficialReceiptOrSettlement',
      'isAuthoritativeCalculation',
      'isEncryptedOrSigned',
    ] as const) {
      const obj = JSON.parse(reportJson) as { boundaries: Record<string, unknown> };
      obj.boundaries[flag] = true;
      const res = decodeInterchangeJson(JSON.stringify(obj));
      expect(res.ok, flag).toBe(false);
      if (!res.ok) expect(res.error.code, flag).toBe('FORGED_AUTHORITY_OR_STATUS_FLAG');
    }

    // 2. Forge snapshot isRealFatwa or isCompleteDefinitiveTotal or settlementExecutedInApp
    const forgedFatwaSnap = JSON.parse(reportJson) as {
      payload: { snapshots: Array<Record<string, unknown>> };
    };
    forgedFatwaSnap.payload.snapshots[0]!.isRealFatwa = true;
    const forgedFatwaRes = decodeInterchangeJson(JSON.stringify(forgedFatwaSnap));
    expect(forgedFatwaRes.ok).toBe(false);
    if (!forgedFatwaRes.ok) expect(forgedFatwaRes.error.code).toBe('FORGED_AUTHORITY_OR_STATUS_FLAG');

    const forgedDefinitive = JSON.parse(reportJson) as {
      payload: {
        snapshots: Array<{ knownSubtotalsByCurrency: Array<Record<string, unknown>> }>;
      };
    };
    forgedDefinitive.payload.snapshots[0]!.knownSubtotalsByCurrency[0]!.isCompleteDefinitiveTotal =
      true;
    const forgedDefRes = decodeInterchangeJson(JSON.stringify(forgedDefinitive));
    expect(forgedDefRes.ok).toBe(false);
    if (!forgedDefRes.ok) expect(forgedDefRes.error.code).toBe('FORGED_AUTHORITY_OR_STATUS_FLAG');

    const forgedSettlement = JSON.parse(reportJson) as {
      payload: {
        snapshots: Array<{
          lines: Array<{ externalReferral?: Record<string, unknown> }>;
        }>;
      };
    };
    forgedSettlement.payload.snapshots[0]!.lines[3]!.externalReferral!.settlementExecutedInApp =
      true;
    const forgedSettleRes = decodeInterchangeJson(JSON.stringify(forgedSettlement));
    expect(forgedSettleRes.ok).toBe(false);
    if (!forgedSettleRes.ok) {
      expect(forgedSettleRes.error.code).toBe('FORGED_AUTHORITY_OR_STATUS_FLAG');
    }

    // 3. Forge reportTrustStatus
    const forgedTrust = JSON.parse(reportJson) as { payload: Record<string, unknown> };
    forgedTrust.payload.reportTrustStatus = 'verified_authoritative';
    const forgedTrustRes = decodeInterchangeJson(JSON.stringify(forgedTrust));
    expect(forgedTrustRes.ok).toBe(false);
    if (!forgedTrustRes.ok) {
      expect(forgedTrustRes.error.code).toBe('FORGED_AUTHORITY_OR_STATUS_FLAG');
    }

    // 4. Tag-based revival smuggling MUST fail (extra __type key rejected; string payload never revived)
    const caseJson = encodeCaseInputJson({ caseInput: input });
    const taggedRational = JSON.parse(caseJson) as {
      payload: {
        caseInput: { lines: Array<{ syntheticShareRatio: Record<string, unknown> }> };
      };
    };
    taggedRational.payload.caseInput.lines[0]!.syntheticShareRatio.__type = 'ExactRational';
    const taggedRes = decodeInterchangeJson(JSON.stringify(taggedRational));
    expect(taggedRes.ok).toBe(false);
    if (!taggedRes.ok) expect(taggedRes.error.code).toBe('UNKNOWN_FIELD');

    // Arbitrary string field containing ExactRational-looking JSON remains plain string, never a class instance
    const stringSmuggle = JSON.parse(caseJson) as {
      payload: { caseInput: { lines: Array<{ labelFa: string }> } };
    };
    stringSmuggle.payload.caseInput.lines[0]!.labelFa =
      '{"__type":"ExactRational","numerator":"1","denominator":"3"}';
    const smuggleRes = decodeInterchangeJson(JSON.stringify(stringSmuggle));
    expect(smuggleRes.ok).toBe(true);
    if (smuggleRes.ok && smuggleRes.envelope.documentKind === 'synthetic_case_input') {
      expect(typeof smuggleRes.envelope.payload.caseInput.lines[0]!.labelFa).toBe('string');
      expect(smuggleRes.envelope.payload.caseInput.lines[0]!.labelFa).not.toBeInstanceOf(
        ExactRational
      );
    }
  });

  it('blocks prototype pollution keys and enforces byte size, nesting depth, and array length limits', () => {
    // Raw __proto__ key at root or nested
    const protoPayload =
      '{"__proto__":{"khumsPolluted":true},"formatId":"khumsyar.p0.synthetic.interchange","schemaVersion":"1.0.0","documentKind":"synthetic_case_input","boundaries":{},"payload":{}}';
    const protoRes = decodeInterchangeJson(protoPayload);
    expect(protoRes.ok).toBe(false);
    if (!protoRes.ok) expect(protoRes.error.code).toBe('FORBIDDEN_KEY_PROTOTYPE_POLLUTION');
    expect(({} as Record<string, unknown>).khumsPolluted).toBeUndefined();

    // Nested constructor/prototype key inside packVersionsUsed map
    const packs = createDefaultSyntheticPacks();
    const validCase = encodeCaseInputJson({
      caseInput: makeRichCaseInput(),
      expectedPackVersions: { 'SYNTH-PACK-KHAMENEI-P0': '0.1.0-synthetic-p0' },
      syntheticPacks: packs,
    });
    const ctorInjected = validCase.replace(
      '"SYNTH-PACK-KHAMENEI-P0":"0.1.0-synthetic-p0"',
      '"constructor":"polluted"'
    );
    const ctorRes = decodeInterchangeJson(ctorInjected);
    expect(ctorRes.ok).toBe(false);
    if (!ctorRes.ok) expect(ctorRes.error.code).toBe('FORBIDDEN_KEY_PROTOTYPE_POLLUTION');

    // Byte size limit
    const tooBig = decodeInterchangeJson(validCase, { maxBytes: 128 });
    expect(tooBig.ok).toBe(false);
    if (!tooBig.ok) expect(tooBig.error.code).toBe('PAYLOAD_TOO_LARGE');

    // Lexical nesting depth limit (deeply nested JSON rejected cleanly before JSON.parse stack overflow)
    const deepJson = '['.repeat(500) + ']'.repeat(500);
    const tooDeep = decodeInterchangeJson(deepJson, { maxDepth: 32 });
    expect(tooDeep.ok).toBe(false);
    if (!tooDeep.ok) expect(tooDeep.error.code).toBe('MAX_DEPTH_EXCEEDED');

    // Array length limit
    const tooManyItems = decodeInterchangeJson(validCase, { maxArrayLength: 2 });
    expect(tooManyItems.ok).toBe(false);
    if (!tooManyItems.ok) expect(tooManyItems.error.code).toBe('MAX_ARRAY_LENGTH_EXCEEDED');

    // Nested __proto__ and prototype keys + non-object root JSON
    const nestedProto = validCase.replace('"caseId":"CASE-INTERCHANGE-01"', '"__proto__":{"p":1},"caseId":"CASE-INTERCHANGE-01"');
    const nestedProtoRes = decodeInterchangeJson(nestedProto);
    expect(nestedProtoRes.ok).toBe(false);
    if (!nestedProtoRes.ok) {
      expect(nestedProtoRes.error.code).toBe('FORBIDDEN_KEY_PROTOTYPE_POLLUTION');
    }
    const nestedPrototypeKey = validCase.replace(
      '"SYNTH-PACK-KHAMENEI-P0":"0.1.0-synthetic-p0"',
      '"prototype":"polluted"'
    );
    const nestedPrototypeRes = decodeInterchangeJson(nestedPrototypeKey);
    expect(nestedPrototypeRes.ok).toBe(false);
    if (!nestedPrototypeRes.ok) {
      expect(nestedPrototypeRes.error.code).toBe('FORBIDDEN_KEY_PROTOTYPE_POLLUTION');
    }

    for (const rootBad of ['null', '[]', '123', '"text"']) {
      const res = decodeInterchangeJson(rootBad);
      expect(res.ok, rootBad).toBe(false);
      if (!res.ok) expect(res.error.code, rootBad).toBe('INVALID_ENVELOPE');
    }
  });

  it('rejects inconsistent snapshot history chains, mismatched caseId, contradictory pack versions, and forged synthetic packs', () => {
    const packs = createDefaultSyntheticPacks();
    const registry = new SyntheticPackRegistry(packs);
    const input = makeRichCaseInput();
    const snap1 = evaluateSyntheticCase(input, registry, { snapshotId: 'S-1', version: 1 });
    const snap2 = evaluateSyntheticCase(input, registry, {
      snapshotId: 'S-2',
      version: 2,
      supersedesSnapshotId: 'S-1',
    });

    // Two active snapshots in one case history -> rejected
    const twoActiveJson = encodeCalculationReportJson({
      snapshots: [snap1, snap2],
      sourceCaseInput: input,
    });
    const twoActiveRes = decodeInterchangeJson(twoActiveJson);
    expect(twoActiveRes.ok).toBe(false);
    if (!twoActiveRes.ok) expect(twoActiveRes.error.code).toBe('INCONSISTENT_IDS_OR_HISTORY');

    // Mismatched caseId between sourceCaseInput and snapshot -> rejected
    const singleReport = encodeCalculationReportJson({
      snapshots: [snap1],
      sourceCaseInput: input,
    });
    const badCaseObj = JSON.parse(singleReport) as {
      payload: { snapshots: Array<{ caseId: string }> };
    };
    badCaseObj.payload.snapshots[0]!.caseId = 'OTHER-CASE-ID';
    const badCaseRes = decodeInterchangeJson(JSON.stringify(badCaseObj));
    expect(badCaseRes.ok).toBe(false);
    if (!badCaseRes.ok) expect(badCaseRes.error.code).toBe('INCONSISTENT_IDS_OR_HISTORY');

    // Self-superseding snapshot -> rejected
    const selfSuperObj = JSON.parse(singleReport) as {
      payload: { snapshots: Array<{ supersedesSnapshotId?: string }> };
    };
    selfSuperObj.payload.snapshots[0]!.supersedesSnapshotId = 'S-1';
    const selfSuperRes = decodeInterchangeJson(JSON.stringify(selfSuperObj));
    expect(selfSuperRes.ok).toBe(false);
    if (!selfSuperRes.ok) expect(selfSuperRes.error.code).toBe('INCONSISTENT_IDS_OR_HISTORY');

    // Contradictory expectedPackVersions vs bundled syntheticPacks -> rejected
    const conflictingPackJson = encodeCaseInputJson({
      caseInput: input,
      expectedPackVersions: { 'SYNTH-PACK-KHAMENEI-P0': '9.9.9-conflict' },
      syntheticPacks: packs,
    });
    const conflictRes = decodeInterchangeJson(conflictingPackJson);
    expect(conflictRes.ok).toBe(false);
    if (!conflictRes.ok) expect(conflictRes.error.code).toBe('INCONSISTENT_IDS_OR_HISTORY');

    // Forged pack trying to claim real fatwa -> rejected
    const forgedPackJson = encodeCaseInputJson({
      caseInput: input,
      syntheticPacks: packs,
    });
    const forgedPackObj = JSON.parse(forgedPackJson) as {
      payload: { syntheticPacks: Array<Record<string, unknown>> };
    };
    forgedPackObj.payload.syntheticPacks[0]!.isRealFatwa = true;
    const forgedPackRes = decodeInterchangeJson(JSON.stringify(forgedPackObj));
    expect(forgedPackRes.ok).toBe(false);
    if (!forgedPackRes.ok) expect(forgedPackRes.error.code).toBe('FORGED_AUTHORITY_OR_STATUS_FLAG');
  });
});

describe('P0 Data Interchange — 4. Non-destructive failure & caller/output independence', () => {
  it('leaves existing SyntheticWorkspaceState 100% untouched on failed restore and restores full workspace bundle cleanly on valid JSON', () => {
    const packs = createDefaultSyntheticPacks();
    const { assetLedger: initialAssetLedger, deductionLedger: initialDeductionLedger } =
      makeRichLedgers();
    const initialRegistry = new SyntheticPackRegistry(packs);
    const initialInput = makeRichCaseInput();
    const initialSnap = evaluateSyntheticCase(initialInput, initialRegistry, {
      snapshotId: 'INIT-SNAP-1',
      version: 1,
    });

    const existingState: SyntheticWorkspaceState = {
      caseInput: initialInput,
      packRegistry: initialRegistry,
      assetLedger: initialAssetLedger,
      deductionLedger: initialDeductionLedger,
      importedSnapshots: [initialSnap],
      importedSnapshotsTrustStatus: UNVERIFIED_IMPORTED_REPORT_STATUS,
    };

    const origTotalToman = initialAssetLedger.getTotalBalanceForUnit('TOMAN').toFractionString();
    const origDeductionsCount = initialDeductionLedger.getAppliedDeductions().length;

    // 1. Build a valid workspace bundle, then tamper with assetLedger balance so conservation fails
    const bundleJson = encodeWorkspaceBundleJson({
      caseInput: initialInput,
      syntheticPacks: packs,
      assetLedger: exportAssetLedgerData(initialAssetLedger),
      deductionLedger: exportDeductionLedgerData(initialDeductionLedger),
      snapshots: [initialSnap],
    });

    const tamperedChildBundle = JSON.parse(bundleJson) as {
      payload: {
        assetLedger: {
          lots: Array<{ remainingAmount: { amount: { numerator: string } } }>;
        };
      };
    };
    // Tampering transfer-created destination lot (LOT-CHILD-1) breaks exact transfer conservation
    tamperedChildBundle.payload.assetLedger.lots[1]!.remainingAmount.amount.numerator = '1';

    const failedRestore = restoreWorkspaceStateFromJson(
      JSON.stringify(tamperedChildBundle),
      existingState
    );
    expect(failedRestore.ok).toBe(false);
    if (!failedRestore.ok) {
      expect(failedRestore.error.code).toBe('INVALID_LEDGER_STATE');
      expect(failedRestore.preservedState).toBe(existingState);
    }

    // Tampering root lot upward (remaining + outgoing > initial) also fails without touching existingState
    const tamperedRootBundle = JSON.parse(bundleJson) as {
      payload: {
        assetLedger: {
          lots: Array<{ remainingAmount: { amount: { numerator: string } } }>;
        };
      };
    };
    tamperedRootBundle.payload.assetLedger.lots[0]!.remainingAmount.amount.numerator =
      '99999999999999999999';
    const failedRootRestore = restoreWorkspaceStateFromJson(
      JSON.stringify(tamperedRootBundle),
      existingState
    );
    expect(failedRootRestore.ok).toBe(false);
    if (!failedRootRestore.ok) {
      expect(failedRootRestore.error.code).toBe('INVALID_LEDGER_STATE');
      expect(failedRootRestore.preservedState).toBe(existingState);
    }

    // Existing ledgers, registry, and state remain completely intact
    expect(existingState.assetLedger.getTotalBalanceForUnit('TOMAN').toFractionString()).toBe(
      origTotalToman
    );
    expect(existingState.deductionLedger.getAppliedDeductions()).toHaveLength(origDeductionsCount);
    expect(existingState.importedSnapshots[0]?.snapshotId).toBe('INIT-SNAP-1');

    // 2. Valid workspace bundle restores cleanly into brand-new independent state
    const okRestore = restoreWorkspaceStateFromJson(bundleJson, existingState);
    expect(okRestore.ok).toBe(true);
    if (!okRestore.ok) return;

    expect(okRestore.documentKind).toBe('synthetic_workspace_bundle');
    expect(okRestore.state.assetLedger).not.toBe(existingState.assetLedger);
    expect(okRestore.state.deductionLedger).not.toBe(existingState.deductionLedger);
    expect(okRestore.state.packRegistry).not.toBe(existingState.packRegistry);
    expect(okRestore.state.assetLedger.getTotalBalanceForUnit('TOMAN').toFractionString()).toBe(
      origTotalToman
    );
    expect(okRestore.state.deductionLedger.hasDeduction('DED-JSON-01')).toBe(true);
    expect(okRestore.state.importedSnapshotsTrustStatus).toBe(UNVERIFIED_IMPORTED_REPORT_STATUS);
    expect(okRestore.warningsFa.length).toBeGreaterThan(0);
  });

  it('never freezes or mutates caller inputs during encode and returns deeply frozen independent objects on decode', () => {
    const callerInput = makeRichCaseInput();
    const callerPacks = [...createDefaultSyntheticPacks()];

    const json = encodeCaseInputJson({
      caseInput: callerInput,
      syntheticPacks: callerPacks,
    });

    // Caller's own inputs must remain mutable and unfrozen
    expect(Object.isFrozen(callerInput)).toBe(false);
    expect(Object.isFrozen(callerInput.taqlidContext)).toBe(false);
    expect(Object.isFrozen(callerInput.lines)).toBe(false);
    expect(Object.isFrozen(callerPacks)).toBe(false);
    Reflect.set(callerInput, 'caseId', 'MUTATED-AFTER-ENCODE');

    const dec1 = decodeInterchangeJson(json);
    const dec2 = decodeInterchangeJson(json);
    expect(dec1.ok).toBe(true);
    expect(dec2.ok).toBe(true);
    if (
      !dec1.ok ||
      !dec2.ok ||
      dec1.envelope.documentKind !== 'synthetic_case_input' ||
      dec2.envelope.documentKind !== 'synthetic_case_input'
    ) {
      return;
    }

    // Decoded outputs are unaffected by caller mutation, deeply frozen, and independent across calls
    expect(dec1.envelope.payload.caseInput.caseId).toBe('CASE-INTERCHANGE-01');
    expect(Object.isFrozen(dec1.envelope)).toBe(true);
    expect(Object.isFrozen(dec1.envelope.payload)).toBe(true);
    expect(Object.isFrozen(dec1.envelope.payload.caseInput)).toBe(true);
    expect(Object.isFrozen(dec1.envelope.payload.caseInput.lines)).toBe(true);
    expect(dec1.envelope).not.toBe(dec2.envelope);
    expect(dec1.envelope.payload.caseInput).not.toBe(dec2.envelope.payload.caseInput);
  });
});
