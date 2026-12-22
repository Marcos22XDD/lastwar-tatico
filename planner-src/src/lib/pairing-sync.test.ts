import { describe, expect, it } from 'vitest';
import { seedState } from './seed';
import { applySharedDoc, buildSharedDoc, mergeSharedDocs } from './pairing-sync';
import type { AppState } from './types';

function base(): AppState {
  const s = seedState();
  s.tasks = [
    { id: 't-shared', title: 'Comprar ração', owner: 'ambos', done: false, priority: 'media', createdAt: '2026-12-22T10:00:00Z' },
    { id: 't-private', title: 'Segredo do Marcos', owner: 'marcos', done: false, priority: 'alta', createdAt: '2026-12-22T10:00:00Z', isPrivate: true, privateOwner: 'marcos' },
  ];
  s.wishlist = [
    { id: 'w-private', name: 'Presente surpresa', createdAt: '2026-12-22T10:00:00Z', status: 'resfriando', isPrivate: true, privateOwner: 'rhayanne' },
  ];
  s.healthLogs = [{ id: 'h1', person: 'rhayanne', date: '2026-12-22', time: '10:00', feeling: 'bem', systolic: 120 }];
  s.notes = [{ id: 'n1', person: 'marcos', title: 'Nota', body: 'privada', isPrivate: true, createdAt: '2026-12-22T10:00:00Z' }];
  return s;
}

describe('pairing-sync: Só meu nunca sai do aparelho', () => {
  it('documento não contém tarefa/desejo privado, saúde nem notas', () => {
    const doc = buildSharedDoc(base(), null);
    const json = JSON.stringify(doc);
    expect(json).not.toContain('Segredo do Marcos');
    expect(json).not.toContain('Presente surpresa');
    expect(json).not.toContain('privada');
    expect(doc.tasks.map((t) => t.id)).toEqual(['t-shared']);
    expect(doc.wishlist).toEqual([]);
  });

  it('run todo privado vira null; etapa privada some do run misto', () => {
    const s = base();
    s.activeRun = {
      id: 'run1', templateId: 'x', templateName: 'Roupa', startedAt: '2026-12-22T10:00:00Z', urgent: false, cancelled: false,
      steps: [
        { id: 's1', templateStepId: 'a', title: 'Estender', status: 'running', holder: 'marcos', handoffs: 0 },
        { id: 's2', templateStepId: 'b', title: 'Etapa secreta', status: 'waiting', holder: 'marcos', handoffs: 0, isPrivate: true },
      ],
    };
    const doc = buildSharedDoc(s, null);
    expect(doc.activeRun?.steps.map((x) => x.title)).toEqual(['Estender']);
    s.activeRun.steps = s.activeRun.steps.filter((x) => x.isPrivate);
    expect(buildSharedDoc(s, null).activeRun).toBeNull();
  });

  it('aplicar documento preserva privados, saúde, notas e perfil locais', () => {
    const local = base();
    const other = base();
    other.currentPerson = 'rhayanne';
    other.tasks = [{ id: 't-other', title: 'Tarefa da Rhayanne', owner: 'ambos', done: false, priority: 'baixa', createdAt: '2026-12-22T11:00:00Z' }];
    const applied = applySharedDoc(local, buildSharedDoc(other, null));
    expect(applied.currentPerson).toBe('marcos');
    expect(applied.tasks.map((t) => t.id).sort()).toEqual(['t-other', 't-private']);
    expect(applied.healthLogs).toHaveLength(1);
    expect(applied.notes).toHaveLength(1);
    expect(applied.wishlist.map((w) => w.id)).toEqual(['w-private']);
  });
});

describe('pairing-sync: merge e exclusões', () => {
  it('união por id e tombstone impede ressurreição', () => {
    const a = buildSharedDoc(base(), null, new Date('2026-12-22T10:00:00Z'));
    const s2 = base();
    s2.tasks = s2.tasks.filter((t) => t.id !== 't-shared');
    const b = buildSharedDoc(s2, a, new Date('2026-12-22T12:00:00Z'));
    expect(b.tombstones).toContainEqual(expect.objectContaining({ kind: 'tasks', id: 't-shared' }));
    const merged = mergeSharedDocs(a, b, new Date('2026-12-22T12:05:00Z'));
    expect(merged.tasks.map((t) => t.id)).not.toContain('t-shared');
  });

  it('run encerrado não ressuscita no merge', () => {
    const s = base();
    s.activeRun = {
      id: 'run9', templateId: 'x', templateName: 'Louça', startedAt: '2026-12-22T10:00:00Z', urgent: true, cancelled: false,
      steps: [{ id: 's1', templateStepId: 'a', title: 'Lavar', status: 'ringing', holder: 'marcos', handoffs: 0 }],
    };
    const withRun = buildSharedDoc(s, null, new Date('2026-12-22T10:01:00Z'));
    const s2 = { ...s, activeRun: null };
    const ended = buildSharedDoc(s2, withRun, new Date('2026-12-22T10:02:00Z'));
    expect(ended.endedRun?.id).toBe('run9');
    expect(mergeSharedDocs(withRun, ended).activeRun).toBeNull();
    expect(mergeSharedDocs(ended, withRun).activeRun).toBeNull();
  });

  it('assumir (holder muda) vence pelo documento mais novo', () => {
    const s = base();
    s.activeRun = {
      id: 'run7', templateId: 'x', templateName: 'Roupa', startedAt: '2026-12-22T10:00:00Z', urgent: true, cancelled: false,
      steps: [{ id: 's1', templateStepId: 'a', title: 'Recolher', status: 'ringing', holder: 'marcos', handoffs: 0 }],
    };
    const before = buildSharedDoc(s, null, new Date('2026-12-22T10:01:00Z'));
    const s2 = structuredClone(s);
    s2.activeRun!.steps[0].holder = 'rhayanne';
    s2.activeRun!.steps[0].handoffs = 1;
    const after = buildSharedDoc(s2, before, new Date('2026-12-22T10:03:00Z'));
    const merged = mergeSharedDocs(before, after, new Date('2026-12-22T10:04:00Z'));
    expect(merged.activeRun?.steps[0].holder).toBe('rhayanne');
    expect(merged.activeRun?.steps[0].handoffs).toBe(1);
  });
});
