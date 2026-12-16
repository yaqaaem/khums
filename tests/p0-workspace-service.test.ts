import { describe, expect, it } from 'vitest';
import {
  AssetLedger,
  DeductionLedger,
  ExactRational,
  P0WorkspaceService,
  SyntheticPackRegistry,
  UNVERIFIED_IMPORTED_REPORT_STATUS,
  createDefaultSyntheticPacks,
  type AssetLot,
  type SyntheticEvaluationRequest,
  type SyntheticMarjaPack,
} from '../src/core/index.js';

function createSampleCaseInput(overrides?: Partial<SyntheticEvaluationRequest>): SyntheticEvaluationRequest {
  return {
    caseId: 'CASE-WS-001',
    evaluatedAt: '2026-12-16T10:00:00Z',
    taqlidContext: {
      primaryMarjaId: 'khamenei',
      effectiveDate: '2026-12-16',
      periodPolicy: {
        periodId: 'PERIOD-WS-1405',
        periodMode: 'single_annual',
        calendarSystem: 'gregorian',
        periodStartDate: '2026-01-01',
        periodEndDate: '2026-12-31',
      },
    },
    exchangeRates: [
      {
        rateId: 'FX-USD-IRR-WS',
        version: '1.0.0',
        fromUnit: 'USD',
        toUnit: 'IRR',
        rate: ExactRational.fromInteger(900_000n),
        effectiveDate: '2026-12-16',
        source: 'synthetic-fixture',
        basis: 'synthetic_manual',
      },
    ],
    lines: [
      {
        kind: 'synthetic_simple_share',
        lineId: 'LINE-BIG',
        labelFa: 'ردیف آزمایشی با عدد بزرگ و نسبت یک‌سوم',
        amountFact: {
          status: 'known',
          value: {
            amount: ExactRational.fromInteger(90_071_992_547_409_994n),
            unit: 'IRR',
          },
          evidenceRef: 'SYNTH-EVID-01',
        },
        syntheticShareRatio: ExactRational.fromFraction(1n, 3n),
        subjectEligibleFact: { status: 'known', value: true },
      },
      {
        kind: 'synthetic_simple_share',
        lineId: 'LINE-UNKNOWN',
        labelFa: 'ردیف با وضعیت مشمولیت نامعلوم',
        amountFact: {
          status: 'estimated_allowed',
          value: {
            amount: ExactRational.fromInteger(12_000_000n),
            unit: 'TOMAN',
          },
          basisNoteFa: 'برآورد آزمایشی برای بررسی حفظ سه وضعیت FactValue',
          ruleAllowingEstimateRef: 'SYNTH-EST-REF-01',
        },
        syntheticShareRatio: ExactRational.fromFraction(1n, 5n),
        subjectEligibleFact: {
          status: 'unknown',
          reasonFa: 'کاربر هنوز زمان دقیق تحصیل این قلم را مشخص نکرده است.',
        },
      },
    ],
    ...overrides,
  };
}

function createSampleLot(overrides?: Partial<AssetLot>): AssetLot {
  return {
    lotId: 'LOT-WS-01',
    accountId: 'ACC-MAIN',
    labelFa: 'موجودی آزمایشی حساب اصلی',
    originStatus: 'un_khumsed',
    initialAmount: {
      amount: ExactRational.fromInteger(50_000_000n),
      unit: 'IRR',
    },
    remainingAmount: {
      amount: ExactRational.fromInteger(50_000_000n),
      unit: 'IRR',
    },
    ...overrides,
  };
}

function createUpgradedKhameneiPack(): SyntheticMarjaPack {
  const defaultKhamenei = createDefaultSyntheticPacks().find((p) => p.marjaId === 'khamenei')!;
  return {
    ...defaultKhamenei,
    packVersion: '0.2.0-synthetic-p0',
    supportedPeriodModes: [...defaultKhamenei.supportedPeriodModes],
    rules: defaultKhamenei.rules.map((r) => ({ ...r })),
  };
}

describe('P0WorkspaceService — Standalone In-Memory Coordinator', () => {
  it('coordinates full lifecycle: create -> calculate -> update -> invalidate -> recalculate -> pack/ledger invalidate -> Persian report', () => {
    const service = new P0WorkspaceService({
      initialPacks: createDefaultSyntheticPacks(),
    });

    const initialInput = createSampleCaseInput();
    const created = service.createCase(initialInput);
    expect(created.ok).toBe(true);
    expect(service.getState().hasPendingRecalculation).toBe(true);

    // Duplicate createCase without explicit replaceExisting must fail atomically
    const dupCreate = service.createCase(createSampleCaseInput({ caseId: 'CASE-WS-OTHER' }));
    expect(dupCreate.ok).toBe(false);
    if (!dupCreate.ok) {
      expect(dupCreate.error.code).toBe('CASE_ALREADY_EXISTS');
    }
    expect(service.getCaseInput()?.caseId).toBe('CASE-WS-001');

    // Calculate v1 with explicit evaluatedAt
    const calc1 = service.calculate({ evaluatedAt: '2026-12-16T10:05:00Z' });
    expect(calc1.ok).toBe(true);
    if (!calc1.ok) return;
    expect(calc1.snapshot.snapshotId).toBe('CASE-WS-001-snap-v1');
    expect(calc1.snapshot.version).toBe(1);
    expect(calc1.snapshot.status).toBe('active');
    expect(calc1.snapshot.createdAt).toBe('2026-12-16T10:05:00Z');
    expect(service.getState().hasPendingRecalculation).toBe(false);

    const v1IrrSubtotal = calc1.snapshot.knownSubtotalsByCurrency.find((s) => s.unit === 'IRR');
    expect(v1IrrSubtotal?.exactAmount.toFractionString()).toBe('90071992547409994/3');

    // Update effective input -> v1 must immediately become superseded without overwriting v1 values
    const updatedInput = createSampleCaseInput({
      lines: [
        {
          kind: 'synthetic_simple_share',
          lineId: 'LINE-BIG',
          labelFa: 'ردیف به‌روزشده با مبلغ جدید',
          amountFact: {
            status: 'known',
            value: {
              amount: ExactRational.fromInteger(120_000_000n),
              unit: 'IRR',
            },
          },
          syntheticShareRatio: ExactRational.fromFraction(1n, 5n),
          subjectEligibleFact: { status: 'known', value: true },
        },
      ],
    });

    const updated = service.updateCaseInput(updatedInput);
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;
    expect(updated.changed).toBe(true);
    expect(updated.invalidatedSnapshot?.snapshotId).toBe('CASE-WS-001-snap-v1');
    expect(updated.invalidatedSnapshot?.status).toBe('superseded');
    expect(updated.invalidatedSnapshot?.invalidationReasonFa).toBeTruthy();

    expect(service.getActiveSnapshot()).toBeUndefined();
    expect(service.getState().hasPendingRecalculation).toBe(true);

    // v1 values in history remain intact and untouched
    const historyAfterUpdate = service.getSnapshotHistory();
    expect(historyAfterUpdate).toHaveLength(1);
    expect(historyAfterUpdate[0]!.status).toBe('superseded');
    expect(
      historyAfterUpdate[0]!.knownSubtotalsByCurrency[0]!.exactAmount.toFractionString()
    ).toBe('90071992547409994/3');

    // Recalculate -> v2 active, links supersede chain cleanly
    const calc2 = service.calculate({ evaluatedAt: '2026-12-16T10:10:00Z' });
    expect(calc2.ok).toBe(true);
    if (!calc2.ok) return;
    expect(calc2.snapshot.snapshotId).toBe('CASE-WS-001-snap-v2');
    expect(calc2.snapshot.version).toBe(2);
    expect(calc2.snapshot.supersedesSnapshotId).toBe('CASE-WS-001-snap-v1');
    expect(calc2.supersededPrevious?.supersededBySnapshotId).toBe('CASE-WS-001-snap-v2');
    expect(calc2.supersededPrevious?.invalidationReasonFa).toContain('تغییر ورودی‌های مؤثر');
    expect(calc2.snapshot.knownSubtotalsByCurrency[0]!.exactAmount.toFractionString()).toBe(
      '24000000'
    );

    // Upgrading primary marja's pack immediately invalidates v2
    const packUp = service.registerPack(createUpgradedKhameneiPack());
    expect(packUp.ok).toBe(true);
    if (!packUp.ok) return;
    expect(packUp.invalidatedSnapshot?.snapshotId).toBe('CASE-WS-001-snap-v2');
    expect(service.getActiveSnapshot()).toBeUndefined();

    // Calculate v3
    const calc3 = service.calculate({
      evaluatedAt: '2026-12-16T10:15:00Z',
      snapshotId: 'CUSTOM-SNAP-V3',
    });
    expect(calc3.ok).toBe(true);
    if (!calc3.ok) return;
    expect(calc3.snapshot.snapshotId).toBe('CUSTOM-SNAP-V3');
    expect(calc3.snapshot.packVersionsUsed['SYNTH-PACK-KHAMENEI-P0']).toBe('0.2.0-synthetic-p0');

    // Adding lot, transferring, and applying deduction invalidate active snapshot immediately
    const lotAdd = service.addAssetLot(createSampleLot());
    expect(lotAdd.ok).toBe(true);
    if (!lotAdd.ok) return;
    expect(lotAdd.invalidatedSnapshot?.snapshotId).toBe('CUSTOM-SNAP-V3');

    const transfer = service.transferBetweenAccounts({
      eventId: 'TR-WS-01',
      occurredAt: '2026-12-16T10:16:00Z',
      sourceLotId: 'LOT-WS-01',
      fromAccountId: 'ACC-MAIN',
      toAccountId: 'ACC-RESERVE',
      destinationLotId: 'LOT-WS-02',
      amount: { amount: ExactRational.fromInteger(15_000_000n), unit: 'IRR' },
    });
    expect(transfer.ok).toBe(true);

    const ded = service.applyDeduction({
      deductionId: 'DED-WS-01',
      targetLineId: 'LINE-BIG',
      currentBalance: { amount: ExactRational.fromInteger(50_000_000n), unit: 'IRR' },
      deductionAmount: { amount: ExactRational.fromInteger(5_000_000n), unit: 'IRR' },
      reasonFa: 'کسر آزمایشی قسط در بازه مجاز',
    });
    expect(ded.ok).toBe(true);

    // Recalculate v4 and render Persian report
    const calc4 = service.calculate({ evaluatedAt: '2026-12-16T10:20:00Z' });
    expect(calc4.ok).toBe(true);
    if (!calc4.ok) return;
    expect(service.getSnapshotHistory()).toHaveLength(4);

    const report = service.renderPersianReport();
    expect(report.ok).toBe(true);
    if (!report.ok) return;
    expect(report.snapshotId).toBe('CASE-WS-001-snap-v4');
    expect(report.reportFa).toContain('گزارش متنی نمونه فنی P0');
    expect(report.reportFa).toContain('فتوا، تأیید علمی، قبض رسمی دفتر یا مصالحه انجام‌شده نیست');
  });

  it('produces bit-for-bit deterministic snapshots and JSON with explicit clock and snapshotId factory', () => {
    const factory = ({ caseId, version }: { readonly caseId: string; readonly version: number }) =>
      `DET-${caseId}-REV-${version}`;

    const svcA = new P0WorkspaceService({
      initialPacks: createDefaultSyntheticPacks(),
      createSnapshotId: factory,
    });
    const svcB = new P0WorkspaceService({
      initialPacks: createDefaultSyntheticPacks(),
      createSnapshotId: factory,
    });

    const input = createSampleCaseInput();
    expect(svcA.createCase(input).ok).toBe(true);
    expect(svcB.createCase(input).ok).toBe(true);

    // Missing/empty evaluatedAt must be rejected (zero implicit system clock)
    const missingTime = svcA.calculate({ evaluatedAt: '   ' });
    expect(missingTime.ok).toBe(false);
    if (!missingTime.ok) {
      expect(missingTime.error.code).toBe('INVALID_INPUT');
    }

    const resA = svcA.calculate({ evaluatedAt: '2026-12-16T12:00:00Z' });
    const resB = svcB.calculate({ evaluatedAt: '2026-12-16T12:00:00Z' });
    expect(resA.ok).toBe(true);
    expect(resB.ok).toBe(true);
    if (!resA.ok || !resB.ok) return;
    expect(resA.snapshot.snapshotId).toBe('DET-CASE-WS-001-REV-1');
    expect(resA.snapshot).toEqual(resB.snapshot);

    const bundleA = svcA.exportWorkspaceBundleJson({ exportedAt: '2026-12-16T12:05:00Z' });
    const bundleB = svcB.exportWorkspaceBundleJson({ exportedAt: '2026-12-16T12:05:00Z' });
    expect(bundleA.ok).toBe(true);
    expect(bundleB.ok).toBe(true);
    if (!bundleA.ok || !bundleB.ok) return;
    expect(bundleA.json).toBe(bundleB.json);
  });

  it('round-trips JSON exports cleanly preserving BigInt, 1/3, unknown facts, ledgers, and uncovered maraji', () => {
    const source = new P0WorkspaceService({
      initialPacks: createDefaultSyntheticPacks(),
    });
    expect(source.createCase(createSampleCaseInput()).ok).toBe(true);
    expect(source.addAssetLot(createSampleLot()).ok).toBe(true);
    expect(
      source.transferBetweenAccounts({
        eventId: 'TR-RT-01',
        occurredAt: '2026-12-16T11:00:00Z',
        sourceLotId: 'LOT-WS-01',
        fromAccountId: 'ACC-MAIN',
        toAccountId: 'ACC-SAVINGS',
        destinationLotId: 'LOT-WS-02',
        amount: { amount: ExactRational.fromInteger(10_000_000n), unit: 'IRR' },
      }).ok
    ).toBe(true);
    expect(
      source.applyDeduction({
        deductionId: 'DED-RT-01',
        targetLineId: 'LINE-BIG',
        currentBalance: { amount: ExactRational.fromInteger(50_000_000n), unit: 'IRR' },
        deductionAmount: { amount: ExactRational.fromInteger(1_000_000n), unit: 'IRR' },
        reasonFa: 'کسر آزمایشی رفت‌وبرگشت',
      }).ok
    ).toBe(true);

    const calc = source.calculate({ evaluatedAt: '2026-12-16T11:10:00Z' });
    expect(calc.ok).toBe(true);

    const exportedBundle = source.exportWorkspaceBundleJson({
      exportedAt: '2026-12-16T11:15:00Z',
    });
    expect(exportedBundle.ok).toBe(true);
    if (!exportedBundle.ok) return;

    // Import into a fresh service with default packs (same packs -> allowed by default policy)
    const target = new P0WorkspaceService({
      initialPacks: createDefaultSyntheticPacks(),
    });
    const imported = target.importJson(exportedBundle.json);
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;
    expect(imported.documentKind).toBe('synthetic_workspace_bundle');
    expect(imported.packsReplaced).toBe(false);

    // Local snapshot history remains empty; imported snapshot stays isolated as unverified
    expect(target.getSnapshotHistory()).toHaveLength(0);
    const importedRep = target.getImportedReport();
    expect(importedRep.trustStatus).toBe(UNVERIFIED_IMPORTED_REPORT_STATUS);
    expect(importedRep.snapshots).toHaveLength(1);

    // BigInt, 1/3, unknown fact, and ledgers preserved accurately
    const restoredCase = target.getCaseInput()!;
    const bigLine = restoredCase.lines[0]!;
    if (bigLine.kind === 'synthetic_simple_share' && bigLine.amountFact?.status === 'known') {
      expect(bigLine.amountFact.value.amount.numerator).toBe(90_071_992_547_409_994n);
      expect(bigLine.syntheticShareRatio.toFractionString()).toBe('1/3');
    } else {
      throw new Error('Expected known BigInt simple share line');
    }
    const unknownLine = restoredCase.lines[1]!;
    if (unknownLine.kind === 'synthetic_simple_share') {
      expect(unknownLine.subjectEligibleFact.status).toBe('unknown');
    }
    expect(target.getAssetLedgerView().lots).toHaveLength(2);
    expect(target.getAssetLedgerView().transferEvents).toHaveLength(1);
    expect(target.getDeductionLedgerView().appliedDeductions).toHaveLength(1);

    // Verify imported report matches fresh calculation
    const verified = target.verifyImportedReport();
    expect(verified.ok).toBe(true);
    if (!verified.ok) return;
    expect(verified.result.verification.matched).toBe(true);
    expect(verified.result.reportTrustStatusAfterVerification).toBe(
      UNVERIFIED_IMPORTED_REPORT_STATUS
    );
    expect(verified.result.remainsNonAuthoritative).toBe(true);
    expect(verified.result.isRealFatwa).toBe(false);
    expect(verified.result.isScientificApproval).toBe(false);
    expect(verified.result.isOfficialReceiptOrSettlement).toBe(false);

    // Uncovered marja (sistani) never borrows rules from khamenei
    const sistaniService = new P0WorkspaceService({
      initialPacks: createDefaultSyntheticPacks(),
    });
    expect(
      sistaniService.createCase(
        createSampleCaseInput({
          caseId: 'CASE-SISTANI',
          taqlidContext: {
            primaryMarjaId: 'sistani',
            effectiveDate: '2026-12-16',
            periodPolicy: {
              periodId: 'P-SIS',
              periodMode: 'single_annual',
              calendarSystem: 'gregorian',
              periodStartDate: '2026-01-01',
              periodEndDate: '2026-12-31',
            },
          },
        })
      ).ok
    ).toBe(true);
    const sisCalc = sistaniService.calculate({ evaluatedAt: '2026-12-16T12:00:00Z' });
    expect(sisCalc.ok).toBe(true);
    if (!sisCalc.ok) return;
    expect(sisCalc.snapshot.outOfCoverageLineCount).toBe(2);
    expect(sisCalc.snapshot.knownSubtotalsByCurrency).toHaveLength(0);
    expect(sisCalc.snapshot.lines.every((l) => l.resolutionStatus === 'out_of_pack_coverage')).toBe(
      true
    );
  });

  it('keeps state 100% untouched on broken JSON, invalid updates, duplicate snapshotId, or failed ledger ops', () => {
    const service = new P0WorkspaceService({
      initialPacks: createDefaultSyntheticPacks(),
    });
    expect(service.createCase(createSampleCaseInput()).ok).toBe(true);
    expect(service.addAssetLot(createSampleLot()).ok).toBe(true);
    expect(service.calculate({ evaluatedAt: '2026-12-16T10:00:00Z' }).ok).toBe(true);

    const beforeState = service.getState();

    // 1. Broken JSON syntax
    const brokenImport = service.importJson('{ invalid json');
    expect(brokenImport.ok).toBe(false);
    if (!brokenImport.ok) {
      expect(brokenImport.error.code).toBe('IMPORT_FAILED');
    }

    // 2. Forged authority flag in JSON
    const exported = service.exportCaseInputJson();
    expect(exported.ok).toBe(true);
    if (!exported.ok) return;
    const forgedObj = JSON.parse(exported.json);
    forgedObj.boundaries.isRealFatwa = true;
    const forgedImport = service.importJson(JSON.stringify(forgedObj));
    expect(forgedImport.ok).toBe(false);
    if (!forgedImport.ok) {
      expect(forgedImport.error.detailCode).toBe('FORGED_AUTHORITY_OR_STATUS_FLAG');
    }

    // 3. Invalid updateCaseInput (reversed period dates)
    const badUpdate = service.updateCaseInput(
      createSampleCaseInput({
        taqlidContext: {
          primaryMarjaId: 'khamenei',
          effectiveDate: '2026-12-16',
          periodPolicy: {
            periodId: 'BAD-PERIOD',
            periodMode: 'single_annual',
            calendarSystem: 'gregorian',
            periodStartDate: '2026-12-31',
            periodEndDate: '2026-01-01',
          },
        },
      })
    );
    expect(badUpdate.ok).toBe(false);

    // 4. Duplicate snapshotId
    const dupSnap = service.calculate({
      evaluatedAt: '2026-12-16T10:30:00Z',
      snapshotId: 'CASE-WS-001-snap-v1',
    });
    expect(dupSnap.ok).toBe(false);
    if (!dupSnap.ok) {
      expect(dupSnap.error.code).toBe('DUPLICATE_SNAPSHOT_ID');
    }

    // 5. Invalid pack registration (forged non-synthetic pack)
    const badPack = service.registerPack({
      ...createUpgradedKhameneiPack(),
      isRealFatwa: true as unknown as false,
    });
    expect(badPack.ok).toBe(false);
    if (!badPack.ok) {
      expect(badPack.error.code).toBe('INVALID_PACK');
    }

    // 6. Failed transfer (overdraw balance) & duplicate lotId
    const badTransfer = service.transferBetweenAccounts({
      eventId: 'TR-FAIL-01',
      occurredAt: '2026-12-16T10:35:00Z',
      sourceLotId: 'LOT-WS-01',
      fromAccountId: 'ACC-MAIN',
      toAccountId: 'ACC-OTHER',
      destinationLotId: 'LOT-FAIL-02',
      amount: { amount: ExactRational.fromInteger(999_000_000n), unit: 'IRR' },
    });
    expect(badTransfer.ok).toBe(false);

    const dupLot = service.addAssetLot(createSampleLot());
    expect(dupLot.ok).toBe(false);

    // Entire workspace state must match beforeState identically (including active snapshot)
    expect(service.getState()).toEqual(beforeState);
    expect(service.getActiveSnapshot()?.snapshotId).toBe('CASE-WS-001-snap-v1');
  });

  it('enforces explicit different-caseId policy: rejects mixing by default, cleanly replaces only on replace_workspace', () => {
    const svcA = new P0WorkspaceService({ initialPacks: createDefaultSyntheticPacks() });
    expect(svcA.createCase(createSampleCaseInput({ caseId: 'CASE-ALPHA' })).ok).toBe(true);
    expect(svcA.addAssetLot(createSampleLot({ lotId: 'LOT-ALPHA' })).ok).toBe(true);
    expect(svcA.calculate({ evaluatedAt: '2026-12-16T10:00:00Z' }).ok).toBe(true);

    const svcB = new P0WorkspaceService({ initialPacks: createDefaultSyntheticPacks() });
    expect(svcB.createCase(createSampleCaseInput({ caseId: 'CASE-BETA' })).ok).toBe(true);
    expect(svcB.addAssetLot(createSampleLot({ lotId: 'LOT-BETA' })).ok).toBe(true);
    expect(svcB.calculate({ evaluatedAt: '2026-12-16T11:00:00Z' }).ok).toBe(true);

    const betaBundle = svcB.exportWorkspaceBundleJson({ exportedAt: '2026-12-16T11:05:00Z' });
    const betaReport = svcB.exportCalculationReportJson({ exportedAt: '2026-12-16T11:06:00Z' });
    expect(betaBundle.ok).toBe(true);
    expect(betaReport.ok).toBe(true);
    if (!betaBundle.ok || !betaReport.ok) return;

    const alphaBefore = svcA.getState();

    // Default policy rejects different caseId (never mixes Alpha and Beta)
    const rejectedBundle = svcA.importJson(betaBundle.json);
    expect(rejectedBundle.ok).toBe(false);
    if (!rejectedBundle.ok) {
      expect(rejectedBundle.error.code).toBe('CASE_ID_MISMATCH');
    }

    const rejectedReport = svcA.importJson(betaReport.json);
    expect(rejectedReport.ok).toBe(false);
    if (!rejectedReport.ok) {
      expect(rejectedReport.error.code).toBe('CASE_ID_MISMATCH');
    }
    expect(svcA.getState()).toEqual(alphaBefore);

    // Explicit replace_workspace replaces Case Alpha cleanly with zero carry-over
    const replaced = svcA.importJson(betaBundle.json, {
      onDifferentCaseId: 'replace_workspace',
    });
    expect(replaced.ok).toBe(true);
    if (!replaced.ok) return;
    expect(replaced.replacedWorkspace).toBe(true);
    expect(svcA.getCaseInput()?.caseId).toBe('CASE-BETA');
    expect(svcA.getSnapshotHistory()).toHaveLength(0);
    expect(svcA.getAssetLedgerView().lots.map((l) => l.lotId)).toEqual(['LOT-BETA']);
    expect(svcA.getImportedReport().snapshots[0]?.caseId).toBe('CASE-BETA');

    // Also guard against mixing when a fresh workspace only holds an imported report of Case Beta
    const reportOnlySvc = new P0WorkspaceService({ initialPacks: createDefaultSyntheticPacks() });
    expect(reportOnlySvc.importJson(betaReport.json).ok).toBe(true);
    const alphaInputJson = new P0WorkspaceService({ initialPacks: createDefaultSyntheticPacks() });
    expect(alphaInputJson.createCase(createSampleCaseInput({ caseId: 'CASE-ALPHA' })).ok).toBe(
      true
    );
    const exportedAlphaInput = alphaInputJson.exportCaseInputJson();
    expect(exportedAlphaInput.ok).toBe(true);
    if (!exportedAlphaInput.ok) return;

    const mixAttempt = reportOnlySvc.importJson(exportedAlphaInput.json);
    expect(mixAttempt.ok).toBe(false);
    if (!mixAttempt.ok) {
      expect(mixAttempt.error.code).toBe('CASE_ID_MISMATCH');
    }
  });

  it('enforces explicit bundled syntheticPacks replacement policy (reject / ignore / replace_explicitly)', () => {
    const exporter = new P0WorkspaceService({
      initialPacks: createDefaultSyntheticPacks().map((p) =>
        p.marjaId === 'khamenei' ? createUpgradedKhameneiPack() : p
      ),
    });
    expect(exporter.createCase(createSampleCaseInput()).ok).toBe(true);
    const bundleWithV2Pack = exporter.exportWorkspaceBundleJson({
      exportedAt: '2026-12-16T13:00:00Z',
    });
    expect(bundleWithV2Pack.ok).toBe(true);
    if (!bundleWithV2Pack.ok) return;

    const consumer = new P0WorkspaceService({
      initialPacks: createDefaultSyntheticPacks(),
    });
    expect(consumer.createCase(createSampleCaseInput()).ok).toBe(true);
    expect(consumer.calculate({ evaluatedAt: '2026-12-16T12:00:00Z' }).ok).toBe(true);

    const beforeState = consumer.getState();

    // 1. Default policy rejects silently replacing packs
    const rejected = consumer.importJson(bundleWithV2Pack.json);
    expect(rejected.ok).toBe(false);
    if (!rejected.ok) {
      expect(rejected.error.code).toBe('PACK_REPLACEMENT_NOT_ALLOWED');
    }
    expect(consumer.getState()).toEqual(beforeState);

    // 2. keep_current_ignore_bundled preserves current pack v0.1.0 and emits warning
    const ignored = consumer.importJson(bundleWithV2Pack.json, {
      packPolicy: 'keep_current_ignore_bundled',
    });
    expect(ignored.ok).toBe(true);
    if (!ignored.ok) return;
    expect(ignored.packsReplaced).toBe(false);
    expect(ignored.warningsFa.some((w) => w.includes('نادیده گرفته شدند'))).toBe(true);
    expect(
      consumer.getRegisteredPacks().find((p) => p.marjaId === 'khamenei')?.packVersion
    ).toBe('0.1.0-synthetic-p0');
    // Active snapshot remains active because neither case input, packs, nor ledgers changed
    expect(consumer.getActiveSnapshot()?.snapshotId).toBe('CASE-WS-001-snap-v1');

    // 3. replace_explicitly replaces registry to v0.2.0 and immediately invalidates active snapshot
    const replaced = consumer.importJson(bundleWithV2Pack.json, {
      packPolicy: 'replace_explicitly',
    });
    expect(replaced.ok).toBe(true);
    if (!replaced.ok) return;
    expect(replaced.packsReplaced).toBe(true);
    expect(
      consumer.getRegisteredPacks().find((p) => p.marjaId === 'khamenei')?.packVersion
    ).toBe('0.2.0-synthetic-p0');
    expect(replaced.invalidatedSnapshot?.snapshotId).toBe('CASE-WS-001-snap-v1');
    expect(consumer.getActiveSnapshot()).toBeUndefined();
  });

  it('detects tampered imported reports (amount, taqlidContext, openAssumptionsFa, pack drift) without elevating trust', () => {
    const producer = new P0WorkspaceService({
      initialPacks: createDefaultSyntheticPacks(),
    });
    expect(producer.createCase(createSampleCaseInput()).ok).toBe(true);
    expect(producer.calculate({ evaluatedAt: '2026-12-16T14:00:00Z' }).ok).toBe(true);

    const reportRes = producer.exportCalculationReportJson({
      exportedAt: '2026-12-16T14:05:00Z',
    });
    expect(reportRes.ok).toBe(true);
    if (!reportRes.ok) return;

    // Tamper 1: Alter calculatedAmount and matching subtotal
    const tamperedAmountObj = JSON.parse(reportRes.json);
    tamperedAmountObj.payload.snapshots[0].lines[0].calculatedAmount.amount.numerator = '1';
    tamperedAmountObj.payload.snapshots[0].lines[0].calculatedAmount.amount.denominator = '1';
    tamperedAmountObj.payload.snapshots[0].knownSubtotalsByCurrency[0].exactAmount.numerator = '1';
    tamperedAmountObj.payload.snapshots[0].knownSubtotalsByCurrency[0].exactAmount.denominator =
      '1';

    const verifier1 = new P0WorkspaceService({ initialPacks: createDefaultSyntheticPacks() });
    expect(verifier1.importJson(JSON.stringify(tamperedAmountObj)).ok).toBe(true);
    const v1 = verifier1.verifyImportedReport();
    expect(v1.ok).toBe(true);
    if (!v1.ok) return;
    expect(v1.result.verification.matched).toBe(false);
    expect(v1.result.verification.linesMatched).toBe(false);
    expect(v1.result.verification.subtotalsMatched).toBe(false);

    // Tamper 2: Alter taqlidContext & openAssumptionsFa (Codex PR #12 regression preserved)
    const tamperedMetaObj = JSON.parse(reportRes.json);
    tamperedMetaObj.payload.snapshots[0].taqlidContext.effectiveDate = '2026-01-01';
    tamperedMetaObj.payload.snapshots[0].openAssumptionsFa = ['فرض دست‌کاری‌شده'];

    const verifier2 = new P0WorkspaceService({ initialPacks: createDefaultSyntheticPacks() });
    expect(verifier2.importJson(JSON.stringify(tamperedMetaObj)).ok).toBe(true);
    const v2 = verifier2.verifyImportedReport();
    expect(v2.ok).toBe(true);
    if (!v2.ok) return;
    expect(v2.result.verification.matched).toBe(false);
    expect(
      v2.result.verification.mismatches.some((m) => m.includes('مشخصات مرجع، دوره یا فرض‌های باز'))
    ).toBe(true);

    // Tamper 3 / Pack drift: Verify untampered report against upgraded pack v0.2.0
    const verifier3 = new P0WorkspaceService({
      initialPacks: createDefaultSyntheticPacks().map((p) =>
        p.marjaId === 'khamenei' ? createUpgradedKhameneiPack() : p
      ),
    });
    expect(verifier3.importJson(reportRes.json).ok).toBe(true);
    const v3 = verifier3.verifyImportedReport();
    expect(v3.ok).toBe(true);
    if (!v3.ok) return;
    expect(v3.result.verification.matched).toBe(false);
    expect(v3.result.verification.packVersionsMatched).toBe(false);
    expect(verifier3.getImportedReport().trustStatus).toBe(UNVERIFIED_IMPORTED_REPORT_STATUS);
  });

  it('guarantees object ownership isolation: never leaks mutable internals, never mutates caller inputs, deeply freezes all views', () => {
    const callerPacks = createDefaultSyntheticPacks().map((p) => ({
      ...p,
      supportedPeriodModes: [...p.supportedPeriodModes],
      rules: p.rules.map((r) => ({ ...r })),
    }));
    const callerCase = createSampleCaseInput();
    const callerLot = createSampleLot();

    const service = new P0WorkspaceService({ initialPacks: callerPacks });
    expect(service.createCase(callerCase).ok).toBe(true);
    expect(service.addAssetLot(callerLot).ok).toBe(true);
    expect(service.calculate({ evaluatedAt: '2026-12-16T15:00:00Z' }).ok).toBe(true);

    // Caller-owned objects must NOT be frozen by the service
    expect(Object.isFrozen(callerPacks)).toBe(false);
    expect(Object.isFrozen(callerPacks[0])).toBe(false);
    expect(Object.isFrozen(callerCase)).toBe(false);
    expect(Object.isFrozen(callerCase.taqlidContext)).toBe(false);
    expect(Object.isFrozen(callerLot)).toBe(false);

    // Mutating caller-owned objects after submission must have zero effect on service state
    (callerPacks[0] as { packVersion: string }).packVersion = '9.9.9-MUTATED';
    (callerCase as { caseId: string }).caseId = 'MUTATED-CASE-ID';
    (callerLot as { labelFa: string }).labelFa = 'MUTATED-LOT';

    expect(service.getCaseInput()?.caseId).toBe('CASE-WS-001');
    expect(service.getRegisteredPacks().find((p) => p.marjaId === 'khamenei')?.packVersion).toBe(
      '0.1.0-synthetic-p0'
    );
    expect(service.getAssetLedgerView().lots[0]?.labelFa).toBe('موجودی آزمایشی حساب اصلی');

    // All read/view outputs must be deeply frozen and NEVER leak internal mutable instances
    const state = service.getState();
    expect(Object.isFrozen(state)).toBe(true);
    expect(Object.isFrozen(state.caseInput)).toBe(true);
    expect(Object.isFrozen(state.activeSnapshot)).toBe(true);
    expect(Object.isFrozen(state.snapshotHistory)).toBe(true);
    expect(Object.isFrozen(state.registeredPacks)).toBe(true);
    expect(Object.isFrozen(state.assetLedger)).toBe(true);
    expect(Object.isFrozen(state.assetLedger.lots)).toBe(true);
    expect(Object.isFrozen(state.deductionLedger)).toBe(true);
    expect(Object.isFrozen(state.importedReport)).toBe(true);

    // Assert no internal mutable classes are leaked anywhere in state
    const values = Object.values(state);
    for (const v of values) {
      expect(v instanceof SyntheticPackRegistry).toBe(false);
      expect(v instanceof AssetLedger).toBe(false);
      expect(v instanceof DeductionLedger).toBe(false);
    }
  });
});
