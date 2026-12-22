import { describe, expect, it } from 'vitest';
import {
  buildChoreRunRow, buildChoreStepRow, buildTaskRow, buildWishlistRow,
  hasActiveStep, isRunSyncable, mergeTasks, normalizeChoreStepStatus,
  normalizeHolder, normalizePriority, runFromRows, shouldPushHandoffStep,
} from './sync';
import { emptyPipa } from './conscious-buying';
import { newUuid } from './uuid';
import type { ChoreRun, ChoreStepRun, Task, WishlistItem } from './types';

function task(over: Partial<Task> = {}): Task {
  return {
    id: 't1', title: 'Comprar ração', owner: 'ambos', done: false,
    priority: 'media', createdAt: '2026-12-01T10:00:00', ...over,
  };
}

function wish(over: Partial<WishlistItem> = {}): WishlistItem {
  return {
    id: 'w1', name: 'Airfryer', createdAt: '2026-12-01T10:00:00',
    status: 'resfriando', coolingEndsAt: '2026-12-08T10:00:00',
    pipa: emptyPipa(), approvals: [], ...over,
  };
}

describe('mergeTasks — o servidor nunca apaga o dado local (P2-12)', () => {
  it('mantém a tarefa só local quando o servidor volta vazio', () => {
    const merged = mergeTasks([task()], []);
    expect(merged).toHaveLength(1);
    expect(merged[0].id).toBe('t1');
  });
  it('acrescenta a tarefa só do servidor sem tocar na local', () => {
    const merged = mergeTasks([task()], [task({ id: 't2', title: 'Do outro celular' })]);
    expect(merged.map((t) => t.id).sort()).toEqual(['t1', 't2']);
  });
  it('no conflito do mesmo id, o servidor vence (regra determinística)', () => {
    const merged = mergeTasks(
      [task({ title: 'Local', done: false })],
      [task({ title: 'Servidor', done: true })],
    );
    expect(merged).toHaveLength(1);
    expect(merged[0].title).toBe('Servidor');
    expect(merged[0].done).toBe(true);
  });
  it('sem duplicata quando o mesmo id já está nos dois lados', () => {
    expect(mergeTasks([task()], [task()])).toHaveLength(1);
  });
});

describe('normalizePriority — valor inválido do servidor não vaza', () => {
  it('aceita os três valores válidos', () => {
    expect(normalizePriority('baixa')).toBe('baixa');
    expect(normalizePriority('media')).toBe('media');
    expect(normalizePriority('alta')).toBe('alta');
  });
  it('qualquer outra coisa vira media', () => {
    expect(normalizePriority('urgente')).toBe('media');
    expect(normalizePriority(undefined)).toBe('media');
    expect(normalizePriority(3)).toBe('media');
  });
});

describe('buildTaskRow / buildWishlistRow — "Só meu" nunca sai do aparelho', () => {
  it('tarefa compartilhada vira linha com household_id', () => {
    const row = buildTaskRow(task(), 'hh-1');
    expect(row).not.toBeNull();
    expect(row?.household_id).toBe('hh-1');
    expect(row?.is_private).toBe(false);
  });
  it('tarefa "Só meu" não gera linha nenhuma', () => {
    expect(buildTaskRow(task({ isPrivate: true, privateOwner: 'marcos' }), 'hh-1')).toBeNull();
  });
  it('desejo compartilhado vira linha', () => {
    const row = buildWishlistRow(wish(), 'hh-1');
    expect(row).not.toBeNull();
    expect(row?.status).toBe('resfriando');
  });
  it('desejo "Só meu" não gera linha nenhuma', () => {
    expect(buildWishlistRow(wish({ isPrivate: true, privateOwner: 'rhayanne' }), 'hh-1')).toBeNull();
  });
  it('desejo sem PIPA não envia pipa null (coluna é NOT NULL)', () => {
    const row = buildWishlistRow(wish({ pipa: undefined }), 'hh-1');
    expect(row).not.toBeNull();
    expect('pipa' in (row ?? {})).toBe(false);
  });
});

describe('shouldPushHandoffStep — push nunca leva tarefa privada', () => {
  it('etapa compartilhada pode avisar o outro parceiro', () => {
    expect(shouldPushHandoffStep({ isPrivate: false })).toBe(true);
    expect(shouldPushHandoffStep({})).toBe(true);
  });
  it('etapa "Só meu" nunca vira push', () => {
    expect(shouldPushHandoffStep({ isPrivate: true })).toBe(false);
  });
});

const RUN_ID = '123e4567-e89b-42d3-a456-426614174000';
const STEP_ID = '123e4567-e89b-42d3-a456-426614174001';
const HH = '123e4567-e89b-42d3-a456-426614174099';

function step(over: Partial<ChoreStepRun> = {}): ChoreStepRun {
  return {
    id: STEP_ID, templateStepId: 'tpl-step-1', title: 'Lavar a louça',
    status: 'running', holder: 'marcos', handoffs: 0,
    endsAt: '2026-12-08T10:40:00.000Z', ...over,
  };
}

function run(over: Partial<ChoreRun> = {}): ChoreRun {
  return {
    id: RUN_ID, templateId: 'tpl-1', templateName: 'Roupa completa',
    startedAt: '2026-12-08T10:00:00.000Z', urgent: false, cancelled: false,
    steps: [step()], ...over,
  };
}

describe('Bastão no servidor — buildChoreRunRow / buildChoreStepRow (P2-12)', () => {
  it('run compartilhado vira linha com template_id null (templates não sincronizam)', () => {
    const row = buildChoreRunRow(run(), HH);
    expect(row).not.toBeNull();
    expect(row?.id).toBe(RUN_ID);
    expect(row?.household_id).toBe(HH);
    expect(row?.template_id).toBeNull();
    expect(row?.template_name).toBe('Roupa completa');
  });
  it('run TODO privado não gera linha nenhuma (nem o template_name vaza)', () => {
    expect(buildChoreRunRow(run({ steps: [step({ isPrivate: true })] }), HH)).toBeNull();
  });
  it('run misto sobe — a etapa privada é que não vira linha', () => {
    const r = run({ steps: [step(), step({ id: '123e4567-e89b-42d3-a456-426614174002', isPrivate: true, title: 'Segredo' })] });
    expect(buildChoreRunRow(r, HH)).not.toBeNull();
    expect(buildChoreStepRow(r.steps[0], RUN_ID, 0)).not.toBeNull();
    expect(buildChoreStepRow(r.steps[1], RUN_ID, 1)).toBeNull();
  });
  it('run com id legado (não-UUID) não sobe — o Postgres rejeitaria', () => {
    expect(buildChoreRunRow(run({ id: 'mks9abc-xyz123' }), HH)).toBeNull();
  });
  it('etapa compartilhada vira linha com is_private false e posição', () => {
    const row = buildChoreStepRow(step(), RUN_ID, 2);
    expect(row).not.toBeNull();
    expect(row?.run_id).toBe(RUN_ID);
    expect(row?.template_step_id).toBeNull();
    expect(row?.is_private).toBe(false);
    expect(row?.position).toBe(2);
    expect(row?.status).toBe('running');
  });
  it('etapa com responsável ou status inválido não vira linha', () => {
    expect(buildChoreStepRow(step({ holder: 'outro' as never }), RUN_ID, 0)).toBeNull();
    expect(buildChoreStepRow(step({ status: 'voando' as never }), RUN_ID, 0)).toBeNull();
  });
  it('isRunSyncable resume a regra', () => {
    expect(isRunSyncable(run())).toBe(true);
    expect(isRunSyncable(run({ steps: [step({ isPrivate: true })] }))).toBe(false);
    expect(isRunSyncable(run({ id: 'legado' }))).toBe(false);
  });
});

describe('runFromRows — leitura do run do outro celular', () => {
  it('reconstrói o run (ida e volta)', () => {
    const r = run();
    const rebuilt = runFromRows(
      buildChoreRunRow(r, HH)!,
      [buildChoreStepRow(r.steps[0], RUN_ID, 0)!],
    );
    expect(rebuilt).not.toBeNull();
    expect(rebuilt?.id).toBe(RUN_ID);
    expect(rebuilt?.templateName).toBe('Roupa completa');
    expect(rebuilt?.steps).toHaveLength(1);
    expect(rebuilt?.steps[0].title).toBe('Lavar a louça');
    expect(rebuilt?.steps[0].status).toBe('running');
    expect(hasActiveStep(rebuilt!)).toBe(true);
  });
  it('linha do run inválida vira null', () => {
    expect(runFromRows({ id: 'legado', template_name: 'X', started_at: '2026-12-08T10:00:00Z' }, [])).toBeNull();
    expect(runFromRows({ id: RUN_ID, template_name: '', started_at: '2026-12-08T10:00:00Z' }, [])).toBeNull();
  });
  it('etapa inválida é descartada; sem etapa válida, null', () => {
    const row = buildChoreRunRow(run(), HH)!;
    const bad = { id: STEP_ID, title: 'Ok', status: 'voando', holder: 'marcos' };
    expect(runFromRows(row, [bad])).toBeNull();
    const good = buildChoreStepRow(step(), RUN_ID, 0)!;
    expect(runFromRows(row, [bad, good])?.steps).toHaveLength(1);
  });
  it('run com todas as etapas feitas não tem etapa ativa', () => {
    const done = run({ steps: [step({ status: 'done' })] });
    expect(hasActiveStep(done)).toBe(false);
  });
  it('newUuid gera id que o builder aceita', () => {
    expect(isRunSyncable(run({ id: newUuid(), steps: [step({ id: newUuid() })] }))).toBe(true);
  });
});

describe('normalizeChoreStepStatus / normalizeHolder — dado do servidor', () => {
  it('aceita os valores válidos', () => {
    expect(normalizeChoreStepStatus('ringing')).toBe('ringing');
    expect(normalizeHolder('rhayanne')).toBe('rhayanne');
  });
  it('valor inválido vira null', () => {
    expect(normalizeChoreStepStatus('voando')).toBeNull();
    expect(normalizeChoreStepStatus(undefined)).toBeNull();
    expect(normalizeHolder('outro')).toBeNull();
    expect(normalizeHolder(undefined)).toBeNull();
  });
});
