import { expect, it } from 'vitest';
import { KhumsYarAppCoordinator } from '../src/app/index.js';
import { createSequentialIdFactory } from '../src/platform/index.js';

it('protects observed and caller-owned draft data from external mutation', () => {
  const c = new KhumsYarAppCoordinator();
  const r = c.createCase({ titleFa: 'SYNTH-OWNERSHIP' });
  if (!r.ok) throw new Error('fixture');
  const draft = { ...c.getState().activeCase!.drafts.lineDraft };
  c.setLineDraft(r.caseId, draft);
  draft.labelFa = 'SYNTH-EXTERNAL-MUTATION';
  expect(c.getState().activeCase!.drafts.lineDraft.labelFa).not.toBe(draft.labelFa);
  expect(Object.isFrozen(c.getState().activeCase!.drafts)).toBe(true);
  expect(Object.isFrozen(draft)).toBe(false);
});

it('rejects duplicate generated case IDs without overwriting existing cases', () => {
  const ids = { ...createSequentialIdFactory(), nextCaseId: () => 'SYNTH-SAME-ID' };
  const c = new KhumsYarAppCoordinator({ ids });
  expect(c.createCase({ titleFa: 'SYNTH-FIRST' }).ok).toBe(true);
  expect(c.createCase({ titleFa: 'SYNTH-SECOND' }).ok).toBe(false);
  expect(c.getState().cases).toHaveLength(1);
  expect(c.getState().cases[0]?.titleFa).toBe('SYNTH-FIRST');
});

it('reindexes a report-only replacement to its incoming case ID', () => {
  const source = new KhumsYarAppCoordinator({ ids: createSequentialIdFactory('SOURCE') });
  const a = source.createCase({ titleFa: 'SYNTH-SOURCE' });
  if (!a.ok) throw new Error('fixture');
  source.calculate(a.caseId);
  const exported = source.exportJson(a.caseId, 'synthetic_calculation_report');
  if (!exported.ok) throw new Error('fixture');
  const c = new KhumsYarAppCoordinator({ ids: createSequentialIdFactory('TARGET') });
  const b = c.createCase({ titleFa: 'SYNTH-TARGET' });
  if (!b.ok) throw new Error('fixture');
  expect(c.importJson(b.caseId, exported.json, { onDifferentCaseId: 'replace_workspace' }).ok).toBe(true);
  expect(c.getState().activeCaseId).toBe(a.caseId);
  expect(c.getState().cases.map(x => x.caseId)).toEqual([a.caseId]);
});
