/**
 * Autenticação do domicílio (Supabase Auth) — P2-12.
 *
 * O login é o login DO DOMICÍLIO (Marcos e Rhayanne entram cada um com
 * o seu e-mail/senha do Supabase Auth). O seletor de perfil
 * (Marcos/Rhayanne) continua local: é quem está segurando o celular,
 * não quem está logado. A senha nunca é guardada nem registrada em log
 * — vive só no estado da tela de login e é apagada ao enviar.
 *
 * O `household_id` que o sync usa NÃO é a constante antiga
 * ('household-marcos-rhayanne', que nem UUID era): vem de
 * `household_members` para o usuário logado. Sem vínculo
 * domicílio↔usuário, o app fica local — nunca inventa um domicílio.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { PersonId } from './types';
import { isUuid } from './uuid';

export type AuthStatus = 'off' | 'signed-out' | 'signed-in' | 'no-household';

export interface AuthState {
  status: AuthStatus;
  /** E-mail da conta logada (null sem login). */
  email: string | null;
  /** Quem o Supabase diz que este usuário é no domicílio (vem de
   *  household_members — é o que o RLS usa para o token push). */
  person: PersonId | null;
  /** UUID do domicílio do usuário logado (null sem login/vínculo). */
  householdId: string | null;
}

export const OFF_AUTH: AuthState = { status: 'off', email: null, person: null, householdId: null };
export const SIGNED_OUT_AUTH: AuthState = { status: 'signed-out', email: null, person: null, householdId: null };

/** E-mail minimamente plausível — o servidor valida de verdade. */
export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

/**
 * Traduz o erro do Supabase Auth para português, sem vazar o texto
 * original (que pode expor detalhe interno). Erro desconhecido vira a
 * mensagem genérica — nunca o `message` cru.
 */
export function friendlyAuthError(error: unknown): string {
  const msg = error instanceof Error ? error.message : String(error ?? '');
  if (/Invalid login credentials/i.test(msg)) return 'E-mail ou senha incorretos.';
  if (/User already registered/i.test(msg)) return 'Já existe uma conta com este e-mail. Toque em Entrar.';
  if (/Email not confirmed/i.test(msg)) return 'Confirme o e-mail antes de entrar — olhe a caixa de entrada.';
  if (/Password should be at least/i.test(msg)) return 'A senha precisa ter pelo menos 6 caracteres.';
  if (/Failed to fetch|Network request failed|network/i.test(msg)) {
    return 'Sem conexão com o servidor. Confira a internet e tente de novo.';
  }
  return 'Não foi possível concluir. Confira os dados e tente de novo.';
}

export interface HouseholdMembership {
  householdId: string;
  person: PersonId;
}

/**
 * Domicílio + pessoa do usuário logado, via `household_members`.
 * Devolve null quando não há vínculo (conta criada mas sem domicílio)
 * ou quando a linha vem inválida — fail closed, nunca inventa.
 * O RLS de household_members só devolve linhas do próprio domicílio.
 */
export async function fetchHouseholdMembership(
  client: SupabaseClient,
  userId: string,
): Promise<HouseholdMembership | null> {
  try {
    const { data, error } = await client
      .from('household_members')
      .select('household_id, person')
      .eq('user_id', userId)
      .limit(1)
      .maybeSingle();
    if (error || !data) return null;
    const householdId = (data as { household_id?: unknown }).household_id;
    const person = (data as { person?: unknown }).person;
    if (!isUuid(householdId)) return null;
    if (person !== 'marcos' && person !== 'rhayanne') return null;
    return { householdId, person };
  } catch {
    return null;
  }
}
