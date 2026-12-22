/**
 * Validação dos números de Configurações — funções puras, testáveis.
 *
 * Regra de borda: todo texto digitado passa por aqui antes de virar
 * número. Nada de NaN ou string cai num campo numérico: valor inválido
 * trava o salvamento e mostra o erro em português, no campo.
 *
 * O usuário digita como fala: "30 dias", "R$ 150,50", "1.000,50".
 * A limpeza aceita esses formatos e recusa o resto (letras soltas,
 * negativo, mais de 2 casas decimais, valor absurdo).
 */

export interface ParseResult {
  ok: boolean;
  /** 0 quando inválido — nunca usar sem checar `ok` antes. */
  value: number;
  /** '' quando ok; mensagem em português quando inválido. */
  error: string;
}

function fail(error: string): ParseResult {
  return { ok: false, value: 0, error };
}

function pass(value: number): ParseResult {
  return { ok: true, value, error: '' };
}

/** Teto de sanidade para qualquer valor em R$ (evita erro de digitação virando fortuna). */
export const MAX_MONEY = 1_000_000;

/** Tira o que o usuário digita junto ao número: "R$", "reais", espaços — e,
 *  só para campos de dias, "dias". Dinheiro nunca aceita "dias". */
function stripUnits(raw: string, days = false): string {
  let out = raw.trim().toLowerCase().replace(/r\$/g, '').replace(/reais/g, '').replace(/\s/g, '');
  if (days) out = out.replace(/dias?/g, '');
  return out;
}

/**
 * Dinheiro em R$: aceita "150", "150,50", "R$ 150,50", "1.000,50".
 * Ponto com 3 dígitos e sem vírgula é milhar brasileiro ("1.000" = 1000);
 * nos outros casos o ponto é decimal ("12.5" = 12,5). No máximo 2 casas.
 */
export function parseMoneyInput(raw: string): ParseResult {
  const cleaned = stripUnits(raw);
  if (!cleaned) return fail('Informe um valor.');
  if (/[^0-9.,]/.test(cleaned)) return fail('Use só números — sem letras. Ex.: 150,50');
  if ((cleaned.match(/,/g) ?? []).length > 1) return fail('Use só uma vírgula para os centavos.');
  let normalized: string;
  if (cleaned.includes(',') && cleaned.includes('.')) {
    // "1.000,50": ponto é milhar, vírgula é decimal.
    normalized = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (cleaned.includes(',')) {
    normalized = cleaned.replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) {
    // "1.000": ponto é milhar.
    normalized = cleaned.replace(/\./g, '');
  } else {
    normalized = cleaned;
  }
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) {
    return fail('Use no máximo 2 casas decimais. Ex.: 150,50');
  }
  const n = Number(normalized);
  if (!Number.isFinite(n)) return fail('Esse valor não é um número válido.');
  if (n < 0) return fail('O valor não pode ser negativo.');
  if (n > MAX_MONEY) return fail('Valor muito alto — no máximo R$ 1.000.000.');
  return pass(Math.round(n * 100) / 100);
}

/**
 * Campo numérico OPCIONAL (quantidade, preço-alvo): vazio vira undefined,
 * válido vira o número, inválido vira undefined em vez de NaN — nunca
 * devolve NaN para a loja guardar. O texto digitado continua no campo
 * quando a adição não acontece (ex.: sem nome), para corrigir.
 */
export function parseOptionalMoney(raw: string): number | undefined {
  if (!raw.trim()) return undefined;
  const r = parseMoneyInput(raw);
  return r.ok ? r.value : undefined;
}

/**
 * Número inteiro num intervalo (dias, dia do pagamento): aceita
 * "30 dias", "7", "5". Recusa vazio, decimal, texto e fora do intervalo.
 */
export function parseIntegerInput(raw: string, min: number, max: number): ParseResult {
  const cleaned = stripUnits(raw, true);
  if (!cleaned) return fail('Informe um número.');
  if (!/^\d+$/.test(cleaned)) return fail('Use só um número inteiro, sem letras.');
  const n = Number(cleaned);
  if (!Number.isSafeInteger(n) || n < min || n > max) {
    return fail(`Precisa ser de ${min} a ${max}.`);
  }
  return pass(n);
}

/** Texto bruto dos campos numéricos da Compra Consciente, como digitado. */
export interface ConsciousDraftInput {
  sevenDays: string;
  tierSmallMax: string;
  tierMediumMax: string;
  coisinhasCap: string;
  smallItemThreshold: string;
  desiresBudget: string;
  monthlyIncome: string;
  dualApprovalThreshold: string;
  goalName: string;
  goalAmount: string;
  monthlyContribution: string;
  savingMonthly: string;
  savingPayday: string;
}

/** Mesmos campos já validados, prontos para salvar. */
export interface ConsciousDraftValues {
  sevenDays: number;
  tierSmallMax: number;
  tierMediumMax: number;
  coisinhasCap: number;
  smallItemThreshold: number;
  desiresBudget: number;
  monthlyIncome: number;
  dualApprovalThreshold: number;
  goalName: string;
  goalAmount: number;
  monthlyContribution: number;
  savingMonthly: number;
  savingPayday: number;
}

export interface ConsciousDraftResult {
  ok: boolean;
  /** Um erro por campo, com a chave do campo — vazio quando ok. */
  errors: Partial<Record<keyof ConsciousDraftInput, string>>;
  /** null quando inválido: nada deve ser salvo nesse caso. */
  values: ConsciousDraftValues | null;
}

/**
 * Valida o rascunho inteiro da Compra Consciente. Regras:
 * dias 1–90, dia do pagamento 1–28, dinheiro >= 0, e o limite de
 * 7 dias precisa ser maior que o de 24h (senão a regra escalonada
 * não faz sentido). Nome do objetivo: até 60 letras.
 */
export function validateConsciousDraft(input: ConsciousDraftInput): ConsciousDraftResult {
  const errors: Partial<Record<keyof ConsciousDraftInput, string>> = {};
  const money = (key: keyof ConsciousDraftInput): number | null => {
    const r = parseMoneyInput(input[key]);
    if (!r.ok) errors[key] = r.error;
    return r.ok ? r.value : null;
  };
  const days = parseIntegerInput(input.sevenDays, 1, 90);
  if (!days.ok) errors.sevenDays = days.error;
  const payday = parseIntegerInput(input.savingPayday, 1, 28);
  if (!payday.ok) errors.savingPayday = payday.error;

  const tierSmallMax = money('tierSmallMax');
  const tierMediumMax = money('tierMediumMax');
  const coisinhasCap = money('coisinhasCap');
  const smallItemThreshold = money('smallItemThreshold');
  const desiresBudget = money('desiresBudget');
  const monthlyIncome = money('monthlyIncome');
  const dualApprovalThreshold = money('dualApprovalThreshold');
  const goalAmount = money('goalAmount');
  const monthlyContribution = money('monthlyContribution');
  const savingMonthly = money('savingMonthly');

  const goalName = input.goalName.trim();
  if (goalName.length > 60) {
    errors.goalName = 'O nome do objetivo precisa ter no máximo 60 letras.';
  }
  if (tierSmallMax != null && tierMediumMax != null && tierMediumMax <= tierSmallMax) {
    errors.tierMediumMax = 'Precisa ser maior que o limite de 24h.';
  }

  const all: Array<number | null> = [
    days.ok ? days.value : null,
    tierSmallMax, tierMediumMax, coisinhasCap, smallItemThreshold,
    desiresBudget, monthlyIncome, dualApprovalThreshold, goalAmount,
    monthlyContribution, savingMonthly, payday.ok ? payday.value : null,
  ];
  if (Object.keys(errors).length > 0 || all.some((v) => v == null)) {
    return { ok: false, errors, values: null };
  }
  return {
    ok: true,
    errors: {},
    values: {
      sevenDays: days.value,
      tierSmallMax: tierSmallMax as number,
      tierMediumMax: tierMediumMax as number,
      coisinhasCap: coisinhasCap as number,
      smallItemThreshold: smallItemThreshold as number,
      desiresBudget: desiresBudget as number,
      monthlyIncome: monthlyIncome as number,
      dualApprovalThreshold: dualApprovalThreshold as number,
      goalName,
      goalAmount: goalAmount as number,
      monthlyContribution: monthlyContribution as number,
      savingMonthly: savingMonthly as number,
      savingPayday: payday.value,
    },
  };
}
