/**
 * Privacidade e visibilidade — Planner do Casal.
 *
 * Modelo único ("Para quem é?"):
 * - `owner` (assignee) é o ÚNICO campo de destinação: 'ambos' | 'marcos' | 'rhayanne'.
 *   Tarefa/evento/meta sem `owner` (dado antigo) vale como 'ambos' — nunca vira
 *   "Só meu" por acidente. Hábito não tem 'ambos': `owner` é sempre uma pessoa.
 * - `isPrivate` ("Só meu") é ortogonal: quando true, o item pertence a UM perfil
 *   (`privateOwner`) e NUNCA aparece para o outro — nem na tela, nem no servidor.
 *
 * Regra de visibilidade (aplicada em 3 camadas: dado, filtro do cliente e RLS):
 * - privado → só o `privateOwner` vê; sem dono conhecido, NINGUÉM vê (fail closed).
 * - não privado → vê quem é o `owner` ou quando é 'ambos'.
 *
 * Este módulo é puro (sem React Native) para ser testável com vitest.
 */
import type { AppState, Assignee, CalendarEvent, Goal, Habit, PersonId, Task } from './types';
import { todayISO } from './seed';
import { hasUserData } from './first-run-guide';
import { migrateBills } from './bills';
import { migrateGoalStepDates } from './dates';
import { migratePantry } from './pantry';

/** Item que carrega destinação e/ou privacidade. Contas (`payer`) e desejos
 *  (sem `owner`) entram aqui também: sem `owner`, valem como 'ambos'. */
export interface OwnableItem {
  owner?: PersonId | 'ambos';
  isPrivate?: boolean;
  privateOwner?: PersonId;
}

/** Normaliza qualquer valor vindo de fora (AsyncStorage, JSON, Supabase)
 *  para um assignee válido. Desconhecido/ausente → 'ambos' (compartilhado,
 *  nunca privado por acidente). Case-sensitive de propósito: 'Marcos' não
 *  é um assignee válido e cai para o compartilhado, nunca some. */
export function normalizeAssignee(value: unknown): Assignee {
  if (value === 'marcos' || value === 'rhayanne' || value === 'ambos') return value;
  return 'ambos';
}

/** Normaliza o dono de um hábito. Hábito não tem 'ambos': valor inválido ou
 *  ausente cai para o perfil que estava ativo quando o dado foi salvo
 *  (hábitos sempre nascem do perfil ativo — ver habitos.tsx). */
export function normalizeHabitOwner(value: unknown, fallback: PersonId): PersonId {
  if (value === 'marcos' || value === 'rhayanne') return value;
  return fallback;
}

/** Valida o dono de um item privado. Fora de ('marcos','rhayanne') → undefined
 *  (e, com isso, o item fica invisível para todos — fail closed). */
export function normalizePrivateOwner(value: unknown): PersonId | undefined {
  if (value === 'marcos' || value === 'rhayanne') return value;
  return undefined;
}

/**
 * O item é visível para `person`?
 * Privado vence sobre `owner`: um item "Só meu" do Marcos não aparece para
 * a Rhayanne mesmo que o `owner` diga 'ambos' (dado inconsistente antigo).
 */
export function isVisibleTo<T extends OwnableItem>(item: T, person: PersonId): boolean {
  if (item.isPrivate) {
    return normalizePrivateOwner(item.privateOwner) === person;
  }
  return normalizeAssignee(item.owner) === 'ambos' || item.owner === person;
}

/** Filtra uma lista para o que `person` pode ver. Mesma regra da tela. */
export function filterVisible<T extends OwnableItem>(items: readonly T[], person: PersonId): T[] {
  return items.filter((item) => isVisibleTo(item, person));
}

/**
 * "Só meu" força o assignee para quem está criando: um item privado de
 * quem cria nunca pode ficar com `owner` do outro parceiro. Sem privacidade,
 * só normaliza o assignee escolhido nos chips.
 */
export function effectiveOwner(owner: unknown, isPrivate: boolean, me: PersonId): Assignee {
  if (isPrivate) return me;
  return normalizeAssignee(owner);
}

/** Dono privado efetivo: só existe quando o item é privado; nesse caso é
 *  quem cria (ou o `owner`, quando já é uma pessoa — dados antigos). */
export function effectivePrivateOwner(owner: unknown, isPrivate: boolean, me: PersonId): PersonId | undefined {
  if (!isPrivate) return undefined;
  const normalized = normalizeAssignee(owner);
  return normalized === 'ambos' ? me : normalized;
}

/** Migra uma tarefa/evento/meta antiga: normaliza `owner`, valida o dono
 *  privado e nunca inventa privacidade. Privado sem dono conhecido herda o
 *  `owner` quando ele é uma pessoa; se nem isso existe, continua privado
 *  sem dono — e, por fail closed, invisível até ser corrigido. */
export function migrateOwnedItem<T extends OwnableItem>(item: T): T & { owner: Assignee; isPrivate: boolean; privateOwner: PersonId | undefined } {
  const owner = normalizeAssignee(item.owner);
  const isPrivate = Boolean(item.isPrivate);
  const privateOwner = isPrivate
    ? (normalizePrivateOwner(item.privateOwner) ?? (owner === 'ambos' ? undefined : owner))
    : undefined;
  return { ...item, owner, isPrivate, privateOwner };
}

export function migrateTask(task: Task): Task {
  return migrateOwnedItem(task);
}

export function migrateEvent(event: CalendarEvent): CalendarEvent {
  return migrateOwnedItem(event);
}

export function migrateGoal(goal: Goal): Goal {
  return migrateOwnedItem(goal);
}

/** Migra um hábito antigo: dono inválido cai para o perfil salvo no aparelho. */
export function migrateHabit(habit: Habit, fallbackOwner: PersonId): Habit {
  const owner = normalizeHabitOwner(habit.owner, fallbackOwner);
  const isPrivate = Boolean(habit.isPrivate);
  const privateOwner = isPrivate
    ? (normalizePrivateOwner(habit.privateOwner) ?? owner)
    : undefined;
  return { ...habit, owner, isPrivate, privateOwner };
}

/** Normaliza um título para comparar hábito ↔ tarefa: minúsculas, sem
 *  acento, espaços colapsados. "Beber 2L de Água" e "beber 2l de agua"
 *  são o mesmo hábito. Mesmo algoritmo de normalizeProductName
 *  (shopping.ts), mantido aqui para privacy.ts não depender de compras. */
export function normalizeTitle(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');
}

/**
 * Migração P1-7 (b): tarefas que são hábitos disfarçados.
 *
 * Causa: o seed antigo criava "Beber 2L de água", "Meditar 5 min" e
 * "Ler 10 páginas" como tarefas E como hábitos — o mesmo item aparecia
 * em Hábitos, em Tarefas e em Hoje ("Tarefas em aberto").
 *
 * Regra — só remove quando existe o hábito correspondente, pelo nome
 * normalizado e pelo dono (tarefa 'ambos' só casa com hábito não
 * privado, para nunca tocar num hábito "Só meu" do outro perfil):
 * - tarefa-hábito NÃO concluída → some (nunca foi uma tarefa de verdade;
 *   o hábito continua em Hábitos, com seus registros intactos);
 * - tarefa-hábito CONCLUÍDA → vira uma marcação do hábito no dia de hoje
 *   (se ainda não houver) e some — a ação do usuário ("fiz hoje") é
 *   preservada, só muda de lugar;
 * - tarefa sem hábito correspondente (ex.: "Meditar 5 min", que nunca
 *   foi hábito) → fica como está: apagar uma tarefa real seria perda
 *   de dado.
 */
export function migrateHabitTasks(state: AppState, today: string): AppState {
  const habitByName = new Map<string, Habit>();
  for (const h of state.habits) {
    const key = normalizeTitle(h.name);
    if (!habitByName.has(key)) habitByName.set(key, h);
  }
  if (habitByName.size === 0) return state;
  const habitLogs = [...state.habitLogs];
  const tasks: Task[] = [];
  for (const task of state.tasks) {
    const habit = habitByName.get(normalizeTitle(task.title));
    const sameOwner = habit !== undefined
      && (task.owner === habit.owner || (task.owner === 'ambos' && !habit.isPrivate));
    if (!habit || !sameOwner) {
      tasks.push(task);
      continue;
    }
    // Tarefa-hábito: sai de Tarefas/Hoje. Se estava concluída, a
    // conclusão vira marcação do hábito hoje (sem duplicar o dia).
    if (task.done && !habitLogs.some((l) => l.habitId === habit.id && l.date === today)) {
      habitLogs.push({ habitId: habit.id, date: today });
    }
  }
  return { ...state, tasks, habitLogs };
}

/**
 * Migra um estado salvo (AsyncStorage / importação JSON) para o modelo
 * atual. Nunca apaga nada: só normaliza `owner` e conserta `privateOwner`.
 * Listas ausentes viram listas vazias em vez de quebrar a tela.
 * Duas exceções honestas (P1-8): contas com valor zerado saem (R$ 0 não
 * é conta) e o ciclo da despensa é recalculado do histórico real — o
 * "30 dias" inventado da versão antiga não sobrevive ao carregamento.
 */

/**
 * Remove os exemplos que o seed antigo semeava como se fossem dados do
 * casal (refino 22/12). Só cai o que é reconhecível como exemplo
 * intocado: tarefa com isSeed, evento/meta/conta/hábitos com os valores
 * exatos do seed. Dado criado ou editado pelo casal não casa e fica.
 */
export function purgeSeedExamples(state: AppState): AppState {
  const seedHabitKeys = new Set(['Treino|marcos|3', 'Beber 2L de água|marcos|7', 'Ler 10 páginas|rhayanne|5']);
  const loggedHabitIds = new Set((state.habitLogs ?? []).map((l) => l.habitId));
  return {
    ...state,
    tasks: (state.tasks ?? []).filter((t) => !t.isSeed),
    events: (state.events ?? []).filter(
      (e) => !(e.title === 'Consulta com a ginecologista' && e.time === '15:00' && e.owner === 'rhayanne'),
    ),
    goals: (state.goals ?? []).filter(
      (g) => !(g.title === 'Guardar para o Réveillon' && g.steps?.length === 3 && g.steps[0]?.title === 'Definir o valor total do casal'),
    ),
    bills: (state.bills ?? []).filter(
      (b) => !(b.name === 'Internet' && b.amount === 129.9 && b.dueDay === 15 && b.payer === 'rhayanne' && (b.paidMonths?.length ?? 0) === 0),
    ),
    habits: (state.habits ?? []).filter(
      (h) => !(seedHabitKeys.has(`${h.name}|${h.owner}|${h.targetPerWeek}`) && !loggedHabitIds.has(h.id)),
    ),
  };
}

export function migrateStoredState(state: AppState): AppState {
  const fallbackPerson: PersonId = state.currentPerson === 'rhayanne' ? 'rhayanne' : 'marcos';
  const tasks = Array.isArray(state.tasks) ? state.tasks.map(migrateTask) : [];
  const events = Array.isArray(state.events) ? state.events.map(migrateEvent) : [];
  const habits = Array.isArray(state.habits) ? state.habits.map((h) => migrateHabit(h, fallbackPerson)) : [];
  const goals = Array.isArray(state.goals) ? migrateGoalStepDates(state.goals.map(migrateGoal)) : [];
  const purchases = Array.isArray(state.purchases) ? state.purchases : [];
  const bills = Array.isArray(state.bills) ? migrateBills(state.bills) : [];
  const pantry = Array.isArray(state.pantry) ? migratePantry(state.pantry, purchases) : [];
  // P2-11: estado salvo antes do guia não tem o campo `guide`. Quem já
  // tem dados de verdade não precisa do guia (marca como concluído em
  // silêncio); quem só tem o exemplo do seed continua com ele pendente.
  // Estado com o campo já preenchido (concluído/pulado) nunca é tocado.
  const guide = state.guide ?? (hasUserData(state) ? { status: 'done' as const } : { status: 'pending' as const });
  // P1-7 (b): tira daqui as tarefas que são hábitos (o seed antigo
  // semeava os dois) — a conclusão, quando houver, vira marcação do
  // hábito hoje em vez de sumir; ver migrateHabitTasks.
  // Purge por último: a dedup tarefa-hábito precisa dos hábitos do
  // seed ainda presentes para reconhecer a tarefa duplicada.
  return purgeSeedExamples(migrateHabitTasks({
    ...state,
    currentPerson: fallbackPerson,
    guide,
    tasks,
    events,
    habits,
    goals,
    purchases,
    bills,
    pantry,
  }, todayISO()));
}
