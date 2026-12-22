/**
 * Compra Consciente — lógica pura, testável.
 *
 * Problema (do casal, sem culpa): não é uma pessoa que gasta — são as
 * "coisinhas" em promoção, que somam no fim do mês, até em meses em que
 * não dá para gastar R$ 1 a mais. O módulo é um PACTO DO CASAL: as
 * mesmas regras valem para os dois, ninguém vigia ninguém, e o app
 * ADIA e ACONSELHA — nunca bloqueia uma compra fora do app. O casal
 * decide; o app só mostra o custo da decisão. Essenciais (remédio,
 * reparo urgente, básico da casa) são sempre isentos.
 *
 * TÉCNICAS (o casal escolhe UMA regra de espera ativa + camadas):
 * 1. Regra dos 7 dias (padrão): desejo não essencial é anotado com
 *    data/preço/motivo e vai para "Resfriamento". O botão de compra só
 *    libera depois de 7 dias; aí o app pergunta: ainda quer? cabe no
 *    orçamento? É a regra de espera clássica das finanças pessoais
 *    (a empolgação passa e dá para reavaliar necessidade, capacidade
 *    de pagar e custo de oportunidade).
 * 2. Regra escalonada 24h / 7 dias / 30 dias por valor: item barato
 *    espera 24h, médio 7 dias, caro/luxuoso 30 dias. Limites
 *    configuráveis (padrão: até R$ 50 = 24h; R$ 50–200 = 7 dias;
 *    acima de R$ 200 = 30 dias).
 * 3. PIPA — checklist de 4 perguntas INSPIRADO no método PIPA, de
 *    Nádia Pace. É uma adaptação genérica, NÃO é o curso dela nem
 *    cópia de material proprietário: (1) Preciso? (2) Imediatamente?
 *    (3) Posso pagar à vista sem comprometer os fixos? (4) É o menor
 *    preço / já comparei? As 4 precisam ser "sim" para liberar; se
 *    alguma for "não", o item continua em resfriamento.
 * 4. Cofrinho do Casal — INSPIRADO nas ROSCAs africanas (tontine,
 *    chama, esusu, susu, likelemba, njangi, abotas) e nas VSLA
 *    (associações de poupança de aldeia). Numa ROSCA, um grupo
 *    contribui todo mês e o pote gira entre os membros; aqui a ideia
 *    é ADAPTADA para 2 pessoas: os dois contribuem todo mês para UM
 *    objetivo por vez, e esse dinheiro fica "travado" para o objetivo
 *    — não está disponível para compra por impulso. Não é uma ROSCA
 *    multi-pessoa de verdade, é um pote compartilhado com compromisso.
 * 5. Resumo financeiro + veredito "Cabe ou não cabe": na hora de
 *    decidir (fim do resfriamento), o app mostra o mês passado
 *    (entradas, saídas, saldo, quanto sobrou, gastos com coisinhas)
 *    e o orçamento de desejos do mês. Verde = cabe e sobra margem;
 *    Amarelo = cabe, mas aperta; Vermelho = não cabe este mês.
 * 6. Detector de "coisinhas": total + quantidade de compras pequenas
 *    não essenciais no mês, com um "teto de coisinhas" configurável.
 *    Ao atingir o teto, um lembrete gentil — nunca um bloqueio.
 * 7. Aprovação em dupla (opcional, desligada por padrão): item acima
 *    de um valor precisa dos dois tocarem "concordo" antes de liberar.
 *
 * Linguagem: "adiar", "resfriar", "decidir juntos". Nunca "você
 * gastou demais", "culpado", "proibido".
 */
import type { Bill, PersonId, PurchaseRecord, WishlistItem } from './types';
import { isBillAmountValid } from './bills';

export type CoolingTechnique = 'sete-dias' | 'escalonada';
export type WishlistStatus = 'resfriando' | 'liberado' | 'comprado' | 'desistiu';
export type Verdict = 'verde' | 'amarelo' | 'vermelho' | 'sem-dados';

export interface PipaAnswers {
  preciso: boolean | null;
  imediatamente: boolean | null;
  possoPagar: boolean | null;
  menorPreco: boolean | null;
}

export interface CofrinhoContribution {
  id: string;
  person: PersonId;
  amount: number;
  month: string; // "2026-12"
  date: string; // YYYY-MM-DD
  /** Origem do registro: guardado no payday, valor de um desejo desistido, ou manual. */
  source?: 'guardado' | 'desistiu' | 'manual';
}

/**
 * "Pague-se primeiro" — guardar pouco todo mês, mesmo que seja pouco.
 * A meta mensal é pequena de propósito (padrão R$ 20): o casal separa
 * no dia do pagamento, antes de gastar. "Guardei" registra a intenção
 * no cofrinho; a transferência de verdade acontece no banco deles —
 * o app acompanha o compromisso, não movimenta dinheiro.
 */
export interface SavingGoalSettings {
  /** Meta mensal de guardar (R$). Padrão 20 — pode ser R$ 10. */
  monthlyAmount: number;
  /** Dia do mês do pagamento (1..28). Padrão 5. */
  paydayDay: number;
  /** Meses ("2026-12") em que o casal já tocou em "Guardei". */
  paidMonths: string[];
}

export interface CofrinhoSettings {
  enabled: boolean;
  goalName: string;
  goalAmount: number; // R$ — 0 = sem meta de valor
  monthlyContribution: number; // R$ por mês, combinado pelo casal
  contributions: CofrinhoContribution[];
}

export interface ConsciousSettings {
  /** Regra de espera ativa (uma só). */
  technique: CoolingTechnique;
  /** Dias da regra dos 7 dias (padrão 7). */
  sevenDays: number;
  /** Escalonada: até este valor = 24h. */
  tierSmallMax: number;
  /** Escalonada: até este valor = 7 dias; acima = 30 dias. */
  tierMediumMax: number;
  tierSmallHours: number;
  tierMediumDays: number;
  tierLargeDays: number;
  /** Checklist PIPA na liberação (padrão: ligado). */
  pipaEnabled: boolean;
  /** Aprovação em dupla (padrão: desligada). */
  dualApprovalEnabled: boolean;
  dualApprovalThreshold: number;
  /** Teto mensal de "coisinhas" em R$ (padrão 150). */
  coisinhasCap: number;
  /** Valor que conta como "coisinha" (padrão R$ 50). */
  smallItemThreshold: number;
  /** Orçamento mensal para desejos em R$ (0 = não definido). */
  desiresBudget: number;
  /** Entradas do mês em R$ (0/não informado = sem veredito de saldo). */
  monthlyIncome: number;
  cofrinho: CofrinhoSettings;
  /** "Pague-se primeiro": guardar pouco todo mês (ver SavingGoalSettings). */
  savingGoal: SavingGoalSettings;
}

export const DEFAULT_CONSCIOUS_SETTINGS: ConsciousSettings = {
  technique: 'sete-dias',
  sevenDays: 7,
  tierSmallMax: 50,
  tierMediumMax: 200,
  tierSmallHours: 24,
  tierMediumDays: 7,
  tierLargeDays: 30,
  pipaEnabled: true,
  dualApprovalEnabled: false,
  dualApprovalThreshold: 200,
  coisinhasCap: 150,
  smallItemThreshold: 50,
  desiresBudget: 0,
  monthlyIncome: 0,
  cofrinho: {
    enabled: false,
    goalName: '',
    goalAmount: 0,
    monthlyContribution: 0,
    contributions: [],
  },
  savingGoal: {
    monthlyAmount: 20,
    paydayDay: 5,
    paidMonths: [],
  },
};

export const TECHNIQUE_LABELS: Record<CoolingTechnique, string> = {
  'sete-dias': 'Regra dos 7 dias',
  escalonada: 'Escalonada: 24h / 7 dias / 30 dias',
};

export const PIPA_QUESTIONS: { key: keyof PipaAnswers; label: string }[] = [
  { key: 'preciso', label: 'Preciso disso de verdade?' },
  { key: 'imediatamente', label: 'Preciso agora, ou pode esperar?' },
  { key: 'possoPagar', label: 'Consigo pagar à vista sem apertar os fixos?' },
  { key: 'menorPreco', label: 'Já comparei e é o menor preço que achei?' },
];

export function emptyPipa(): PipaAnswers {
  return { preciso: null, imediatamente: null, possoPagar: null, menorPreco: null };
}

/** Preço de referência do desejo (alvo > média > menor preço). */
export function referencePrice(item: WishlistItem): number | undefined {
  return item.targetPrice ?? item.averagePrice ?? item.lowestPrice;
}

/** Quantas horas de resfriamento para este preço, na técnica ativa. */
export function coolingHoursFor(price: number | undefined, settings: ConsciousSettings): number {
  if (settings.technique === 'sete-dias') return settings.sevenDays * 24;
  if (price == null) return settings.tierMediumDays * 24;
  if (price <= settings.tierSmallMax) return settings.tierSmallHours;
  if (price <= settings.tierMediumMax) return settings.tierMediumDays * 24;
  return settings.tierLargeDays * 24;
}

export function coolingEndsAt(addedAtISO: string, price: number | undefined, settings: ConsciousSettings): string {
  return new Date(new Date(addedAtISO).getTime() + coolingHoursFor(price, settings) * 3_600_000).toISOString();
}

export function isCoolingDone(item: WishlistItem, now = new Date()): boolean {
  if (item.status !== 'resfriando') return true;
  const ends = item.coolingEndsAt ?? item.createdAt;
  return now.getTime() >= new Date(ends).getTime();
}

export interface CoolingRemaining {
  done: boolean;
  daysLeft: number;
  hoursLeft: number;
  label: string;
}

export function coolingRemaining(item: WishlistItem, now = new Date()): CoolingRemaining {
  const ends = new Date(item.coolingEndsAt ?? item.createdAt).getTime();
  const ms = ends - now.getTime();
  if (ms <= 0 || item.status !== 'resfriando') {
    return { done: true, daysLeft: 0, hoursLeft: 0, label: 'Resfriamento concluído — hora de decidir juntos' };
  }
  const hoursLeft = Math.ceil(ms / 3_600_000);
  const daysLeft = Math.floor(hoursLeft / 24);
  const label =
    daysLeft >= 1
      ? `Faltam ${daysLeft} dia${daysLeft > 1 ? 's' : ''} para decidir`
      : `Faltam ${hoursLeft}h para decidir`;
  return { done: false, daysLeft, hoursLeft, label };
}

/** Checklist PIPA: todas respondidas? todas "sim"? */
export function pipaComplete(a?: PipaAnswers): boolean {
  if (!a) return false;
  return a.preciso !== null && a.imediatamente !== null && a.possoPagar !== null && a.menorPreco !== null;
}

export function pipaPassed(a?: PipaAnswers): boolean {
  return pipaComplete(a) && a!.preciso === true && a!.imediatamente === true && a!.possoPagar === true && a!.menorPreco === true;
}

/** O item precisa de aprovação dos dois? (só acima do valor configurado) */
export function needsDualApproval(item: WishlistItem, settings: ConsciousSettings): boolean {
  if (!settings.dualApprovalEnabled) return false;
  const price = referencePrice(item);
  return price != null && price >= settings.dualApprovalThreshold;
}

export function dualApprovalDone(item: WishlistItem, settings: ConsciousSettings): boolean {
  if (!needsDualApproval(item, settings)) return true;
  const approvals = item.approvals ?? [];
  return approvals.includes('marcos') && approvals.includes('rhayanne');
}

export interface ReleaseCheck {
  ok: boolean;
  reasons: string[];
}

/** Pode liberar? Resfriamento + PIPA + aprovação em dupla (se ligados). */
export function canRelease(item: WishlistItem, settings: ConsciousSettings, now = new Date()): ReleaseCheck {
  const reasons: string[] = [];
  if (item.status === 'comprado' || item.status === 'desistiu') {
    reasons.push('Este item já foi decidido.');
  }
  if (item.status === 'resfriando' && !isCoolingDone(item, now)) {
    reasons.push(`Ainda está resfriando — ${coolingRemaining(item, now).label.toLowerCase()}.`);
  }
  if (settings.pipaEnabled && !pipaPassed(item.pipa)) {
    reasons.push(
      pipaComplete(item.pipa)
        ? 'O checklist PIPA tem um "não" — vale adiar e repensar juntos.'
        : 'Falta responder o checklist PIPA (4 perguntas rápidas).',
    );
  }
  if (!dualApprovalDone(item, settings)) {
    reasons.push('Falta a aprovação do outro — os dois precisam tocar em "concordo".');
  }
  return { ok: reasons.length === 0, reasons };
}

/** "Coisinha": compra pequena e NÃO essencial. Essencial nunca conta. */
export function isCoisinha(p: PurchaseRecord, settings: ConsciousSettings): boolean {
  if (p.essential === true) return false;
  if (p.price == null || p.price <= 0) return false;
  return p.price <= settings.smallItemThreshold;
}

export function detectCoisinhas(
  purchases: PurchaseRecord[],
  month: string,
  settings: ConsciousSettings,
): { total: number; count: number; items: PurchaseRecord[]; capReached: boolean } {
  const items = purchases.filter((p) => p.date.startsWith(month) && isCoisinha(p, settings));
  const total = Math.round(items.reduce((s, p) => s + (p.price ?? 0), 0) * 100) / 100;
  return { total, count: items.length, items, capReached: total >= settings.coisinhasCap && settings.coisinhasCap > 0 };
}

/** Total "economizado" por desistir depois de resfriar (alvo/média/menor). */
export function savedByGivingUp(wishlist: WishlistItem[]): number {
  return Math.round(
    wishlist
      .filter((w) => w.status === 'desistiu')
      .reduce((s, w) => s + (referencePrice(w) ?? 0), 0) * 100,
  ) / 100;
}

export function previousMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 2, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export interface MonthSummary {
  month: string;
  hasIncome: boolean;
  income: number;
  fixedTotal: number;
  purchasesTotal: number;
  coisinhasTotal: number;
  coisinhasCount: number;
  spent: number;
  leftover: number | null; // null = sem renda informada
  desiresBudget: number;
  desiresRemaining: number | null; // null = sem orçamento de desejos
  desiresSpent: number; // desejos comprados no mês + coisinhas
  /** Quantas contas válidas (valor > 0) entraram no resumo. */
  billsCount: number;
  /** Quantas compras registradas entraram no resumo. */
  purchasesCount: number;
  /** O resumo só soma o que foi informado: contas cadastradas com valor
   *  e compras marcadas no app. `spent` é "saídas informadas" — nunca
   *  o gasto total do mês, que o app não tem como conhecer. */
  hasBills: boolean;
  hasPurchases: boolean;
}

/** Resumo do mês a partir de contas fixas + histórico de compras.
 *  Honesto por construção: só soma o que foi informado — contas com
 *  valor zerado/inválido nem entram no total; sem renda informada,
 *  `leftover` é null e não há veredito de saldo. */
export function buildMonthSummary(args: {
  month: string;
  bills: Bill[];
  purchases: PurchaseRecord[];
  wishlist: WishlistItem[];
  settings: ConsciousSettings;
}): MonthSummary {
  const { month, bills, purchases, wishlist, settings } = args;
  const income = settings.monthlyIncome > 0 ? settings.monthlyIncome : 0;
  const validBills = bills.filter((b) => isBillAmountValid(b.amount));
  const fixedTotal = validBills.reduce((s, b) => s + b.amount, 0);
  const monthPurchases = purchases.filter((p) => p.date.startsWith(month));
  const purchasesTotal = Math.round(monthPurchases.reduce((s, p) => s + (p.price ?? 0), 0) * 100) / 100;
  const coisinhas = detectCoisinhas(purchases, month, settings);
  const desiresBought = wishlist.filter(
    (w) => w.status === 'comprado' && w.decidedAt?.startsWith(month),
  );
  const desiresSpent = Math.round(
    (coisinhas.total + desiresBought.reduce((s, w) => s + (referencePrice(w) ?? 0), 0)) * 100,
  ) / 100;
  const spent = Math.round((fixedTotal + purchasesTotal) * 100) / 100;
  return {
    month,
    hasIncome: income > 0,
    income,
    fixedTotal,
    purchasesTotal,
    coisinhasTotal: coisinhas.total,
    coisinhasCount: coisinhas.count,
    spent,
    leftover: income > 0 ? Math.round((income - spent) * 100) / 100 : null,
    desiresBudget: settings.desiresBudget,
    desiresRemaining: settings.desiresBudget > 0 ? Math.round((settings.desiresBudget - desiresSpent) * 100) / 100 : null,
    desiresSpent,
    billsCount: validBills.length,
    purchasesCount: monthPurchases.length,
    hasBills: validBills.length > 0,
    hasPurchases: monthPurchases.length > 0,
  };
}

/**
 * Veredito "Cabe ou não cabe" para um desejo, com base no resumo do mês.
 * Verde = cabe e sobra margem (cabe no que sobrou E no orçamento de desejos).
 * Amarelo = cabe no que sobrou, mas estoura o orçamento de desejos — aperta.
 * Vermelho = não cabe no que sobrou este mês — melhor adiar ou guardar no cofrinho.
 * Sem dados = sem renda informada: o app não inventa veredito.
 */
export function verdictFor(price: number | undefined, summary: MonthSummary): Verdict {
  if (price == null) return 'sem-dados';
  if (summary.leftover == null) return 'sem-dados';
  if (price > summary.leftover) return 'vermelho';
  if (summary.desiresRemaining != null && price > summary.desiresRemaining) return 'amarelo';
  return 'verde';
}

export const VERDICT_LABELS: Record<Verdict, { title: string; text: string }> = {
  verde: { title: 'Cabe no mês', text: 'Cabe no que sobrou e dentro do orçamento de desejos. Se os dois ainda quiserem, pode ir.' },
  amarelo: { title: 'Cabe, mas aperta', text: 'Cabe no que sobrou, mas passa do orçamento de desejos do mês. Vale usar o dinheiro de lazer ou adiar um pouco.' },
  vermelho: { title: 'Não cabe este mês', text: 'Não cabe no que sobrou. Melhor adiar para o próximo mês ou guardar o valor no cofrinho do casal.' },
  'sem-dados': { title: 'Sem dados suficientes', text: 'Informe a renda do mês em Configurações > Compra Consciente para o app calcular se cabe ou não.' },
};

export interface CofrinhoProgress {
  saved: number;
  goal: number;
  pct: number; // 0..100 (0 quando sem meta de valor)
  remaining: number; // quanto falta para a meta (0 sem meta)
  thisMonth: number; // quanto os dois já colocaram neste mês
}

export function cofrinhoProgress(settings: ConsciousSettings, month: string): CofrinhoProgress {
  const c = settings.cofrinho;
  const saved = Math.round(c.contributions.reduce((s, x) => s + x.amount, 0) * 100) / 100;
  const thisMonth = Math.round(
    c.contributions.filter((x) => x.month === month).reduce((s, x) => s + x.amount, 0) * 100,
  ) / 100;
  return {
    saved,
    goal: c.goalAmount,
    pct: c.goalAmount > 0 ? Math.min(100, Math.round((saved / c.goalAmount) * 100)) : 0,
    remaining: c.goalAmount > 0 ? Math.max(0, Math.round((c.goalAmount - saved) * 100) / 100) : 0,
    thisMonth,
  };
}
