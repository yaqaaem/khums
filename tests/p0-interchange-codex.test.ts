import { expect, it } from 'vitest';
import { createDefaultSyntheticPacks, SyntheticPackRegistry, evaluateSyntheticCase, verifyImportedSnapshot, decodeInterchangeJson, type SyntheticEvaluationRequest } from '../src/core/index.js';

it('rejects altered report context and open assumptions even when numeric results match', () => {
  const registry = new SyntheticPackRegistry(createDefaultSyntheticPacks());
  const input: SyntheticEvaluationRequest = {
    caseId: 'SYNTH-CONTEXT-REGRESSION', evaluatedAt: '2026-03-20T12:00:00Z',
    taqlidContext: { primaryMarjaId: 'khamenei', effectiveDate: '2026-03-20', periodPolicy: {
      periodId: 'SYNTH-PERIOD', periodMode: 'single_annual', calendarSystem: 'jalali',
      periodStartDate: '2025-03-21', periodEndDate: '2026-03-20',
    } }, lines: [],
  };
  const snapshot = evaluateSyntheticCase(input, registry, { snapshotId: 'SYNTH-SNAPSHOT', version: 1 });
  expect(verifyImportedSnapshot(snapshot, input, registry).matched).toBe(true);
  expect(verifyImportedSnapshot({ ...snapshot, taqlidContext: { ...snapshot.taqlidContext, primaryMarjaId: 'sistani' } }, input, registry).matched).toBe(false);
  expect(verifyImportedSnapshot({ ...snapshot, openAssumptionsFa: ['SYNTH-ALTERED-ASSUMPTION'] }, input, registry).matched).toBe(false);
});

it('counts unpaired UTF-16 surrogates without skipping following input', () => {
  const text = '{"x":"' + '\ud800' + 'AAAAAA"}';
  const result = decodeInterchangeJson(text, { maxBytes: 16 });
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.error.code).toBe('PAYLOAD_TOO_LARGE');
});
