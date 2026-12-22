/**
 * Reforço positivo — "Vitórias", "O que te fisgou?" / "Radar do desejo"
 * e "Já se pagou?" (pague-se primeiro).
 *
 * Ideia (do Marcos): freio sozinho cansa — recompensa faz continuar.
 * Esta camada só REAPROVEITA dados que já existem (desejos desistidos,
 * compras, cofrinho) e soma um campo opcional por desejo (o gatilho).
 * Nada aqui bloqueia, cobra ou envergonha ninguém.
 *
 * Regras de tom (valem para o código e para a UI):
 * - "Desistir" é uma VITÓRIA, não uma derrota: o valor vai para o
 *   total economizado e pode ir para o cofrinho com um toque.
 * - Sequência é GENTIL: se um dia quebra, nada zera com vergonha.
 *   Mostramos "sequência atual" e "melhor sequência", com a cópia
 *   "tudo bem, recomeçar faz parte".
 * - "Pague-se primeiro": guardar pouco todo mês (padrão R$ 20) no dia
 *   do pagamento, antes de gastar. O app registra a INTENÇÃO no
 *   cofrinho; a transferência de verdade acontece no banco do casal.
 *   O app nunca movimenta dinheiro de verdade.
 */
import {
  DEFAULT_CONSCIOUS_SETTINGS, cofrinhoProgress, referencePrice,
  savedByGivingUp, type ConsciousSettings, type SavingGoalSettings,
} from './conscious-buying';
import type { HabitLog, PurchaseRecord, WishlistItem } from './types';

/** Gatilho que despertou a vontade — pergunta opcional, um toque. */
export type TriggerId =
  | 'tedio'
  | 'estresse'
  | 'promocao'
  | 'rede-social'
  | 'viu-alguem'
  | 'passando-loja'
  | 'outro';

export interface TriggerOption {
  id: TriggerId;
  label: string;
  /** Dica gentil, sem julgamento, mostrada no padrão da semana. */
  tip: string;
}

export const TRIGGER_OPTIONS: TriggerOption[] = [
  { id: 'tedio', label: 'Tédio', tip: 'Quando bate o tédio, a vontade passa se a gente espera um pouco — o resfriamento já faz isso por vocês.' },
  { id: 'estresse', label: 'Estresse / ansiedade', tip: 'Comprar alivia na hora, mas o alívio passa rápido. Que tal um respiro primeiro e decidir depois, com calma?' },
  { id: 'promocao', label: 'Promoção', tip: 'A promoção volta — quase sempre volta. O dinheiro guardado fica, e pode virar outra coisa boa.' },
  { id: 'rede-social', label: 'Instagram / rede social', tip: 'A rede mostra o melhor ângulo de tudo. Vale silenciar um pouco as lojas e voltar à lista depois.' },
  { id: 'viu-alguem', label: 'Vi alguém usando', tip: 'O que funciona para outra pessoa nem sempre cabe na nossa casa — e tudo bem.' },
  { id: 'passando-loja', label: 'Tava passando na loja / site', tip: 'Passar na frente não é precisar. Anotar e esperar já é uma vitória.' },
  { id: 'outro', label: 'Outro', tip: 'Todo desejo tem uma história. Anotar ajuda a entender o padrão — sem pressa.' },
];

export function triggerLabel(id?: TriggerId): string {
  return TRIGGER_OPTIONS.find((t) => t.id === id)?.label ?? 'Não informado';
}

export function triggerTip(id: TriggerId): string {
  return TRIGGER_OPTIONS.find((t) => t.id === id)?.tip ?? '';
}

/** Meta de guardar com fallback seguro (estados antigos não têm savingGoal). */
export function savingGoalOf(settings: ConsciousSettings): SavingGoalSettings {
  return settings.savingGoal ?? DEFAULT_CONSCIOUS_SETTINGS.savingGoal;
}

export interface TriggerCount {
  trigger: TriggerId;
  label: string;
  count: number;
  tip: string;
}

/** Contagem de gatilhos num período (desejos criados nos últimos `windowDays`). */
export function countTriggers(
  wishlist: WishlistItem[],
  windowDays = 7,
  now = new Date(),
): { total: number; counts: TriggerCount[]; top?: TriggerCount } {
  const since = now.getTime() - windowDays * 24 * 3_600_000;
  const counts = new Map<TriggerId, number>();
  for (const w of wishlist) {
    if (!w.trigger) continue;
    if (new Date(w.createdAt).getTime() < since) continue;
    counts.set(w.trigger, (counts.get(w.trigger) ?? 0) + 1);
  }
  const list: TriggerCount[] = TRIGGER_OPTIONS.map((o) => ({
    trigger: o.id,
    label: o.label,
    count: counts.get(o.id) ?? 0,
    tip: o.tip,
  }))
    .filter((c) => c.count > 0)
    .sort((a, b) => b.count - a.count || TRIGGER_OPTIONS.findIndex((t) => t.id === a.trigger) - TRIGGER_OPTIONS.findIndex((t) => t.id === b.trigger));
  const total = list.reduce((s, c) => s + c.count, 0);
  return { total, counts: list, top: list[0] };
}

/** Decisões conscientes no mês: desistiu ou liberou depois de cumprir o resfriamento. */
export function consciousDecisionsThisMonth(wishlist: WishlistItem[], month: string): number {
  return wishlist.filter(
    (w) =>
      (w.status === 'desistiu' || w.status === 'liberado') &&
      w.decidedAt?.startsWith(month),
  ).length;
}

/** Datas (YYYY-MM-DD) com compra por impulso: não essencial, com preço. */
export function impulseDates(purchases: PurchaseRecord[]): Set<string> {
  const out = new Set<string>();
  for (const p of purchases) {
    if (p.essential === true) continue;
    if (p.price == null || p.price <= 0) continue;
    out.add(p.date);
  }
  return out;
}

function dayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function addDays(d: Date, n: number): Date {
  const c = new Date(d);
  c.setDate(c.getDate() + n);
  return c;
}

export interface Streak {
  /** Dias seguidos sem compra por impulso até hoje (0 se hoje teve impulso). */
  current: number;
  /** Melhor sequência no período observado. */
  best: number;
  /** false quando ainda não há nenhum registro para contar. */
  started: boolean;
}

/**
 * Sequência GENTIL de dias sem compra por impulso.
 * - Conta para trás a partir de hoje; só conta a partir do primeiro
 *   registro do casal (compra ou desejo), para não inflar a sequência
 *   com dias em que o app nem era usado.
 * - Se hoje teve impulso, a sequência atual é 0 — mas a MELHOR
 *   sequência continua lá, e a cópia da UI diz "tudo bem, recomeçar
 *   faz parte". Nada zera com vergonha.
 */
export function computeStreak(
  purchases: PurchaseRecord[],
  wishlist: WishlistItem[],
  today = new Date(),
): Streak {
  const impulse = impulseDates(purchases);
  const starts: number[] = [];
  for (const p of purchases) starts.push(new Date(`${p.date}T12:00:00`).getTime());
  for (const w of wishlist) starts.push(new Date(w.createdAt).getTime());
  if (starts.length === 0) return { current: 0, best: 0, started: false };
  const start = new Date(Math.min(...starts));
  start.setHours(0, 0, 0, 0);

  // Sequência atual: volta de hoje até o último dia com impulso (ou o início).
  let current = 0;
  let cursor = new Date(today);
  cursor.setHours(0, 0, 0, 0);
  while (cursor.getTime() >= start.getTime()) {
    if (impulse.has(dayKey(cursor))) break;
    current += 1;
    cursor = addDays(cursor, -1);
  }
  // Se hoje teve impulso, current ficou 0 — correto: a sequência recomeça amanhã.

  // Melhor sequência no período [início, hoje].
  let best = 0;
  let run = 0;
  cursor = new Date(start);
  const end = new Date(today);
  end.setHours(0, 0, 0, 0);
  while (cursor.getTime() <= end.getTime()) {
    if (impulse.has(dayKey(cursor))) {
      run = 0;
    } else {
      run += 1;
      best = Math.max(best, run);
    }
    cursor = addDays(cursor, 1);
  }
  return { current, best, started: true };
}

export const MILESTONES = [25, 50, 75, 100] as const;

export function milestonesHit(pct: number): number[] {
  return MILESTONES.filter((m) => pct >= m);
}

export function nextMilestone(pct: number): number | null {
  return MILESTONES.find((m) => pct < m) ?? null;
}

export interface SavingProgress {
  /** Meta mensal (R$). */
  goal: number;
  /** Guardado neste mês (contribuições do cofrinho no mês). */
  savedThisMonth: number;
  /** % da meta mensal (pode passar de 100). */
  pct: number;
  /** Marcos atingidos (25/50/75/100). */
  hit: number[];
  /** Próximo marco, ou null quando chegou em 100%. */
  next: number | null;
  /** Já tocou em "Guardei" neste mês? */
  paidThisMonth: boolean;
  /** Dia do pagamento do mês (1..28). */
  paydayDay: number;
  /** O dia de se pagar já chegou neste mês? */
  paydayReached: boolean;
}

/** Progresso do "pague-se primeiro" no mês.
 * Guardado neste mês = só contribuições com origem "guardado"
 * (o toque em "Guardei"). Contribuições do cofrinho com outra
 * origem não contam aqui — senão a meta se cumpriria sozinha. */
export function savingProgress(settings: ConsciousSettings, month: string, today = new Date()): SavingProgress {
  const goal = savingGoalOf(settings);
  const guardadoThisMonth = Math.round(
    settings.cofrinho.contributions
      .filter((c) => c.month === month && c.source === 'guardado')
      .reduce((s, c) => s + c.amount, 0) * 100,
  ) / 100;
  const pct = goal.monthlyAmount > 0 ? Math.round((guardadoThisMonth / goal.monthlyAmount) * 100) : 0;
  const paydayDay = Math.min(28, Math.max(1, goal.paydayDay || 5));
  return {
    goal: goal.monthlyAmount,
    savedThisMonth: guardadoThisMonth,
    pct,
    hit: milestonesHit(pct),
    next: nextMilestone(pct),
    paidThisMonth: goal.paidMonths.includes(month),
    paydayDay,
    paydayReached: today.getDate() >= paydayDay,
  };
}

/** Valor já "jogado" no cofrinho a partir de desejos desistidos. */
export function movedToCofrinhoTotal(settings: ConsciousSettings): number {
  return Math.round(
    settings.cofrinho.contributions
      .filter((c) => c.source === 'desistiu')
      .reduce((s, c) => s + c.amount, 0) * 100,
  ) / 100;
}

/**
 * Pote real de conquistas: economizado por desistir + guardado no
 * cofrinho — MENOS o que já foi jogado no cofrinho ao desistir, para
 * não contar o mesmo real duas vezes.
 */
export function victoryPot(wishlist: WishlistItem[], settings: ConsciousSettings): number {
  const cof = cofrinhoProgress(settings, '');
  return Math.round((savedByGivingUp(wishlist) + cof.saved - movedToCofrinhoTotal(settings)) * 100) / 100;
}

export interface NextUnlock {
  /** "Já dá para comprar X" — o desejo mais barato que o pote cobre. */
  affordable?: { name: string; price: number };
  /** Senão: o desejo mais barato e quanto o pote já cobre dele (%). */
  nearest?: { name: string; price: number; coveragePct: number };
}

/** "Com o que economizamos + guardamos, já dá para..." */
export function nextUnlock(wishlist: WishlistItem[], settings: ConsciousSettings): NextUnlock {
  const pot = victoryPot(wishlist, settings);
  const open = wishlist
    .filter((w) => w.status !== 'desistiu' && w.status !== 'comprado')
    .map((w) => ({ name: w.name, price: referencePrice(w) ?? 0 }))
    .filter((w) => w.price > 0)
    .sort((a, b) => a.price - b.price);
  if (open.length === 0) return {};
  const affordable = open.find((w) => w.price <= pot);
  if (affordable) return { affordable };
  const nearest = open[0];
  return { nearest: { ...nearest, coveragePct: Math.min(100, Math.round((pot / nearest.price) * 100)) } };
}

export interface Victories {
  savedTotal: number;
  decisionsThisMonth: number;
  streak: Streak;
  pot: number;
  unlock: NextUnlock;
}

/** Tudo que a seção "Vitórias" precisa, num só lugar. */
export function buildVictories(args: {
  wishlist: WishlistItem[];
  purchases: PurchaseRecord[];
  settings: ConsciousSettings;
  month: string;
  today?: Date;
}): Victories {
  const { wishlist, purchases, settings, month, today = new Date() } = args;
  return {
    savedTotal: savedByGivingUp(wishlist),
    decisionsThisMonth: consciousDecisionsThisMonth(wishlist, month),
    streak: computeStreak(purchases, wishlist, today),
    pot: victoryPot(wishlist, settings),
    unlock: nextUnlock(wishlist, settings),
  };
}

// ---------------------------------------------------------------------------
// Resumo semanal (P2-13) — UM resumo curto, em Hoje, só com dados reais.
// Reaproveita o que já existe (countTriggers, savingProgress,
// referencePrice); não cria motor de analytics novo. Regras:
// - A janela é os últimos 7 dias, incluindo hoje.
// - Decisão só entra na semana se tiver `decidedAt` dentro da janela:
//   desejo decidido sem data não vira número da semana — o resumo
//   nunca inventa.
// - Tarefa concluída NÃO entra aqui: Task não tem data de conclusão
//   (toggleTask só vira `done`, sem carimbo) — e carimbar exigiria
//   mudar a linha sincronizada, fora deste item. No lugar dela, o
//   resumo conta hábitos feitos, que têm data exata (HabitLog.date).
// - A tela passa SEMPRE listas já filtradas por privacidade
//   (visible.wishlist / visible.habitLogs): "Só meu" nunca vaza por
//   agregação no resumo do outro perfil.
// ---------------------------------------------------------------------------

/** Janela do resumo: últimos 7 dias, incluindo hoje. */
export const WEEKLY_SUMMARY_DAYS = 7;

function windowStartMs(now: Date, windowDays: number): number {
  return now.getTime() - windowDays * 24 * 3_600_000;
}

/** Economizado desistindo dentro da janela (só decisão com data). */
export function savedByGivingUpInWindow(
  wishlist: WishlistItem[],
  windowDays = WEEKLY_SUMMARY_DAYS,
  now = new Date(),
): number {
  const since = windowStartMs(now, windowDays);
  return Math.round(
    wishlist
      .filter(
        (w) =>
          w.status === 'desistiu' &&
          w.decidedAt != null &&
          new Date(w.decidedAt).getTime() >= since,
      )
      .reduce((s, w) => s + (referencePrice(w) ?? 0), 0) * 100,
  ) / 100;
}

/** Decisões conscientes (desistiu ou liberou) dentro da janela. */
export function consciousDecisionsInWindow(
  wishlist: WishlistItem[],
  windowDays = WEEKLY_SUMMARY_DAYS,
  now = new Date(),
): number {
  const since = windowStartMs(now, windowDays);
  return wishlist.filter(
    (w) =>
      (w.status === 'desistiu' || w.status === 'liberado') &&
      w.decidedAt != null &&
      new Date(w.decidedAt).getTime() >= since,
  ).length;
}

/** Hábitos feitos dentro da janela (registros com data no período). */
export function habitsDoneInWindow(
  habitLogs: HabitLog[],
  windowDays = WEEKLY_SUMMARY_DAYS,
  now = new Date(),
): number {
  const since = windowStartMs(now, windowDays);
  return habitLogs.filter((l) => new Date(`${l.date}T12:00:00`).getTime() >= since).length;
}

export interface WeeklySummary {
  /** Hábitos feitos na semana (registros com data). */
  habitsDone: number;
  /** Decisões conscientes na semana (desistiu/liberou, com data). */
  decisions: number;
  /** Economizado desistindo na semana (R$). */
  savedThisWeek: number;
  /** Progresso do "Já se pagou?" no mês (reaproveitado). */
  saving: SavingProgress;
  /** Gatilho mais comum da semana (reaproveitado do Radar). */
  topTrigger?: TriggerCount;
  /** false quando a semana ainda não tem nada para contar — a UI
   *  mostra "sem dados" em vez de inventar número. */
  hasData: boolean;
}

/** Um resumo curto da semana — no máximo 5 linhas na UI. */
export function buildWeeklySummary(args: {
  wishlist: WishlistItem[];
  habitLogs: HabitLog[];
  settings: ConsciousSettings;
  month: string;
  today?: Date;
  windowDays?: number;
}): WeeklySummary {
  const { wishlist, habitLogs, settings, month, today = new Date(), windowDays = WEEKLY_SUMMARY_DAYS } = args;
  const habitsDone = habitsDoneInWindow(habitLogs, windowDays, today);
  const decisions = consciousDecisionsInWindow(wishlist, windowDays, today);
  const savedThisWeek = savedByGivingUpInWindow(wishlist, windowDays, today);
  const saving = savingProgress(settings, month, today);
  const topTrigger = countTriggers(wishlist, windowDays, today).top;
  const hasData =
    habitsDone > 0 ||
    decisions > 0 ||
    savedThisWeek > 0 ||
    saving.paidThisMonth ||
    saving.savedThisMonth > 0 ||
    topTrigger != null;
  return { habitsDone, decisions, savedThisWeek, saving, topTrigger, hasData };
}
