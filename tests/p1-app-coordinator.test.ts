import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { KhumsYarAppCoordinator } from '../src/app/index.js';
import { createFixedClockAdapter, createSequentialIdFactory } from '../src/platform/index.js';

function createDeterministicCoordinator(): KhumsYarAppCoordinator {
  return new KhumsYarAppCoordinator({
    clock: createFixedClockAdapter('2026-03-21T10:00:00Z'),
    ids: createSequentialIdFactory('TEST'),
  });
}

function collectSourceFiles(dirPath: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dirPath)) {
    const full = join(dirPath, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      results.push(...collectSourceFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry)) {
      results.push(full);
    }
  }
  return results;
}

describe('P1-A KhumsYarAppCoordinator — multi-case isolation, drafts, invalidation & interchange', () => {
  it('isolates multiple in-memory cases completely across lines, drafts, ledgers, and snapshots', () => {
    const coordinator = createDeterministicCoordinator();

    const c1 = coordinator.createCase({ titleFa: 'پرونده الف', primaryMarjaId: 'khamenei' });
    const c2 = coordinator.createSampleCase('SYNTH-SAMPLE-MIXED-STATES');
    expect(c1.ok).toBe(true);
    expect(c2.ok).toBe(true);
    if (!c1.ok || !c2.ok) return;

    // Modify draft and add a line in Case 1 only
    coordinator.selectCase(c1.caseId);
    coordinator.setLineDraft(c1.caseId, {
      kind: 'synthetic_simple_share',
      labelFa: 'پس‌انداز اختصاصی پرونده الف',
      amountStatus: 'known',
      rawAmount: '5000000',
      unit: 'TOMAN',
      amountBasisNoteFa: '',
      amountRuleRef: '',
      amountUnknownReasonFa: '',
      shareRatioText: '1/5',
      subjectStatus: 'known',
      subjectEligible: 'true',
      subjectBasisNoteFa: '',
      subjectRuleRef: '',
      subjectUnknownReasonFa: '',
    });
    const committed = coordinator.commitLineDraft(c1.caseId);
    expect(committed.ok).toBe(true);

    // Leave an unfinished draft in Case 1
    coordinator.updateAssetLotDraft(c1.caseId, {
      accountId: 'ACC-CASE-1-ONLY',
      labelFa: 'پیش‌نویس ناتمام پرونده الف',
      rawAmount: 'not-a-number',
      unit: 'TOMAN',
    });

    const calc1 = coordinator.calculate(c1.caseId);
    expect(calc1.ok).toBe(true);

    // Switch to Case 2 and verify ZERO leakage from Case 1
    coordinator.selectCase(c2.caseId);
    const state2 = coordinator.getState();
    expect(state2.activeCase?.caseId).toBe(c2.caseId);
    expect(state2.activeCase?.drafts.assetLot.accountId).not.toBe('ACC-CASE-1-ONLY');
    expect(state2.activeCase?.workspace.snapshotHistory).toHaveLength(0);
    expect(
      state2.activeCase?.workspace.caseInput?.lines.some(
        (l) => l.labelFa === 'پس‌انداز اختصاصی پرونده الف'
      )
    ).toBe(false);

    // Rename & delete Case 2; verify Case 1 still has its exact draft & active snapshot
    const renamed = coordinator.renameCase(c2.caseId, 'پرونده ب تغییرنام‌یافته');
    expect(renamed.ok).toBe(true);
    const deleted = coordinator.deleteCase(c2.caseId);
    expect(deleted.ok).toBe(true);

    const stateAfterDelete = coordinator.getState();
    expect(stateAfterDelete.cases).toHaveLength(1);
    expect(stateAfterDelete.activeCase?.caseId).toBe(c1.caseId);
    expect(stateAfterDelete.activeCase?.drafts.assetLot.accountId).toBe('ACC-CASE-1-ONLY');
    expect(stateAfterDelete.activeCase?.workspace.activeSnapshot?.version).toBe(1);
  });

  it('keeps unfinished drafts separated from valid core inputs and never coerces unknown facts to 0 or false', () => {
    const coordinator = createDeterministicCoordinator();
    const created = coordinator.createCase({ titleFa: 'پرونده نامعلوم', primaryMarjaId: 'sistani' });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    // Attempt to commit invalid draft (missing explicit currency unit)
    coordinator.setLineDraft(created.caseId, {
      kind: 'synthetic_simple_share',
      labelFa: 'ردیف ناقص بدون واحد',
      amountStatus: 'known',
      rawAmount: '1000000',
      unit: '',
      amountBasisNoteFa: '',
      amountRuleRef: '',
      amountUnknownReasonFa: '',
      shareRatioText: '1/5',
      subjectStatus: 'known',
      subjectEligible: 'true',
      subjectBasisNoteFa: '',
      subjectRuleRef: '',
      subjectUnknownReasonFa: '',
    });
    const failed = coordinator.commitLineDraft(created.caseId);
    expect(failed.ok).toBe(false);
    // Draft stays preserved so user does not lose typed text; core case lines remain empty
    const afterFail = coordinator.getState();
    expect(afterFail.activeCase?.workspace.caseInput?.lines).toHaveLength(0);
    expect(afterFail.activeCase?.drafts.lineDraft.labelFa).toBe('ردیف ناقص بدون واحد');

    // Now submit an explicit UNKNOWN amount & UNKNOWN eligibility line
    coordinator.setLineDraft(created.caseId, {
      kind: 'synthetic_simple_share',
      labelFa: 'دارایی نامعلوم بدون تبدیل به صفر',
      amountStatus: 'unknown',
      rawAmount: '',
      unit: '',
      amountBasisNoteFa: '',
      amountRuleRef: '',
      amountUnknownReasonFa: 'صورت‌حساب در دسترس نیست',
      shareRatioText: '1/5',
      subjectStatus: 'unknown',
      subjectEligible: '',
      subjectBasisNoteFa: '',
      subjectRuleRef: '',
      subjectUnknownReasonFa: 'شمول آن هنوز روشن نیست',
    });
    const okCommit = coordinator.commitLineDraft(created.caseId);
    expect(okCommit.ok).toBe(true);

    const calc = coordinator.calculate(created.caseId);
    expect(calc.ok).toBe(true);
    if (!calc.ok) return;

    expect(calc.snapshot.caseCompleteness).toBe('blocked_or_out_of_coverage');
    expect(calc.snapshot.knownSubtotalsByCurrency).toHaveLength(0);
    expect(calc.snapshot.lines[0]?.resolutionStatus).toBe('incomplete_user_data');
    expect(calc.snapshot.lines[0]?.calculatedAmount).toBeUndefined();
  });

  it('invalidates active snapshot on input, pack, or ledger mutation without overwriting history', () => {
    const coordinator = createDeterministicCoordinator();
    const created = coordinator.createSampleCase('SYNTH-SAMPLE-MIXED-STATES');
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const v1 = coordinator.calculate(created.caseId);
    expect(v1.ok).toBe(true);
    if (!v1.ok) return;
    expect(v1.snapshot.status).toBe('active');
    expect(v1.snapshot.externalAuthorityLineCount).toBe(1);
    expect(v1.snapshot.openLineCount).toBeGreaterThan(0);

    // Toggle pack to empty_not_covered -> invalidates v1 and causes out_of_pack_coverage on v2
    const toggled = coordinator.toggleMarjaPackCoverage(
      created.caseId,
      'khamenei',
      'empty_not_covered'
    );
    expect(toggled.ok).toBe(true);

    const midState = coordinator.getState().activeCase!;
    expect(midState.workspace.hasPendingRecalculation).toBe(true);
    expect(midState.workspace.activeSnapshot).toBeUndefined();
    expect(midState.workspace.snapshotHistory[0]?.status).toBe('superseded');

    const v2 = coordinator.calculate(created.caseId);
    expect(v2.ok).toBe(true);
    if (!v2.ok) return;

    expect(v2.snapshot.version).toBe(2);
    expect(v2.snapshot.supersedesSnapshotId).toBe(v1.snapshot.snapshotId);
    expect(v2.snapshot.outOfCoverageLineCount).toBeGreaterThan(0);
    expect(coordinator.getState().activeCase?.workspace.snapshotHistory).toHaveLength(2);
  });

  it('executes atomic transfers, mixed-pool guard, and duplicate deduction protection via P0WorkspaceService', () => {
    const coordinator = createDeterministicCoordinator();
    const created = coordinator.createSampleCase('SYNTH-SAMPLE-MIXED-POOL');
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    // Mixed pool check on SYNTH-ACC-MIXED must fail conservatively without explicit rule
    coordinator.updateMixedPoolCheckDraft(created.caseId, {
      accountId: 'SYNTH-ACC-MIXED',
      explicitAllocationRuleRef: '',
    });
    const checkBlocked = coordinator.checkMixedPoolWithdrawal(created.caseId);
    expect(checkBlocked.ok).toBe(true);
    if (!checkBlocked.ok) return;
    expect(checkBlocked.result.ok).toBe(false);
    if (!checkBlocked.result.ok) {
      expect(checkBlocked.result.code).toBe('MIXED_POOL_ALLOCATION_UNSPECIFIED');
    }

    // Atomic transfer from SYNTH-LOT-MX1 to SYNTH-ACC-DEST conserves total balance
    coordinator.updateTransferDraft(created.caseId, {
      sourceLotId: 'SYNTH-LOT-MX1',
      fromAccountId: 'SYNTH-ACC-MIXED',
      toAccountId: 'SYNTH-ACC-DEST',
      rawAmount: '2000000',
      unit: 'TOMAN',
      labelFa: 'انتقال بخشی به حساب دوم',
    });
    const xfer = coordinator.transferBetweenAccountsFromDraft(created.caseId);
    expect(xfer.ok).toBe(true);

    const lots = coordinator.getState().activeCase!.workspace.assetLedger.lots;
    const srcLot = lots.find((l) => l.lotId === 'SYNTH-LOT-MX1');
    expect(srcLot?.remainingAmount.amount.toExactDisplayString()).toBe('8000000');
    expect(coordinator.getState().activeCase!.workspace.assetLedger.transferEvents).toHaveLength(1);

    // Duplicate deduction protection & no negative clamping
    coordinator.updateDeductionDraft(created.caseId, {
      deductionId: 'DED-ONCE',
      targetLineId: 'LINE-MP-1',
      currentBalanceRaw: '1000000',
      deductionAmountRaw: '400000',
      unit: 'TOMAN',
      reasonFa: 'کسر آزمایشی اول',
    });
    expect(coordinator.applyDeductionFromDraft(created.caseId).ok).toBe(true);

    // Repeating same deductionId must fail without mutating ledger
    coordinator.updateDeductionDraft(created.caseId, {
      deductionId: 'DED-ONCE',
      targetLineId: 'LINE-MP-1',
      currentBalanceRaw: '600000',
      deductionAmountRaw: '100000',
      unit: 'TOMAN',
      reasonFa: 'تکرار غیرمجاز',
    });
    const dupRes = coordinator.applyDeductionFromDraft(created.caseId);
    expect(dupRes.ok).toBe(false);
    expect(
      coordinator.getState().activeCase!.workspace.deductionLedger.appliedDeductions
    ).toHaveLength(1);
  });

  it('supports JSON export, conflict policies, case-collision guard, and non-authoritative report verification', () => {
    const coordinator = createDeterministicCoordinator();
    const c1 = coordinator.createSampleCase('SYNTH-SAMPLE-MIXED-STATES');
    const c2 = coordinator.createCase({ titleFa: 'پرونده دوم', primaryMarjaId: 'makarem' });
    expect(c1.ok && c2.ok).toBe(true);
    if (!c1.ok || !c2.ok) return;

    const calc = coordinator.calculate(c1.caseId);
    expect(calc.ok).toBe(true);

    const exportedReport = coordinator.exportJson(c1.caseId, 'synthetic_calculation_report');
    expect(exportedReport.ok).toBe(true);
    if (!exportedReport.ok) return;
    expect(JSON.parse(exportedReport.json).boundaries.isEncryptedOrSigned).toBe(false);

    // Importing Case 1's report into Case 2 with default reject policy must fail non-destructively
    const rejected = coordinator.importJson(c2.caseId, exportedReport.json, {
      onDifferentCaseId: 'reject',
    });
    expect(rejected.ok).toBe(false);

    // Importing Case 1's report into Case 2 with replace_workspace must ALSO be blocked while Case 1 exists in catalog
    const collisionBlocked = coordinator.importJson(c2.caseId, exportedReport.json, {
      onDifferentCaseId: 'replace_workspace',
    });
    expect(collisionBlocked.ok).toBe(false);
    if (!collisionBlocked.ok) {
      expect(collisionBlocked.error.code).toBe('CASE_ALREADY_EXISTS');
    }

    // Importing Case 1's report into Case 1 itself succeeds and can be verified technically
    const importedIntoC1 = coordinator.importJson(c1.caseId, exportedReport.json, {
      onDifferentCaseId: 'reject',
    });
    expect(importedIntoC1.ok).toBe(true);

    const verified = coordinator.verifyImportedReport(c1.caseId);
    expect(verified.ok).toBe(true);
    if (!verified.ok) return;
    expect(verified.result.verification.matched).toBe(true);
    expect(verified.result.remainsNonAuthoritative).toBe(true);
    expect(verified.result.isRealFatwa).toBe(false);
    expect(verified.result.isScientificApproval).toBe(false);
    expect(verified.result.isOfficialReceiptOrSettlement).toBe(false);

    // Deleting Case 1 allows importing the JSON cleanly as a new isolated case
    coordinator.deleteCase(c1.caseId);
    const asNew = coordinator.importJsonAsNewCase(exportedReport.json, 'گزارش واردشده مستقل');
    expect(asNew.ok).toBe(true);
  });
});

describe('P1-A Architectural, Zero-Persistence, Offline & Android Hardening Static Audits', () => {
  const root = resolve(process.cwd());

  it('contains ZERO persistent storage APIs in src/app, src/platform, and src/ui', () => {
    const dirs = ['src/app', 'src/platform', 'src/ui'].map((d) => join(root, d));
    const forbidden = /\b(localStorage|sessionStorage|indexedDB|openDatabase|SQLite|@capacitor\/preferences|@capacitor\/filesystem)\b/;
    for (const dir of dirs) {
      for (const file of collectSourceFiles(dir)) {
        const raw = readFileSync(file, 'utf8');
        const withoutComments = raw
          .replace(/\/\*[\s\S]*?\*\//g, '')
          .replace(/^\s*\/\/.*$/gm, '');
        expect(withoutComments, `Forbidden persistence API found in ${file}`).not.toMatch(forbidden);
      }
    }
  });

  it('keeps src/core and src/app strictly free of React/DOM/Capacitor imports', () => {
    const forbidden = /from\s+['"](react|react-dom|@capacitor\/)/;
    for (const dir of ['src/core', 'src/app']) {
      for (const file of collectSourceFiles(join(root, dir))) {
        const content = readFileSync(file, 'utf8');
        expect(content, `Forbidden UI/platform import in ${file}`).not.toMatch(forbidden);
      }
    }
  });

  it('keeps index.html, src/index.css, and capacitor.config.ts free of remote network URLs', () => {
    for (const rel of ['index.html', 'src/index.css', 'capacitor.config.ts']) {
      const content = readFileSync(join(root, rel), 'utf8');
      expect(content, `Remote URL found in ${rel}`).not.toMatch(/https?:\/\//i);
    }
    const capConfig = readFileSync(join(root, 'capacitor.config.ts'), 'utf8');
    expect(capConfig).not.toMatch(/\bserver\s*:\s*\{[\s\S]*\burl\s*:/);
  });

  it('verifies Android shell security hardening files exist and enforce backup/D2D/FLAG_SECURE rules', () => {
    const manifest = readFileSync(
      join(root, 'android/app/src/main/AndroidManifest.xml'),
      'utf8'
    );
    expect(manifest).toContain('android:allowBackup="false"');
    expect(manifest).toContain('android:fullBackupContent="@xml/backup_rules"');
    expect(manifest).toContain('android:dataExtractionRules="@xml/data_extraction_rules"');
    expect(manifest).toContain('android:usesCleartextTraffic="false"');

    const backupRules = readFileSync(
      join(root, 'android/app/src/main/res/xml/backup_rules.xml'),
      'utf8'
    );
    expect(backupRules).toContain('<exclude domain="database"');
    expect(backupRules).toContain('<exclude domain="sharedpref"');

    const dataRules = readFileSync(
      join(root, 'android/app/src/main/res/xml/data_extraction_rules.xml'),
      'utf8'
    );
    expect(dataRules).toContain('<cloud-backup>');
    expect(dataRules).toContain('<device-transfer>');

    const mainActivity = readFileSync(
      join(
        root,
        'android/app/src/main/java/org/afaqtahavol/khumsyar/p1a/synthetic/MainActivity.java'
      ),
      'utf8'
    );
    expect(mainActivity).toContain('WindowManager.LayoutParams.FLAG_SECURE');
  });
});
