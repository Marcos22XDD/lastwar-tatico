/**
 * Cliente da sincronização por pareamento (Edge Function planner-sync).
 * A URL e a chave anon são públicas por desenho (a anon só abre a
 * porta da função; quem autoriza é o token do aparelho, guardado no
 * AsyncStorage e nunca exibido). Sem configuração, tudo retorna erro
 * amigável e o app segue local.
 */
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import type { PersonId } from './types';
import type { SharedDoc } from './pairing-sync';

interface PlannerSyncConfig { url?: string; anonKey?: string }
const config = (Constants.expoConfig?.extra as { plannerSync?: PlannerSyncConfig } | undefined)
  ?.plannerSync ?? {};
const SYNC_URL = process.env.EXPO_PUBLIC_PLANNER_SYNC_URL ?? config.url ?? '';
const ANON_KEY = process.env.EXPO_PUBLIC_PLANNER_SYNC_ANON_KEY ?? config.anonKey ?? '';

export const isPairingConfigured = Boolean(SYNC_URL && ANON_KEY);

export interface PairingSession {
  token: string;
  person: PersonId;
  householdId: string;
  rev: number;
}

export type SyncResult =
  | { ok: true; rev: number; doc: SharedDoc | null; conflict: boolean }
  | { ok: false; error: string; status?: number };

async function call(body: Record<string, unknown>): Promise<{ status: number; data: Record<string, unknown> }> {
  const res = await fetch(SYNC_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: ANON_KEY,
      Authorization: `Bearer ${ANON_KEY}`,
    },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, data };
}

function friendly(status: number, data: Record<string, unknown>): string {
  if (typeof data.error === 'string' && data.error) return data.error;
  if (status === 429) return 'Muitas tentativas — espere um pouco e tente de novo.';
  return 'Sem conexão com o servidor de sincronização. Confira a internet e tente de novo.';
}

export async function createPairing(
  person: PersonId,
): Promise<{ ok: true; session: PairingSession; code: string } | { ok: false; error: string }> {
  if (!isPairingConfigured) return { ok: false, error: 'Sincronização não configurada neste aparelho.' };
  try {
    const { status, data } = await call({ action: 'create', person });
    if (status !== 200) return { ok: false, error: friendly(status, data) };
    return {
      ok: true,
      code: String(data.code),
      session: { token: String(data.token), person, householdId: String(data.householdId), rev: 0 },
    };
  } catch {
    return { ok: false, error: friendly(0, {}) };
  }
}

export async function joinPairing(
  code: string,
  person: PersonId,
): Promise<{ ok: true; session: PairingSession; doc: SharedDoc | null } | { ok: false; error: string }> {
  if (!isPairingConfigured) return { ok: false, error: 'Sincronização não configurada neste aparelho.' };
  try {
    const { status, data } = await call({ action: 'join', code: code.trim(), person });
    if (status !== 200) return { ok: false, error: friendly(status, data) };
    return {
      ok: true,
      doc: (data.doc as SharedDoc | null) ?? null,
      session: {
        token: String(data.token), person,
        householdId: String(data.householdId), rev: Number(data.rev ?? 0),
      },
    };
  } catch {
    return { ok: false, error: friendly(0, {}) };
  }
}

export async function rotatePairingCode(
  token: string,
): Promise<{ ok: true; code: string } | { ok: false; error: string }> {
  try {
    const { status, data } = await call({ action: 'rotate', token });
    if (status !== 200) return { ok: false, error: friendly(status, data) };
    return { ok: true, code: String(data.code) };
  } catch {
    return { ok: false, error: friendly(0, {}) };
  }
}

export async function syncWithServer(
  token: string,
  baseRev: number,
  doc: SharedDoc | null,
): Promise<SyncResult> {
  try {
    const { status, data } = await call({ action: 'sync', token, baseRev, doc });
    if (status !== 200) return { ok: false, error: friendly(status, data), status };
    return {
      ok: true,
      rev: Number(data.rev ?? 0),
      doc: (data.doc as SharedDoc | null) ?? null,
      conflict: Boolean(data.conflict),
    };
  } catch {
    return { ok: false, error: friendly(0, {}) };
  }
}

/**
 * Web push (PWA instalada). No iPhone exige iOS 16.4+ e o app
 * adicionado à tela inicial; no navegador comum o iOS não oferece.
 * Retorna o estado honesto para a tela mostrar — nunca finge sucesso.
 */
export async function enableWebPush(
  token: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (Platform.OS !== 'web') {
    return { ok: false, error: 'Neste aparelho o aviso é a notificação local do Bastão.' };
  }
  const nav = globalThis.navigator as Navigator & {
    serviceWorker?: ServiceWorkerContainer;
  } | undefined;
  if (!nav?.serviceWorker || !('PushManager' in globalThis) || !('Notification' in globalThis)) {
    return {
      ok: false,
      error: 'Este navegador não oferece aviso com o app fechado. No iPhone: adicione o app à tela inicial (Compartilhar → Adicionar à Tela de Início), abra por lá e tente de novo.',
    };
  }
  try {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      return { ok: false, error: 'Permissão de notificação negada — libere nos ajustes do aparelho.' };
    }
    const { status, data } = await call({ action: 'push_key', token });
    if (status !== 200 || typeof data.publicKey !== 'string') {
      return { ok: false, error: friendly(status, data) };
    }
    const registration = await nav.serviceWorker.ready;
    const subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(data.publicKey) as BufferSource,
    });
    const saved = await call({
      action: 'push_sub', token, subscription: subscription.toJSON(),
    });
    if (saved.status !== 200) return { ok: false, error: friendly(saved.status, saved.data) };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: `Não foi possível ativar o aviso: ${err instanceof Error ? err.message : 'erro desconhecido'}` };
  }
}

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padded = base64.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob(padded);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}
