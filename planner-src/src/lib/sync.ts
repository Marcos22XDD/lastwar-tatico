/**
 * Sincronização com o Supabase — funções puras (testáveis com vitest).
 *
 * Regras (P2-12 — ver docs/SETUP.md para o que ainda falta):
 * - "Só meu" NUNCA sai do aparelho: buildTaskRow/buildWishlistRow
 *   devolvem null para item privado, e o store nem chama o push.
 *   (privacy.ts: privado "nem na tela, nem no servidor".)
 * - O servidor nunca apaga o dado local: mergeTasks faz UNIÃO por id
 *   (o servidor vence no conflito do mesmo id; o que só existe no
 *   aparelho continua). Antes, o load substituía as tarefas locais
 *   pelas do servidor — tarefa criada offline sumia ao abrir o app.
 * - Sem updated_at confiável (o upsert não o atualiza), o conflito do
 *   mesmo id é resolvido a favor do servidor, de forma determinística.
 *   Sem tombstones: apagar offline não apaga no servidor, e o item
 *   volta no próximo load — limitação honesta da v1.
 * - Bastão (fix-up P2-12): o run ativo espelha em `chore_runs` /
 *   `chore_step_runs` (só etapas não privadas; run todo privado não
 *   sobe; id fora do formato UUID não sobe) e o outro celular adota o
 *   run — ver bastao-sync.ts e o efeito do run ativo no store. Sem
 *   login/domicílio, nada sobe e o app segue local.
 * - Sem Supabase configurado, nada disto é chamado (supabase é null
 *   e pushRow/deleteRow são no-op): modo local intacto.
 */
import type { ChoreRun, ChoreStepRun, ChoreStepStatus, PersonId, Priority, Task, WishlistItem } from './types';
import { normalizeAssignee } from './privacy';
import { isUuid } from './uuid';

/** Prioridade vinda do servidor: inválida/ausente vira 'media'. */
export function normalizePriority(value: unknown): Priority {
  if (value === 'baixa' || value === 'media' || value === 'alta') return value;
  return 'media';
}

/** Status de etapa do Bastão vindo do servidor: inválido vira null (a
 *  etapa é descartada na leitura — nunca inventa um estado). */
export function normalizeChoreStepStatus(value: unknown): ChoreStepStatus | null {
  if (
    value === 'waiting' || value === 'running' || value === 'paused' ||
    value === 'ringing' || value === 'done' || value === 'cancelled'
  ) return value;
  return null;
}

/** Responsável vindo do servidor: inválido vira null (etapa descartada). */
export function normalizeHolder(value: unknown): PersonId | null {
  if (value === 'marcos' || value === 'rhayanne') return value;
  return null;
}

/**
 * Une tarefas locais + do servidor por id. O servidor vence quando o
 * mesmo id existe nos dois; o que só existe de um lado é preservado.
 * Duplicata no servidor (não deveria haver) resolve para a última.
 */
export function mergeTasks(local: Task[], server: Task[]): Task[] {
  const byId = new Map<string, Task>();
  for (const t of local) byId.set(t.id, t);
  for (const t of server) byId.set(t.id, t);
  return [...byId.values()];
}

/**
 * Linha de tarefa para o upsert — ou null quando "Só meu" (nunca sai
 * do aparelho). Não inclui `updated_at`: o banco não o atualiza no
 * upsert, então ele não serve para resolver conflito (ver acima).
 */
export function buildTaskRow(task: Task, householdId: string): Record<string, unknown> | null {
  if (task.isPrivate) return null;
  return {
    id: task.id,
    household_id: householdId,
    title: task.title,
    owner: normalizeAssignee(task.owner),
    done: task.done,
    due_date: task.dueDate ?? null,
    priority: normalizePriority(task.priority),
    is_private: false,
    private_owner: null,
    created_at: task.createdAt,
  };
}

/** Linha de desejo para o upsert — ou null quando "Só meu". */
export function buildWishlistRow(item: WishlistItem, householdId: string): Record<string, unknown> | null {
  if (item.isPrivate) return null;
  // `pipa` é jsonb NOT NULL no banco: sem respostas, omite a chave e
  // o default do banco vale (nunca envia null, que quebraria o upsert).
  const row: Record<string, unknown> = {
    id: item.id,
    household_id: householdId,
    name: item.name,
    target_price: item.targetPrice ?? null,
    source: item.source ?? null,
    offer_url: item.offerUrl ?? null,
    status: item.status,
    reason: item.reason ?? null,
    trigger: item.trigger ?? null,
    cooling_ends_at: item.coolingEndsAt ?? null,
    approvals: item.approvals ?? [],
    decided_at: item.decidedAt ?? null,
    is_private: false,
    private_owner: null,
  };
  if (item.pipa) row.pipa = item.pipa;
  return row;
}

/**
 * O push do Bastão pode avisar o outro parceiro sobre esta etapa?
 * Etapa "Só meu": NUNCA — nem o título, nem a existência da tarefa
 * podem chegar ao outro celular. O push-handoff (Edge Function) aplica
 * a mesma regra no servidor; aqui fica a guarda do lado do cliente.
 */
export function shouldPushHandoffStep(step: { isPrivate?: boolean }): boolean {
  return !step.isPrivate;
}

// ——— Passa o Bastão: run ativo no servidor (P2-12, fix-up) ———
//
// O run vive no AsyncStorage; o espelho no servidor (`chore_runs` /
// `chore_step_runs`, migration 0001, privacidade 0006) é o que o outro
// celular lê e o que a `push-handoff` consulta. Regras:
// - Run TODO privado (todas as etapas "Só meu") NUNCA sobe — nem a
//   linha do run (o `template_name` já revelaria a tarefa).
// - Etapa privada nunca vira linha: o run sobe sem ela. Se o run ficar
//   sem nenhuma etapa visível, não sobe nada (`isRunSyncable`).
// - Run/etapa com id fora do formato UUID (criado antes desta versão)
//   não sobe: o Postgres rejeitaria o upsert. Fica só local.
// - `template_id` vai null: os templates não sincronizam (ainda) e a
//   coluna é FK para `chore_templates` — o nome vai em `template_name`.
// - `template_step_id` vai null pelo mesmo motivo (a coluna aceita
//   null e não tem FK; o id local não é UUID de template do servidor).
// - Ao terminar (todas feitas) ou cancelar, o cliente APAGA a linha do
//   run (cascade apaga as etapas): sem linha, a `push-handoff` não tem
//   o que avisar e o outro celular não adota um run morto.

/** O run pode subir? Precisa de id UUID + ao menos 1 etapa visível. */
export function isRunSyncable(run: ChoreRun): boolean {
  return isUuid(run.id) && run.steps.some((s) => !s.isPrivate);
}

/** Linha do run para o upsert — ou null quando não pode subir. */
export function buildChoreRunRow(run: ChoreRun, householdId: string): Record<string, unknown> | null {
  if (!isRunSyncable(run)) return null;
  return {
    id: run.id,
    household_id: householdId,
    template_id: null,
    template_name: run.templateName,
    started_at: run.startedAt,
    urgent: run.urgent,
    cancelled: run.cancelled,
  };
}

/** Linha da etapa para o upsert — ou null quando "Só meu" / inválida. */
export function buildChoreStepRow(step: ChoreStepRun, runId: string, position: number): Record<string, unknown> | null {
  if (step.isPrivate) return null;
  if (!isUuid(step.id) || !isUuid(runId)) return null;
  const holder = normalizeHolder(step.holder);
  const status = normalizeChoreStepStatus(step.status);
  if (!holder || !status) return null;
  return {
    id: step.id,
    run_id: runId,
    template_step_id: null,
    title: step.title,
    status,
    holder,
    ends_at: step.endsAt ?? null,
    remaining_ms: step.remainingMs ?? null,
    handoffs: step.handoffs,
    done_by: step.doneBy ?? null,
    done_at: step.doneAt ?? null,
    is_private: false,
    position,
  };
}

/** O run tem alguma etapa ainda em andamento? Run sem etapa ativa é
 *  run morto (terminado/cancelado) — o outro celular não o adota. */
export function hasActiveStep(run: ChoreRun): boolean {
  return run.steps.some(
    (s) => s.status === 'waiting' || s.status === 'running' || s.status === 'paused' || s.status === 'ringing',
  );
}

/**
 * Reconstrói o run a partir das linhas do servidor (leitura do outro
 * celular). Fail closed: linha do run inválida → null; etapa inválida
 * (status/responsável fora do esperado, título vazio) é descartada;
 * sem nenhuma etapa válida → null. `handoff_notified_at` não volta
 * para o estado local (é controle da Edge Function).
 */
export function runFromRows(
  runRow: Record<string, unknown>,
  stepRows: Array<Record<string, unknown>>,
): ChoreRun | null {
  if (!isUuid(runRow.id) || typeof runRow.template_name !== 'string' || runRow.template_name.trim() === '') return null;
  if (typeof runRow.started_at !== 'string') return null;
  const steps: ChoreStepRun[] = [];
  for (const r of stepRows) {
    if (!isUuid(r.id)) continue;
    const status = normalizeChoreStepStatus(r.status);
    const holder = normalizeHolder(r.holder);
    if (!status || !holder) continue;
    if (typeof r.title !== 'string' || r.title.trim() === '') continue;
    steps.push({
      id: String(r.id),
      templateStepId: typeof r.template_step_id === 'string' ? r.template_step_id : '',
      title: r.title,
      status,
      holder,
      endsAt: typeof r.ends_at === 'string' ? r.ends_at : undefined,
      remainingMs: typeof r.remaining_ms === 'number' ? r.remaining_ms : undefined,
      handoffs: typeof r.handoffs === 'number' ? r.handoffs : 0,
      doneBy: normalizeHolder(r.done_by) ?? undefined,
      doneAt: typeof r.done_at === 'string' ? r.done_at : undefined,
      isPrivate: Boolean(r.is_private),
    });
  }
  if (steps.length === 0) return null;
  return {
    id: String(runRow.id),
    templateId: typeof runRow.template_id === 'string' ? runRow.template_id : '',
    templateName: runRow.template_name,
    startedAt: runRow.started_at,
    steps,
    urgent: Boolean(runRow.urgent),
    cancelled: Boolean(runRow.cancelled),
  };
}
