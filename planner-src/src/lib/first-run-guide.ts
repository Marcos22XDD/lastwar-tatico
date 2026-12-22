/**
 * Guia de primeira vez (P2-11) — primeira vitória em 2 minutos.
 *
 * Problema do teste real: na primeira abertura, Hoje, Bastão, Compras,
 * Vitórias e Hábitos só mostravam zeros ("R$ 0,00", "0 tarefas",
 * "Nenhum registro ainda") — o app parecia vazio e sem prova de valor.
 *
 * O guia tem 3 passos e só marca um passo quando o casal REALMENTE faz
 * a ação (nada de dado falso ou progresso inventado):
 *  1. Bastão — iniciar um Bastão (ou adicionar uma tarefa de verdade);
 *  2. Compras — adicionar um item à lista;
 *  3. Desejo — adicionar um Desejo para monitorar.
 *
 * Visibilidade: só aparece quando `guide.status` é 'pending'. Quem já
 * usava o app antes do guia (estado salvo sem o campo `guide`) e já tem
 * dados de verdade é marcado como concluído em silêncio no carregamento
 * (ver `migrateStoredState` e o efeito de carga em store.tsx) — nunca vê
 * o guia. Concluído ou pulado, nunca mais aparece.
 *
 * Módulo puro (sem React Native) para ser testável com vitest.
 */
import type { AppState } from './types';
import { DEFAULT_TEMPLATES } from './choreTemplates';

export type GuideStepId = 'bastao' | 'compras' | 'desejo';

export interface GuideStepDef {
  id: GuideStepId;
  /** Título curto do passo. */
  title: string;
  /** O que fazer, numa frase. */
  subtitle: string;
  /** Texto do próximo passo, usado nas dicas dos estados vazios. */
  hint: string;
  /** Deep link para a tela onde o passo acontece. */
  href: string;
}

export const GUIDE_STEPS: GuideStepDef[] = [
  {
    id: 'bastao',
    title: 'Comece um Bastão',
    subtitle: 'Inicie uma tarefa com timer — ou adicione uma tarefa em Tarefas.',
    hint: 'comece um Bastão (ou adicione uma tarefa)',
    href: '/(tabs)/bastao',
  },
  {
    id: 'compras',
    title: 'Adicione um item à lista',
    subtitle: 'O primeiro produto da lista de compras do mês.',
    hint: 'adicione o primeiro item à lista',
    href: '/(tabs)/compras?tab=compras',
  },
  {
    id: 'desejo',
    title: 'Adicione um Desejo',
    subtitle: 'Um produto que vocês querem — ele entra em resfriamento.',
    hint: 'adicione o primeiro Desejo',
    href: '/(tabs)/compras?tab=desejos',
  },
];

export interface GuideStepState {
  id: GuideStepId;
  done: boolean;
}

export interface GuideProgress {
  steps: GuideStepState[];
  doneCount: number;
  total: number;
}

/** Progresso honesto, lido do estado real — nada aqui é inventado. */
export function guideProgress(state: AppState): GuideProgress {
  const steps: GuideStepState[] = [
    {
      id: 'bastao',
      // Bastão em andamento ou já concluído, OU uma tarefa que não é
      // do exemplo do seed (as 2 tarefas de exemplo não contam).
      done:
        state.history.length > 0 ||
        state.activeRun !== null ||
        state.tasks.some((t) => !t.isSeed),
    },
    { id: 'compras', done: state.shoppingItems.length > 0 },
    { id: 'desejo', done: state.wishlist.length > 0 },
  ];
  return { steps, doneCount: steps.filter((s) => s.done).length, total: steps.length };
}

export function isGuideComplete(state: AppState): boolean {
  const p = guideProgress(state);
  return p.doneCount === p.total;
}

/** Primeiro passo ainda não feito, na ordem do guia; null quando completo. */
export function nextGuideStep(state: AppState): GuideStepId | null {
  return guideProgress(state).steps.find((s) => !s.done)?.id ?? null;
}

function len(list: readonly unknown[] | undefined): number {
  return Array.isArray(list) ? list.length : 0;
}

function some<T>(list: readonly T[] | undefined, fn: (item: T) => boolean): boolean {
  return Array.isArray(list) ? list.some(fn) : false;
}

const DEFAULT_TEMPLATE_IDS = new Set(DEFAULT_TEMPLATES.map((t) => t.id));

/**
 * O casal já usa o app de verdade? Só sinais que NÃO existem no seed
 * (o seed tem 2 tarefas, 1 evento, 3 hábitos, 1 meta e 1 conta — nada
 * disso conta aqui). Usado só na migração de estados salvos antes do
 * guia: quem já tem dado real não precisa ser apresentado ao app.
 *
 * De propósito NÃO inclui "adicionou uma tarefa": estados salvos pela
 * versão antiga não marcam as tarefas de exemplo com `isSeed`, então
 * não dá para distinguir tarefa de exemplo de tarefa do casal ali — e
 * um aparelho só com o exemplo do seed ainda é, na prática, primeira
 * vez. Nesse caso o guia aparece com o passo 1 já marcado (honesto:
 * a tarefa existe), e basta um toque em "Pular".
 *
 * Defensivo contra JSON antigo/incompleto: listas ausentes valem como
 * vazias em vez de quebrar o carregamento.
 */
export function hasUserData(state: AppState): boolean {
  return (
    len(state.shoppingItems) > 0 ||
    len(state.wishlist) > 0 ||
    len(state.purchases) > 0 ||
    len(state.history) > 0 ||
    len(state.habitLogs) > 0 ||
    len(state.healthLogs) > 0 ||
    len(state.notes) > 0 ||
    len(state.priceHistory) > 0 ||
    len(state.pantry) > 0 ||
    state.activeRun !== null ||
    some(state.tasks, (t) => t.done) ||
    some(state.bills, (b) => len(b.paidMonths) > 0) ||
    some(state.shoppingLists, (l) => l.isCustom) ||
    some(state.templates, (t) => !DEFAULT_TEMPLATE_IDS.has(t.id)) ||
    len(state.conscious?.cofrinho?.contributions) > 0 ||
    len(state.conscious?.savingGoal?.paidMonths) > 0
  );
}
