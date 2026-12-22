/**
 * Contas fixas — validação de borda e migração, lógica pura, testável.
 *
 * Regra: uma conta só existe com valor maior que zero. R$ 0 não é uma
 * conta — é um cadastro incompleto (o seed antigo trazia "Aluguel
 * R$ 0,00" e o formulário aceitava valor vazio como 0). Conta sem
 * valor não entra na lista, não soma no total e não aparece no resumo.
 */
import type { Bill } from './types';

/** Valor de conta válido: número finito e maior que zero. */
export function isBillAmountValid(amount: unknown): amount is number {
  return typeof amount === 'number' && Number.isFinite(amount) && amount > 0;
}

/** Migração: tira do estado salvo as contas com valor zerado, negativo
 *  ou inválido. Elas não carregam informação — nasceram do seed ou de
 *  um campo vazio — então sumir é conserto, não perda de dado. */
export function migrateBills(bills: Bill[]): Bill[] {
  return bills.filter((b) => isBillAmountValid(b.amount));
}
