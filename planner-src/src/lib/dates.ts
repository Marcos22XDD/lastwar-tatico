/**
 * Datas DD/MM/AAAA — funções puras, testáveis.
 *
 * Regra de borda (P1-9): o usuário só vê e digita DD/MM/AAAA. Por dentro
 * o app guarda ISO (AAAA-MM-DD), que é o formato que ordena, compara e
 * casa com `todayISO()` na tela Hoje. Nada de ISO chega à tela e nada de
 * texto inválido vira data guardada: data impossível (32/13/2026,
 * 29/02/2025, 31/04/2026) trava o salvamento com erro em português.
 *
 * Comparação de datas ISO por string funciona porque o formato tem
 * largura fixa e ordem cronológica (AAAA-MM-DD).
 */

import type { Goal, GoalStep } from './types';

export interface DateParseResult {
  ok: boolean;
  /** ISO AAAA-MM-DD quando ok; '' quando inválido — nunca usar sem checar `ok`. */
  iso: string;
  /** '' quando ok; mensagem em português quando inválido. */
  error: string;
}

function fail(error: string): DateParseResult {
  return { ok: false, iso: '', error };
}

function pass(iso: string): DateParseResult {
  return { ok: true, iso, error: '' };
}

function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** Dia real do calendário: 29/02 só em ano bissexto, abril só até 30. */
function isRealDate(day: number, month: number, year: number): boolean {
  if (year < 1900 || year > 2100) return false;
  if (month < 1 || month > 12) return false;
  const max = month === 2 && isLeapYear(year) ? 29 : DAYS_IN_MONTH[month - 1];
  return day >= 1 && day <= max;
}

function toISO(day: number, month: number, year: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Aceita DD/MM/AAAA (dia e mês com 1 ou 2 dígitos: "7/12/2026" vale) e,
 * por tolerância a colar, AAAA-MM-DD. Qualquer outro formato ou data
 * impossível é recusado — nunca normalizado em silêncio.
 */
export function parseDateInput(raw: string): DateParseResult {
  const input = raw.trim();
  if (!input) return fail('Informe a data (DD/MM/AAAA).');
  const br = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(input);
  if (br) {
    const day = Number(br[1]);
    const month = Number(br[2]);
    const year = Number(br[3]);
    if (!isRealDate(day, month, year)) {
      return fail('Essa data não existe — confira dia, mês e ano.');
    }
    return pass(toISO(day, month, year));
  }
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input);
  if (iso) {
    const year = Number(iso[1]);
    const month = Number(iso[2]);
    const day = Number(iso[3]);
    if (!isRealDate(day, month, year)) {
      return fail('Essa data não existe — confira dia, mês e ano.');
    }
    return pass(input);
  }
  return fail('Use o formato DD/MM/AAAA. Ex.: 07/12/2026');
}

/** ISO estrito e real: "2026-12-07" vale; "2026-13-07" e "07/12/2026" não. */
export function isValidISODate(value: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  return isRealDate(Number(m[3]), Number(m[2]), Number(m[1]));
}

/**
 * ISO → DD/MM/AAAA para exibir. Entrada inválida volta como está, para
 * nada sumir da tela por causa de dado antigo — a validação acontece na
 * hora de salvar, não na hora de mostrar.
 */
export function formatDateBR(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

/**
 * Passo vencido: tem prazo, o prazo já passou e não foi concluído.
 * Sem prazo não há vencimento — o passo só fica pendente.
 */
export function isOverdueStep(step: Pick<GoalStep, 'date' | 'done'>, today: string): boolean {
  if (step.done) return false;
  if (!step.date || !isValidISODate(step.date)) return false;
  return step.date < today;
}

/** Passos vencidos de uma meta, na ordem em que aparecem. */
export function overdueSteps(goal: Goal, today: string): GoalStep[] {
  return goal.steps.filter((s) => isOverdueStep(s, today));
}

/**
 * Migração P1-9: o passo "Confirmar o lugar até novembro" do seed antigo
 * não tinha `date` — o prazo vivia só no título, então nenhum código
 * podia saber que ele venceu. Estado salvo com esse passo sem prazo e
 * ainda pendente ganha o prazo 30/11/2026 (fim de novembro). Passo
 * concluído ou com prazo próprio não é tocado.
 */
export function migrateGoalStepDates(goals: Goal[]): Goal[] {
  return goals.map((g) => ({
    ...g,
    steps: g.steps.map((s) => {
      if (s.done || s.date) return s;
      if (s.title.trim().toLowerCase() !== 'confirmar o lugar até novembro') return s;
      return { ...s, date: '2026-11-30' };
    }),
  }));
}
