import { expect, it } from 'vitest';
import { P0WorkspaceService, createDefaultSyntheticPacks, type SyntheticEvaluationRequest } from '../src/core/index.js';

function request(caseId: string): SyntheticEvaluationRequest {
  return { caseId, evaluatedAt: '2026-12-16T10:00:00Z', lines: [], taqlidContext: {
    primaryMarjaId: 'khamenei', effectiveDate: '2026-12-16', periodPolicy: {
      periodId: 'SYNTH-REGRESSION-PERIOD', periodMode: 'single_annual', calendarSystem: 'gregorian',
      periodStartDate: '2026-01-01', periodEndDate: '2026-12-31',
    },
  } };
}

it('requires explicit replacement when the workspace contains only an imported report', () => {
  const packs = createDefaultSyntheticPacks();
  const source = new P0WorkspaceService({ initialPacks: packs });
  expect(source.createCase(request('SYNTH-A')).ok).toBe(true);
  expect(source.calculate({ evaluatedAt: '2026-12-16T10:00:00Z' }).ok).toBe(true);
  const exported = source.exportCalculationReportJson({ includeSourceCaseInput: false });
  if (!exported.ok) throw new Error(exported.error.messageFa);
  const service = new P0WorkspaceService({ initialPacks: packs });
  expect(service.importJson(exported.json).ok).toBe(true);
  expect(service.getCaseInput()).toBeUndefined();
  const before = service.getState();
  const rejected = service.createCase(request('SYNTH-B'));
  expect(rejected.ok).toBe(false);
  expect(service.getState()).toEqual(before);
  expect(service.createCase(request('SYNTH-B'), { replaceExisting: true }).ok).toBe(true);
  expect(service.getImportedReport().snapshots).toEqual([]);
  expect(service.getCaseInput()?.caseId).toBe('SYNTH-B');
});
