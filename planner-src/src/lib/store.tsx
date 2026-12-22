import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase, isSupabaseConfigured } from './supabase';
import {
  fetchHouseholdMembership, friendlyAuthError, isValidEmail, OFF_AUTH, SIGNED_OUT_AUTH,
  type AuthState,
} from './auth';
import { deleteBastaoRun, fetchLatestActiveRun, pushBastaoRun } from './bastao-sync';
import { registerPushToken } from './notifications';
import { PEOPLE, type AppState, type Bill, type CalendarEvent, type ChoreHistoryEntry, type ChoreRun, type ChoreTemplate, type Goal, type Habit, type HealthLog, type Note, type PantryItem, type PersonId, type PricePoint, type PurchaseRecord, type ShoppingItem, type ShoppingList, type Task, type Unit, type WishlistItem, type WishlistSource } from './types';
import { seedState, todayISO, nowTime, uid, currentMonth } from './seed';
import { effectiveOwner, effectivePrivateOwner, filterVisible, migrateHabitTasks, migrateStoredState, normalizeAssignee, normalizeHabitOwner, normalizePrivateOwner } from './privacy';
import { nextStepStartsAt, otherPerson, passRescheduleTimes, scheduleForStep } from './alarm';
import { cancelStaleBastaoNotifications, cancelStepNotifications, requestNotificationPermission, scheduleStepNotifications } from './notifications';
import { categorizeLocal } from './categorize';
import { updatePantryOnPurchase, STILL_HAVE_DAYS } from './pantry';
import { isBillAmountValid } from './bills';
import { hasUserData } from './first-run-guide';
import { isValidISODate } from './dates';
import { averagePrice, lowestPrice, isBelowAverage } from './pricing';
import { buildTaskRow, buildWishlistRow, mergeTasks, normalizePriority } from './sync';
import {
  canRelease, coolingEndsAt, emptyPipa, referencePrice,
  type ConsciousSettings, type PipaAnswers, type SavingGoalSettings, type WishlistStatus,
} from './conscious-buying';
import type { TriggerId } from './positive';
import {
  applySharedDoc, buildSharedDoc, mergeSharedDocs, sharedDocContentKey,
  type SharedDoc,
} from './pairing-sync';
import {
  createPairing, enableWebPush, joinPairing, rotatePairingCode, syncWithServer,
  type PairingSession,
} from './pairing-client';

export interface PairingState {
  session: PairingSession | null;
  /** Código para o outro celular entrar (uso único, vale 24h). */
  code: string | null;
  status: 'off' | 'syncing' | 'synced' | 'error';
  lastSyncAt: string | null;
  error: string | null;
}
const PAIRING_KEY = 'planner-do-casal:pairing';

export { otherPerson } from './alarm';

const STORAGE_KEY = 'planner-do-casal:v2';

/** P2-12: não há mais constante de domicílio. O `household_id` usado
 *  pelo sync é o UUID do domicílio do usuário logado (ver auth.ts) —
 *  a constante antiga ('household-marcos-rhayanne') nem UUID era e
 *  nenhuma consulta ao Supabase batia com ela. Sem login, é null e
 *  nada sincroniza: o app fica local. */

export { isVisibleTo } from './privacy';

/** Converte uma linha do Supabase em Task, normalizando na borda: `owner`
 *  inválido/ausente vira 'ambos', `privateOwner` inválido vira undefined
 *  (e o item privado fica invisível — fail closed, ver privacy.ts). */
function taskFromRow(r: Record<string, unknown>): Task {
  return {
    id: String(r.id), title: String(r.title), owner: normalizeAssignee(r.owner),
    done: Boolean(r.done), dueDate: r.due_date ? String(r.due_date) : undefined,
    // P2-12: prioridade inválida vinda do servidor vira 'media' em vez
    // de vazar um valor estranho para o estado (ver sync.ts).
    priority: normalizePriority(r.priority),
    isPrivate: Boolean(r.is_private), privateOwner: normalizePrivateOwner(r.private_owner),
    createdAt: String(r.created_at ?? new Date().toISOString()),
  };
}

function currentStep(run: ChoreRun | null) {
  if (!run) return null;
  return run.steps.find((s) => s.status === 'running' || s.status === 'paused' || s.status === 'ringing') ?? null;
}

export interface Store {
  state: AppState;
  /** Estado já filtrado para o perfil atual (privado do outro nunca aparece). */
  visible: AppState;
  synced: boolean;
  /** Login do domicílio (Supabase Auth). 'off' = Supabase não
   *  configurado (tudo local). O perfil (Marcos/Rhayanne) continua
   *  sendo o seletor local — o login não troca o perfil. */
  auth: AuthState;
  signIn: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  signUp: (email: string, password: string) => Promise<{ ok: boolean; error?: string; needsConfirmation?: boolean }>;
  signOut: () => Promise<void>;
  /** Dados locais (AsyncStorage) já carregados. Antes disso o estado é
   *  só o seed — telas que dependem do dado salvo (ex.: Bastão, ao
   *  abrir pelo toque na notificação) mostram "Carregando…" em vez do
   *  estado vazio, para não piscar o vazio no cold start. */
  hydrated: boolean;
  setPerson: (p: PersonId) => void;
  addTask: (title: string, owner: PersonId | 'ambos', isPrivate?: boolean) => void;
  toggleTask: (id: string) => void;
  deleteTask: (id: string) => void;
  addEvent: (e: Omit<CalendarEvent, 'id'>) => void;
  deleteEvent: (id: string) => void;
  toggleHabit: (habitId: string, date: string) => void;
  addHabit: (name: string, owner: PersonId, target: number, isPrivate?: boolean) => void;
  addGoal: (title: string, owner: PersonId | 'ambos') => void;
  toggleGoalStep: (goalId: string, stepId: string) => void;
  /** P1-9: remarca o prazo de um passo vencido (nova data ISO válida)
   *  e remove um passo. Marcar como concluído continua sendo toggleGoalStep. */
  rescheduleGoalStep: (goalId: string, stepId: string, newDateISO: string) => void;
  removeGoalStep: (goalId: string, stepId: string) => void;
  addBill: (name: string, amount: number, dueDay: number, payer: PersonId) => void;
  toggleBillPaid: (id: string, month: string) => void;
  addHealthLog: (log: Omit<HealthLog, 'id' | 'date' | 'time'>) => void;
  addNote: (title: string, body: string) => void;
  deleteNote: (id: string) => void;
  saveTemplate: (t: ChoreTemplate) => void;
  deleteTemplate: (id: string) => void;
  startChoreRun: (templateId: string, urgent: boolean) => Promise<void>;
  completeCurrentStep: () => Promise<void>;
  pauseCurrentStep: () => Promise<void>;
  resumeCurrentStep: () => Promise<void>;
  assumeCurrentStep: () => Promise<void>;
  passCurrentStep: () => Promise<void>;
  cancelChoreRun: () => Promise<void>;
  startWaitingStepNow: () => Promise<void>;
  exportJSON: () => string;
  importJSON: (json: string) => boolean;
  weeklyCounts: { marcos: number; rhayanne: number };
  // Compras
  addShoppingList: (name: string) => void;
  addShoppingItem: (name: string, qty: number | undefined, unit: Unit | undefined, listId?: string) => void;
  toggleShoppingItem: (id: string, price?: number, store?: string) => void;
  deleteShoppingItem: (id: string) => void;
  addGeneratedItems: (items: ShoppingItem[]) => void;
  applyReceiptItems: (items: Array<{ name: string; qty?: number; unit?: string; price?: number }>, storeName?: string) => void;
  addWishlistItem: (name: string, targetPrice: number | undefined, source: WishlistSource, offerUrl?: string, opts?: { reason?: string; isPrivate?: boolean; trigger?: TriggerId }) => void;
  deleteWishlistItem: (id: string) => void;
  recordPrice: (wishlistId: string, price: number, store: string) => void;
  pantryAnswer: (id: string, stillHave: boolean) => void;
  // Compra Consciente
  updateConsciousSettings: (patch: Omit<Partial<ConsciousSettings>, 'cofrinho' | 'savingGoal'> & { cofrinho?: Partial<ConsciousSettings['cofrinho']>; savingGoal?: Partial<SavingGoalSettings> }) => void;
  answerPipa: (id: string, answers: PipaAnswers) => void;
  approveWishlist: (id: string) => void;
  decideWishlist: (id: string, decision: 'liberado' | 'desistiu' | 'adiar' | 'comprado', price?: number) => void;
  toggleWishlistPrivate: (id: string) => void;
  toggleShoppingItemEssential: (id: string) => void;
  contributeCofrinho: (amount: number, source?: 'guardado' | 'desistiu' | 'manual') => void;
  /** "Já se pagou?": registra a meta mensal de guardar (pague-se primeiro). Sem efeito se já guardou neste mês. */
  markSavingPaid: () => void;
  /** "Jogar no cofrinho": move o valor de um desejo desistido para o cofrinho (só uma vez por item). */
  moveWishlistToCofrinho: (id: string) => void;
  /** P2-11 — guia de primeira vez: "Pular" (nunca mais aparece). */
  dismissGuide: () => void;
  /** P2-11 — guia de primeira vez: marcar como concluído (3/3 feitos). */
  markGuideDone: () => void;
  /** Pareamento dos dois celulares (código de uso único). */
  pairing: PairingState;
  createPairing: (person: PersonId) => Promise<{ ok: boolean; error?: string }>;
  joinPairing: (code: string, person: PersonId) => Promise<{ ok: boolean; error?: string }>;
  rotatePairingCode: () => Promise<{ ok: boolean; error?: string }>;
  unpair: () => void;
  syncNow: () => Promise<void>;
  enablePush: () => Promise<{ ok: boolean; error?: string }>;
}

const Ctx = createContext<Store | null>(null);

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore fora do StoreProvider');
  return s;
}

/** Envia uma linha para o Supabase (best-effort, não bloqueia o uso local). */
async function pushRow(table: string, row: Record<string, unknown>): Promise<void> {
  if (!supabase) return;
  try {
    await supabase.from(table).upsert(row);
  } catch { /* best-effort: o dado local continua valendo */ }
}

/** Apaga uma linha no Supabase (best-effort). Sem isto, apagar no
 *  aparelho não apagava no servidor e o item "ressuscitava" no
 *  próximo load — ver P2-12. Só chamar para item compartilhado. */
async function deleteRow(table: string, id: string): Promise<void> {
  if (!supabase) return;
  try {
    await supabase.from(table).delete().eq('id', id);
  } catch { /* best-effort */ }
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AppState>(() => seedState());
  const [hydrated, setHydrated] = useState(false);
  const [synced, setSynced] = useState(false);
  const stateRef = useRef(state);
  stateRef.current = state;

  // ——— Auth do domicílio (P2-12) ———
  const [auth, setAuth] = useState<AuthState>(() => (isSupabaseConfigured ? SIGNED_OUT_AUTH : OFF_AUTH));
  /** Domicílio resolvido, lido pelos callbacks de sync (o `auth` do
   *  render pode estar desatualizado dentro de um callback antigo). */
  const householdRef = useRef<string | null>(null);
  householdRef.current = auth.householdId;
  /** Id do run adotado do servidor (o outro celular manda nele). null =
   *  run próprio ou nenhum run — o local manda e o servidor é espelho. */
  const adoptedRunIdRef = useRef<string | null>(null);
  /** Último run empurrado ao servidor (id + JSON), contra re-push. */
  const bastaoPushedRef = useRef<{ runId: string | null; json: string | null }>({ runId: null, json: null });
  const authSeq = useRef(0);

  /** Lê a sessão e resolve domicílio+pessoa. Chamadas sobrepostas se
   *  ignoram pela ordem (só a mais recente vale). */
  const refreshAuth = useCallback(async () => {
    if (!supabase) {
      setAuth(OFF_AUTH);
      return;
    }
    const seq = ++authSeq.current;
    try {
      const { data } = await supabase.auth.getSession();
      const user = data.session?.user ?? null;
      if (!user?.id || !user.email) {
        if (seq === authSeq.current) setAuth(SIGNED_OUT_AUTH);
        return;
      }
      const membership = await fetchHouseholdMembership(supabase, user.id);
      if (seq !== authSeq.current) return;
      setAuth(membership
        ? { status: 'signed-in', email: user.email, person: membership.person, householdId: membership.householdId }
        : { status: 'no-household', email: user.email, person: null, householdId: null });
    } catch {
      if (seq === authSeq.current) setAuth(SIGNED_OUT_AUTH);
    }
  }, []);

  // Sessão restaurada na abertura + mudanças de sessão (login/logout
  // em outra tela, token renovado). Sem Supabase, fica 'off' e nada
  // disto roda.
  useEffect(() => {
    if (!supabase) return;
    void refreshAuth();
    const { data: listener } = supabase.auth.onAuthStateChange(() => {
      void refreshAuth();
    });
    return () => {
      listener.subscription.unsubscribe();
    };
  }, [refreshAuth]);

  const signIn = useCallback(async (email: string, password: string) => {
    if (!supabase) return { ok: false, error: 'Sincronização desligada neste aparelho.' };
    if (!isValidEmail(email)) return { ok: false, error: 'Confira o e-mail digitado.' };
    if (!password) return { ok: false, error: 'Digite a senha.' };
    try {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) return { ok: false, error: friendlyAuthError(error) };
      await refreshAuth();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: friendlyAuthError(err) };
    }
  }, [refreshAuth]);

  const signUp = useCallback(async (email: string, password: string) => {
    if (!supabase) return { ok: false, error: 'Sincronização desligada neste aparelho.' };
    if (!isValidEmail(email)) return { ok: false, error: 'Confira o e-mail digitado.' };
    if (password.length < 6) return { ok: false, error: 'A senha precisa ter pelo menos 6 caracteres.' };
    try {
      const { data, error } = await supabase.auth.signUp({ email: email.trim(), password });
      if (error) return { ok: false, error: friendlyAuthError(error) };
      // Com confirmação de e-mail ligada (padrão), não há sessão ainda:
      // a conta existe, mas o login só vale depois de confirmar.
      if (!data.session) return { ok: true, needsConfirmation: true };
      await refreshAuth();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: friendlyAuthError(err) };
    }
  }, [refreshAuth]);

  const signOut = useCallback(async () => {
    adoptedRunIdRef.current = null;
    bastaoPushedRef.current = { runId: null, json: null };
    try {
      await supabase?.auth.signOut();
    } catch { /* sair localmente já basta */ }
    setAuth(SIGNED_OUT_AUTH);
    setSynced(false);
  }, []);

  // Carrega do aparelho; depois, se houver Supabase, tenta o servidor.
  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        let savedRun: ChoreRun | null = null;
        if (raw) {
          const parsed = JSON.parse(raw) as AppState;
          savedRun = parsed?.activeRun ?? null;
          if (parsed && Array.isArray(parsed.tasks)) {
            // Mescla os padrões novos (ex.: savingGoal do "Já se pagou?")
            // por cima do estado salvo, para aparelhos com dados antigos
            // não quebrarem ao abrir Configurações.
            const seed = seedState();
            // Migração P0-2: dado antigo sem `owner` vira 'ambos'; privado sem
            // dono herda o `owner` quando é uma pessoa; nada vira "Só meu"
            // por acidente (ver src/lib/privacy.ts).
            const merged = migrateStoredState({
              ...seed,
              ...parsed,
              conscious: {
                ...seed.conscious,
                ...(parsed.conscious ?? {}),
                cofrinho: { ...seed.conscious.cofrinho, ...(parsed.conscious?.cofrinho ?? {}) },
                savingGoal: { ...seed.conscious.savingGoal, ...(parsed.conscious?.savingGoal ?? {}) },
              },
            });
            // P2-11: o `...seed` acima traz `guide: pending` mesmo quando
            // o estado salvo é de antes do guia — o `??` da migração não
            // veria a ausência. Quem já usava o app e tem dados de
            // verdade não precisa do guia: conclui em silêncio. Estado
            // novo (só o exemplo do seed) continua com o guia pendente.
            const hadGuideField = (parsed as { guide?: unknown }).guide !== undefined;
            setState(hadGuideField ? merged : {
              ...merged,
              guide: hasUserData(merged) ? { status: 'done' as const } : merged.guide,
            });
          }
        }
        // Sem run ativo salvo, nenhuma notificação `bastao:*` deveria
        // estar pendente: limpa órfãs de um run encerrado com o app
        // morto (senão o toque/chamado de um run antigo dispara depois).
        if (!savedRun) {
          await cancelStaleBastaoNotifications(null).catch((err: unknown) => {
            console.warn('[bastao] falha ao limpar notificações órfãs na abertura', err);
          });
        }
      } catch { /* usa o seed */ }
      setHydrated(true);
    })();
  }, []);

  // ——— Sync com o servidor (P2-12): só com login + domicílio ———
  // O load inicial e o Realtime de tarefas moravam no efeito de
  // abertura e usavam a constante HOUSEHOLD_ID (que nem UUID era) sem
  // sessão — o RLS bloqueava tudo. Agora rodam quando o auth resolve:
  // sem login, nada é buscado e o app fica local.
  useEffect(() => {
    if (!supabase || auth.status !== 'signed-in' || !auth.householdId) return;
    const sb = supabase;
    const hh = auth.householdId;
    let cancelled = false;

    // Sincronização v1: lê compartilhados + privados do perfil atual.
    // A consulta NÃO filtra por `owner`/perfil aqui de propósito: o
    // perfil é um seletor local e o estado guarda o domicílio inteiro
    // (trocar de perfil não pode apagar as tarefas do outro do
    // AsyncStorage). Quem decide o que cada perfil vê é o `visible`
    // (filtro do cliente); no servidor, o RLS da migration 0005 só
    // devolve linhas do responsável ou de 'ambos' para o usuário
    // autenticado — o filtro do cliente é a 2ª camada.
    // P2-12: o servidor NUNCA substitui o estado local — mergeTasks
    // faz união por id (servidor vence no conflito; o que só existe
    // aqui continua). `synced` marca o fetch bem-sucedido mesmo com
    // zero linhas: domicílio sem tarefas no servidor também está
    // sincronizado (antes, ficava "sincronizando…" para sempre).
    const reloadTasks = () => {
      void sb.from('tasks').select('*').eq('household_id', hh).then(({ data: d, error: e }) => {
        if (cancelled || e || !d) return;
        setState((prev) => {
          // P1-7 (b): o servidor pode trazer tarefas-hábito antigas —
          // a mesma migração do carregamento local vale aqui.
          const migrated = migrateHabitTasks({ ...prev, tasks: mergeTasks(prev.tasks, d.map((r: Record<string, unknown>) => taskFromRow(r))) }, todayISO());
          return { ...prev, tasks: migrated.tasks, habitLogs: migrated.habitLogs };
        });
        setSynced(true);
      });
    };

    // Bastão vindo do servidor: adota o run do outro celular quando
    // não há run local; atualiza o run ADOTADO quando o outro mexe
    // nele; limpa o adotado quando o outro o encerra (a linha some do
    // servidor). Run próprio nunca é sobrescrito pelo servidor.
    const refreshBastao = async () => {
      const serverRun = await fetchLatestActiveRun(hh);
      if (cancelled) return;
      const local = stateRef.current.activeRun;
      if (!local) {
        if (serverRun) {
          adoptedRunIdRef.current = serverRun.id;
          setState((prev) => (prev.activeRun ? prev : { ...prev, activeRun: serverRun }));
        }
        return;
      }
      if (adoptedRunIdRef.current !== local.id) return; // run próprio: o local manda
      if (!serverRun || serverRun.id !== local.id) {
        adoptedRunIdRef.current = null;
        for (let i = 0; i < local.steps.length; i++) {
          await cancelStepNotifications(local.id, i).catch(() => undefined);
        }
        setState((prev) => (prev.activeRun?.id === local.id ? { ...prev, activeRun: null } : prev));
        return;
      }
      if (JSON.stringify(serverRun) !== JSON.stringify(local)) {
        setState((prev) => (prev.activeRun?.id === local.id ? { ...prev, activeRun: serverRun } : prev));
      }
    };

    reloadTasks();
    void refreshBastao();
    const channel = sb
      .channel(`household-${hh}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks', filter: `household_id=eq.${hh}` }, reloadTasks)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chore_runs', filter: `household_id=eq.${hh}` }, () => { void refreshBastao(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chore_step_runs' }, () => { void refreshBastao(); })
      .subscribe();
    return () => {
      cancelled = true;
      void sb.removeChannel(channel);
    };
  }, [auth]);

  // Token push (P2-12, item c): só depois do login, com o `person` do
  // vínculo (o RLS 0006 exige person = my_person) — e o próprio
  // registerPushToken já retorna sem registrar quando não há projectId
  // EAS real. Uma vez por sessão/domicílio.
  const pushTokenKeyRef = useRef('');
  useEffect(() => {
    if (auth.status !== 'signed-in' || !auth.householdId || !auth.person) return;
    const key = `${auth.householdId}:${auth.person}`;
    if (pushTokenKeyRef.current === key) return;
    pushTokenKeyRef.current = key;
    void registerPushToken(auth.person, auth.householdId).catch(() => undefined);
  }, [auth]);

  // Espelho do run ativo no servidor (P2-12, item b): cada mudança no
  // activeRun sobe (só etapas não privadas — ver bastao-sync.ts). Sem
  // login/domicílio, o ref zera sem apagar nada no servidor: o run do
  // outro celular continua lá para quem está logado.
  useEffect(() => {
    if (!hydrated) return;
    if (auth.status !== 'signed-in' || !auth.householdId) {
      bastaoPushedRef.current = { runId: null, json: null };
      return;
    }
    const householdId = auth.householdId;
    const run = state.activeRun;
    void (async () => {
      if (!run) {
        const lastId = bastaoPushedRef.current.runId;
        if (lastId) {
          bastaoPushedRef.current = { runId: null, json: null };
          await deleteBastaoRun(lastId);
        }
        return;
      }
      const json = JSON.stringify(run);
      if (bastaoPushedRef.current.runId === run.id && bastaoPushedRef.current.json === json) return;
      if (await pushBastaoRun(run, householdId)) {
        bastaoPushedRef.current = { runId: run.id, json };
      }
    })();
  }, [state.activeRun, hydrated, auth]);

  // ——— Sincronização por pareamento (22/12/2026) ———
  // Código de uso único + token por aparelho (Edge Function
  // planner-sync). Só o documento compartilhado sai do aparelho
  // (pairing-sync.ts); Só meu/saúde/notas nunca. Polling de 15s com o
  // app aberto + push imediato (debounce) a cada mudança local.
  const [pairing, setPairing] = useState<PairingState>({
    session: null, code: null, status: 'off', lastSyncAt: null, error: null,
  });
  const pairingRef = useRef(pairing);
  pairingRef.current = pairing;
  const lastSyncedDocRef = useRef<SharedDoc | null>(null);
  const lastContentKeyRef = useRef<string | null>(null);
  const syncingRef = useRef(false);
  const pairingLoadedRef = useRef(false);

  const persistPairing = useCallback((session: PairingSession | null) => {
    if (!session) {
      void AsyncStorage.removeItem(PAIRING_KEY).catch(() => undefined);
      return;
    }
    void AsyncStorage.setItem(PAIRING_KEY, JSON.stringify({
      ...session, lastDoc: lastSyncedDocRef.current,
    })).catch(() => undefined);
  }, []);

  const markSynced = useCallback((session: PairingSession, doc: SharedDoc) => {
    lastSyncedDocRef.current = doc;
    lastContentKeyRef.current = sharedDocContentKey(doc);
    const next = { ...session };
    setPairing((prev) => ({
      ...prev, session: next, status: 'synced' as const,
      lastSyncAt: new Date().toISOString(), error: null,
    }));
    persistPairing(next);
    setSynced(true);
  }, [persistPairing]);

  /** Reconcilia documento remoto com o estado local e empurra a
   *  mescla se ela tiver algo que o servidor ainda não tem. */
  const reconcile = useCallback(async (
    session: PairingSession,
    remoteDoc: SharedDoc | null,
    remoteRev: number,
  ): Promise<void> => {
    const localDoc = buildSharedDoc(stateRef.current, lastSyncedDocRef.current);
    const merged = remoteDoc ? mergeSharedDocs(localDoc, remoteDoc) : localDoc;
    if (sharedDocContentKey(merged) !== sharedDocContentKey(localDoc)) {
      setState((prev) => applySharedDoc(prev, merged));
    }
    if (remoteDoc && sharedDocContentKey(merged) === sharedDocContentKey(remoteDoc)) {
      markSynced({ ...session, rev: remoteRev }, remoteDoc);
      return;
    }
    const pushed = await syncWithServer(session.token, remoteRev, merged);
    if (pushed.ok && !pushed.conflict) {
      markSynced({ ...session, rev: pushed.rev }, merged);
      return;
    }
    if (pushed.ok && pushed.conflict) {
      // Outro aparelho empurrou no meio: espera com jitter e mescla de novo.
      await new Promise((r) => setTimeout(r, 300 + Math.random() * 600));
      const retryLocal = buildSharedDoc(stateRef.current, lastSyncedDocRef.current);
      const retryMerged = pushed.doc ? mergeSharedDocs(retryLocal, pushed.doc) : retryLocal;
      setState((prev) => applySharedDoc(prev, retryMerged));
      const retry = await syncWithServer(session.token, pushed.rev, retryMerged);
      if (retry.ok && !retry.conflict) {
        markSynced({ ...session, rev: retry.rev }, retryMerged);
        return;
      }
    }
    setPairing((prev) => ({
      ...prev, status: 'error' as const,
      error: pushed.ok ? 'Conflito de sincronização — tente de novo.' : pushed.error,
    }));
  }, [markSynced]);

  const syncNow = useCallback(async () => {
    const session = pairingRef.current.session;
    if (!session || syncingRef.current) return;
    syncingRef.current = true;
    setPairing((prev) => (prev.status === 'synced' ? prev : { ...prev, status: 'syncing' as const }));
    try {
      const localDoc = buildSharedDoc(stateRef.current, lastSyncedDocRef.current);
      const dirty = sharedDocContentKey(localDoc) !== lastContentKeyRef.current;
      if (dirty) {
        const pushed = await syncWithServer(session.token, session.rev, localDoc);
        if (pushed.ok && !pushed.conflict) {
          markSynced({ ...session, rev: pushed.rev }, localDoc);
          return;
        }
        if (pushed.ok && pushed.conflict) {
          await reconcile(session, pushed.doc, pushed.rev);
          return;
        }
        setPairing((prev) => ({ ...prev, status: 'error' as const, error: pushed.ok ? 'Conflito de sincronização.' : pushed.error }));
        return;
      }
      const pulled = await syncWithServer(session.token, session.rev, null);
      if (!pulled.ok) {
        setPairing((prev) => ({ ...prev, status: 'error' as const, error: pulled.error }));
        return;
      }
      if (pulled.rev === session.rev && pulled.doc) {
        markSynced(session, pulled.doc);
        return;
      }
      await reconcile(session, pulled.doc, pulled.rev);
    } finally {
      syncingRef.current = false;
    }
  }, [markSynced, reconcile]);

  // Restaura o pareamento salvo e sincroniza na abertura.
  useEffect(() => {
    if (!hydrated || pairingLoadedRef.current) return;
    pairingLoadedRef.current = true;
    void (async () => {
      try {
        const raw = await AsyncStorage.getItem(PAIRING_KEY);
        if (!raw) return;
        const saved = JSON.parse(raw) as PairingSession & { lastDoc?: SharedDoc | null };
        if (!saved.token || (saved.person !== 'marcos' && saved.person !== 'rhayanne')) return;
        lastSyncedDocRef.current = saved.lastDoc ?? null;
        lastContentKeyRef.current = saved.lastDoc ? sharedDocContentKey(saved.lastDoc) : null;
        const session: PairingSession = {
          token: saved.token, person: saved.person,
          householdId: saved.householdId, rev: saved.rev ?? 0,
        };
        setPairing({ session, code: null, status: 'syncing', lastSyncAt: null, error: null });
        pairingRef.current = { session, code: null, status: 'syncing', lastSyncAt: null, error: null };
        void syncNow();
      } catch { /* pareamento corrompido: segue local */ }
    })();
  }, [hydrated, syncNow]);

  // Polling com o app aberto (15s) — auditoria externa pediu não
  // usar 5s para não estourar a cota gratuita do Supabase.
  useEffect(() => {
    if (!pairing.session) return;
    const timer = setInterval(() => { void syncNow(); }, 15_000);
    return () => clearInterval(timer);
  }, [pairing.session, syncNow]);

  // Push imediato (debounce 1,2s) quando o conteúdo compartilhado muda.
  useEffect(() => {
    if (!hydrated || !pairing.session) return;
    const timer = setTimeout(() => {
      const localDoc = buildSharedDoc(stateRef.current, lastSyncedDocRef.current);
      if (sharedDocContentKey(localDoc) !== lastContentKeyRef.current) void syncNow();
    }, 1_200);
    return () => clearTimeout(timer);
  }, [state, hydrated, pairing.session, syncNow]);

  const createPairingAction = useCallback(async (person: PersonId) => {
    const result = await createPairing(person);
    if (!result.ok) return { ok: false, error: result.error };
    lastSyncedDocRef.current = null;
    lastContentKeyRef.current = null;
    setState((prev) => ({ ...prev, currentPerson: person }));
    setPairing({ session: result.session, code: result.code, status: 'syncing', lastSyncAt: null, error: null });
    pairingRef.current = { session: result.session, code: result.code, status: 'syncing', lastSyncAt: null, error: null };
    persistPairing(result.session);
    await reconcile(result.session, null, 0);
    return { ok: true };
  }, [persistPairing, reconcile]);

  const joinPairingAction = useCallback(async (code: string, person: PersonId) => {
    const result = await joinPairing(code, person);
    if (!result.ok) return { ok: false, error: result.error };
    lastSyncedDocRef.current = null;
    lastContentKeyRef.current = null;
    setState((prev) => ({ ...prev, currentPerson: person }));
    setPairing({ session: result.session, code: null, status: 'syncing', lastSyncAt: null, error: null });
    pairingRef.current = { session: result.session, code: null, status: 'syncing', lastSyncAt: null, error: null };
    persistPairing(result.session);
    await reconcile(result.session, result.doc, result.session.rev);
    return { ok: true };
  }, [persistPairing, reconcile]);

  const rotatePairingCodeAction = useCallback(async () => {
    const session = pairingRef.current.session;
    if (!session) return { ok: false, error: 'Este aparelho ainda não está pareado.' };
    const result = await rotatePairingCode(session.token);
    if (!result.ok) return { ok: false, error: result.error };
    setPairing((prev) => ({ ...prev, code: result.code }));
    return { ok: true };
  }, []);

  const unpairAction = useCallback(() => {
    lastSyncedDocRef.current = null;
    lastContentKeyRef.current = null;
    setPairing({ session: null, code: null, status: 'off', lastSyncAt: null, error: null });
    persistPairing(null);
    setSynced(false);
  }, [persistPairing]);

  const enablePushAction = useCallback(async () => {
    const session = pairingRef.current.session;
    if (!session) return { ok: false, error: 'Pareie os dois celulares primeiro.' };
    return enableWebPush(session.token);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state)).catch(() => undefined);
  }, [state, hydrated]);

  // Vigilância do timer: a cada segundo verifica se a etapa ativa venceu.
  // O alarme REAL com o app fechado é a notificação local (notifications.ts).
  useEffect(() => {
    if (!hydrated) return;
    const timer = setInterval(() => {
      const run = stateRef.current.activeRun;
      if (!run) return;
      const step = run.steps.find((s) => s.status === 'running');
      if (!step || !step.endsAt) return;
      if (Date.now() >= new Date(step.endsAt).getTime()) {
        setState((prev) => {
          if (!prev.activeRun) return prev;
          return {
            ...prev,
            activeRun: {
              ...prev.activeRun,
              steps: prev.activeRun.steps.map((s) =>
                s.id === step.id ? { ...s, status: 'ringing' as const } : s,
              ),
            },
          };
        });
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [hydrated]);

  const patch = useCallback((fn: (prev: AppState) => AppState) => setState((prev) => fn(prev)), []);

  const scheduleFor = useCallback(async (run: ChoreRun, stepIndex: number, startsAt: Date, durationMin: number, holderOverride?: PersonId) => {
    const step = run.steps[stepIndex];
    if (!step) return;
    const ok = await requestNotificationPermission().catch(() => false);
    if (!ok) return;
    // O responsável pode ter mudado depois do `run` capturado (ex.:
    // "Assumir"): quem recebe o toque/chamado é o responsável atual.
    const holder = holderOverride ?? step.holder;
    const sched = scheduleForStep({ runId: run.id, stepIndex, startsAt, durationMin, urgent: run.urgent });
    await scheduleStepNotifications({
      runId: run.id, stepIndex, stepTitle: step.title, holder,
      holderName: PEOPLE[holder].name, otherName: PEOPLE[otherPerson(holder)].name,
      ringAt: sched.ringAt, handoffAt: sched.handoffAt, urgent: run.urgent,
      isPrivate: step.isPrivate ?? false,
    }).catch((err: unknown) => {
      console.warn('[bastao] falha ao agendar notificações da etapa', run.id, stepIndex, err);
    });
  }, []);

  const startingRef = useRef(false);

  const startChoreRun = useCallback(async (templateId: string, urgent: boolean) => {
    // Trava contra toque duplo em Iniciar/Urgente: o `patch` só reflete
    // em `stateRef` depois do re-render, então dois toques rápidos
    // criavam dois runs — o segundo escondia o primeiro no estado, mas
    // os dois pares de notificações ficavam agendados no sistema.
    if (startingRef.current) return;
    const tpl = stateRef.current.templates.find((t) => t.id === templateId);
    if (!tpl || tpl.steps.length === 0 || stateRef.current.activeRun) return;
    startingRef.current = true;
    try {
      // Sem run ativo, nenhuma notificação `bastao:*` deveria existir:
      // limpa órfãs de um run duplicado ou encerrado com o app morto.
      await cancelStaleBastaoNotifications(null).catch((err: unknown) => {
        console.warn('[bastao] falha ao limpar notificações órfãs', err);
      });
      const now = new Date();
      const holder = stateRef.current.currentPerson;
      const run: ChoreRun = {
        id: uid(), templateId: tpl.id, templateName: tpl.name,
        startedAt: now.toISOString(), urgent, cancelled: false,
        steps: tpl.steps.map((s, i) => ({
          id: uid(), templateStepId: s.id, title: s.title,
          status: i === 0 ? 'running' as const : 'waiting' as const,
          holder, handoffs: 0,
          endsAt: i === 0 ? new Date(now.getTime() + s.durationMin * 60_000).toISOString() : undefined,
          isPrivate: s.isPrivate ?? false,
        })),
      };
      patch((prev) => ({ ...prev, activeRun: run }));
      await scheduleFor(run, 0, now, tpl.steps[0].durationMin);
    } finally {
      startingRef.current = false;
    }
  }, [patch, scheduleFor]);

  const completeCurrentStep = useCallback(async () => {
    const run = stateRef.current.activeRun;
    const step = currentStep(run);
    if (!run || !step) return;
    const stepIndex = run.steps.indexOf(step);
    const doneAt = new Date();
    const tpl = stateRef.current.templates.find((t) => t.id === run.templateId);
    const nextTplStep = tpl?.steps[stepIndex + 1];
    await cancelStepNotifications(run.id, stepIndex).catch((err: unknown) => {
      console.warn('[bastao] falha ao cancelar notificações da etapa concluída', run.id, stepIndex, err);
    });
    const entry: ChoreHistoryEntry = { id: uid(), date: todayISO(), title: step.title, doneBy: step.holder, handoffs: step.handoffs };
    patch((prev) => {
      if (!prev.activeRun) return prev;
      const steps = prev.activeRun.steps.map((s) =>
        s.id === step.id ? { ...s, status: 'done' as const, doneBy: s.holder, doneAt: doneAt.toISOString() } : s,
      );
      if (nextTplStep) {
        const next = steps[stepIndex + 1];
        if (next) {
          const startsAt = nextStepStartsAt(doneAt, nextTplStep.waitAfterPreviousMin);
          const schedule = scheduleForStep({ runId: run.id, stepIndex: stepIndex + 1, startsAt, durationMin: nextTplStep.durationMin, urgent: run.urgent });
          steps[stepIndex + 1] = {
            ...next,
            status: nextTplStep.waitAfterPreviousMin > 0 ? 'waiting' as const : 'running' as const,
            endsAt: schedule.ringAt.toISOString(),
          };
          if (nextTplStep.waitAfterPreviousMin === 0) {
            void scheduleFor({ ...run, steps }, stepIndex + 1, startsAt, nextTplStep.durationMin);
          }
        }
      }
      const allDone = steps.every((s) => s.status === 'done');
      return { ...prev, history: [entry, ...prev.history], activeRun: allDone ? null : { ...prev.activeRun, steps } };
    });
  }, [patch, scheduleFor]);

  const pauseCurrentStep = useCallback(async () => {
    const run = stateRef.current.activeRun;
    const step = currentStep(run);
    if (!run || !step || step.status !== 'running' || !step.endsAt) return;
    const remaining = Math.max(0, new Date(step.endsAt).getTime() - Date.now());
    await cancelStepNotifications(run.id, run.steps.indexOf(step)).catch((err: unknown) => {
      console.warn('[bastao] falha ao cancelar notificações da etapa pausada', run.id, err);
    });
    patch((prev) => prev.activeRun ? {
      ...prev,
      activeRun: { ...prev.activeRun, steps: prev.activeRun.steps.map((s) => s.id === step.id ? { ...s, status: 'paused' as const, remainingMs: remaining, endsAt: undefined } : s) },
    } : prev);
  }, [patch]);

  const resumeCurrentStep = useCallback(async () => {
    const run = stateRef.current.activeRun;
    const step = currentStep(run);
    if (!run || !step || step.status !== 'paused') return;
    const remainingMs = step.remainingMs ?? 0;
    const endsAt = new Date(Date.now() + remainingMs);
    const stepIndex = run.steps.indexOf(step);
    patch((prev) => prev.activeRun ? {
      ...prev,
      activeRun: { ...prev.activeRun, steps: prev.activeRun.steps.map((s) => s.id === step.id ? { ...s, status: 'running' as const, endsAt: endsAt.toISOString(), remainingMs: undefined } : s) },
    } : prev);
    await scheduleFor(run, stepIndex, new Date(), remainingMs / 60_000);
  }, [patch, scheduleFor]);

  const assumeCurrentStep = useCallback(async () => {
    const run = stateRef.current.activeRun;
    const step = currentStep(run);
    if (!run || !step) return;
    const stepIndex = run.steps.indexOf(step);
    const tpl = stateRef.current.templates.find((t) => t.id === run.templateId);
    const tplStep = tpl?.steps[stepIndex];
    if (!tplStep) return;
    const me = stateRef.current.currentPerson;
    const now = new Date();
    const endsAt = new Date(now.getTime() + tplStep.durationMin * 60_000);
    patch((prev) => prev.activeRun ? {
      ...prev,
      activeRun: { ...prev.activeRun, steps: prev.activeRun.steps.map((s) => s.id === step.id ? { ...s, holder: me, handoffs: s.handoffs + 1, status: 'running' as const, endsAt: endsAt.toISOString(), remainingMs: undefined } : s) },
    } : prev);
    // O `run` capturado ainda tem o responsável antigo: o toque e o
    // chamado precisam nomear quem assumiu agora, não quem tinha antes.
    await scheduleFor(run, stepIndex, now, tplStep.durationMin, me);
  }, [patch, scheduleFor]);

  const passCurrentStep = useCallback(async () => {
    const run = stateRef.current.activeRun;
    const step = currentStep(run);
    if (!run || !step) return;
    const stepIndex = run.steps.indexOf(step);
    const me = stateRef.current.currentPerson;
    // "Passar" mantém a contagem, mas o responsável muda: o toque e o
    // chamado agendados ainda nomeavam o responsável antigo. Reagenda
    // com os mesmos horários e o novo responsável — sem reagendar um
    // toque que já disparou.
    const times = passRescheduleTimes({
      status: step.status, endsAt: step.endsAt, remainingMs: step.remainingMs,
      urgent: run.urgent, now: new Date(),
    });
    patch((prev) => prev.activeRun ? {
      ...prev,
      activeRun: { ...prev.activeRun, steps: prev.activeRun.steps.map((s) => s.id === step.id ? { ...s, holder: me, handoffs: s.handoffs + 1 } : s) },
    } : prev);
    const ok = await requestNotificationPermission().catch(() => false);
    if (!ok) return;
    await scheduleStepNotifications({
      runId: run.id, stepIndex, stepTitle: step.title, holder: me,
      holderName: PEOPLE[me].name, otherName: PEOPLE[otherPerson(me)].name,
      ringAt: times.ringAt, handoffAt: times.handoffAt, urgent: run.urgent,
      isPrivate: step.isPrivate ?? false,
    }).catch((err: unknown) => {
      console.warn('[bastao] falha ao reagendar notificações ao passar o bastão', run.id, stepIndex, err);
    });
  }, [patch]);

  const cancelChoreRun = useCallback(async () => {
    const run = stateRef.current.activeRun;
    if (run) {
      for (let i = 0; i < run.steps.length; i++) {
        await cancelStepNotifications(run.id, i).catch((err: unknown) => {
          console.warn('[bastao] falha ao cancelar notificações do run cancelado', run.id, i, err);
        });
      }
    }
    patch((prev) => ({ ...prev, activeRun: null }));
  }, [patch]);

  const startWaitingStepNow = useCallback(async () => {
    const run = stateRef.current.activeRun;
    if (!run) return;
    const idx = run.steps.findIndex((s) => s.status === 'waiting');
    if (idx < 0) return;
    const tpl = stateRef.current.templates.find((t) => t.id === run.templateId);
    const tplStep = tpl?.steps[idx];
    if (!tplStep) return;
    const now = new Date();
    const endsAt = new Date(now.getTime() + tplStep.durationMin * 60_000);
    patch((prev) => prev.activeRun ? {
      ...prev,
      activeRun: { ...prev.activeRun, steps: prev.activeRun.steps.map((s, i) => i === idx ? { ...s, status: 'running' as const, endsAt: endsAt.toISOString() } : s) },
    } : prev);
    await scheduleFor(run, idx, now, tplStep.durationMin);
  }, [patch, scheduleFor]);

  // ——— Compras ———
  const addShoppingItem = useCallback((name: string, qty: number | undefined, unit: Unit | undefined, listId?: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const resolvedList = listId ?? categorizeLocal(trimmed) ?? 'mercado';
    const item: ShoppingItem = {
      id: uid(), listId: resolvedList, name: trimmed, qty, unit,
      bought: false, month: currentMonth(), createdAt: new Date().toISOString(),
    };
    patch((prev) => ({ ...prev, shoppingItems: [item, ...prev.shoppingItems] }));
    const hh = householdRef.current;
    if (hh) void pushRow('shopping_items', {
      id: item.id, household_id: hh, list_id: item.listId, name: item.name,
      qty: item.qty ?? null, unit: item.unit ?? null, bought: false, month: item.month,
    });
  }, [patch]);

  const toggleShoppingItem = useCallback((id: string, price?: number, store?: string) => {
    const item = stateRef.current.shoppingItems.find((i) => i.id === id);
    if (!item) return;
    const bought = !item.bought;
    const rec: PurchaseRecord | null = bought ? {
      id: uid(), itemName: item.name, listId: item.listId, qty: item.qty, unit: item.unit,
      price: price ?? item.price, store: store ?? item.store, date: todayISO(),
      essential: item.essential,
    } : null;
    patch((prev) => {
      let pantry: PantryItem[] = prev.pantry;
      let purchases = prev.purchases;
      if (rec) {
        purchases = [rec, ...prev.purchases];
        // O ciclo é recalculado do histórico real dentro de
        // updatePantryOnPurchase — com 1 compra, fica null (sem ritmo
        // inventado); a estimativa só aparece a partir da 2ª compra.
        pantry = updatePantryOnPurchase(prev.pantry, rec, purchases);
      }
      return {
        ...prev,
        purchases,
        pantry,
        shoppingItems: prev.shoppingItems.map((i) => i.id === id ? {
          ...i, bought, boughtAt: bought ? todayISO() : undefined,
          price: price ?? i.price, store: store ?? i.store, updatedAt: new Date().toISOString(),
        } : i),
      };
    });
    const hh = householdRef.current;
    if (hh) void pushRow('shopping_items', {
      id: item.id, household_id: hh, list_id: item.listId, name: item.name,
      qty: item.qty ?? null, unit: item.unit ?? null, bought, month: item.month,
      price: price ?? item.price ?? null, store: store ?? item.store ?? null,
      bought_at: bought ? todayISO() : null,
    });
  }, [patch]);

  const visible = useMemo<AppState>(() => {
    const me = state.currentPerson;
    // P0-2: `owner` ("Para quem é?") decide quem vê. 'ambos' aparece para
    // os dois; 'marcos'/'rhayanne' só para um; "Só meu" só para o dono
    // (e vence sobre o `owner`). Contas ficam fora: `payer` é quem paga,
    // não quem vê — as contas do mês são do casal. Desejos não têm `owner`,
    // só a regra de "Só meu".
    const habits = filterVisible(state.habits, me);
    const visibleHabitIds = new Set(habits.map((h) => h.id));
    return {
      ...state,
      tasks: filterVisible(state.tasks, me),
      events: filterVisible(state.events, me),
      habits,
      // Registros de um hábito escondido não vazam por agregação.
      habitLogs: state.habitLogs.filter((l) => visibleHabitIds.has(l.habitId)),
      goals: filterVisible(state.goals, me),
      bills: filterVisible(state.bills, me),
      // Saúde e notas: só do perfil atual, sempre.
      healthLogs: state.healthLogs.filter((h) => h.person === me),
      notes: state.notes.filter((n) => n.person === me),
      // Desejos: compartilhados por padrão; "Só meu" nunca aparece para o outro.
      wishlist: filterVisible(state.wishlist, me),
    };
  }, [state]);

  const value: Store = useMemo(() => ({
    state, visible, synced, hydrated,
    auth, signIn, signUp, signOut,
    setPerson: (p) => patch((prev) => ({ ...prev, currentPerson: p })),
    addTask: (title, owner, isPrivate) => {
      const me = stateRef.current.currentPerson;
      // "Só meu" força o assignee para quem cria (ver privacy.ts): um item
      // privado nunca nasce com o `owner` do outro parceiro.
      const effective = effectiveOwner(owner, Boolean(isPrivate), me);
      const task: Task = {
        id: uid(), title, owner: effective, done: false, priority: 'media', createdAt: new Date().toISOString(),
        isPrivate: Boolean(isPrivate), privateOwner: effectivePrivateOwner(owner, Boolean(isPrivate), me),
      };
      patch((prev) => ({ ...prev, tasks: [task, ...prev.tasks] }));
      // P2-12: "Só meu" NUNCA sai do aparelho — buildTaskRow devolve
      // null para item privado (antes, a linha privada subia com
      // is_private/private_owner e só o RLS a escondia do outro).
      const row = householdRef.current ? buildTaskRow(task, householdRef.current) : null;
      if (row) void pushRow('tasks', row);
    },
    toggleTask: (id) => {
      const task = stateRef.current.tasks.find((t) => t.id === id);
      patch((prev) => ({ ...prev, tasks: prev.tasks.map((t) => t.id === id ? { ...t, done: !t.done } : t) }));
      // P2-12: concluir/desmarcar também sincroniza (antes, só a
      // criação subia — o outro celular nunca via a tarefa feita).
      // "Só meu" não sai do aparelho: buildTaskRow devolve null.
      if (task && householdRef.current) {
        const row = buildTaskRow({ ...task, done: !task.done }, householdRef.current);
        if (row) void pushRow('tasks', row);
      }
    },
    deleteTask: (id) => {
      const task = stateRef.current.tasks.find((t) => t.id === id);
      patch((prev) => ({ ...prev, tasks: prev.tasks.filter((t) => t.id !== id) }));
      // P2-12: apagar propaga para o servidor (só se compartilhada);
      // antes, o item apagado "ressuscitava" no próximo load.
      if (task && !task.isPrivate) void deleteRow('tasks', id);
    },
    addEvent: (e) => {
      // P1-9: data inválida nunca vira evento guardado — a tela valida
      // antes, este é o segundo portão (importação/sincronização futura).
      if (!isValidISODate(e.date)) return;
      patch((prev) => ({ ...prev, events: [...prev.events, { ...e, id: uid(), owner: normalizeAssignee(e.owner), isPrivate: Boolean(e.isPrivate), privateOwner: e.isPrivate ? normalizePrivateOwner(e.privateOwner) : undefined }] }));
    },
    deleteEvent: (id) => patch((prev) => ({ ...prev, events: prev.events.filter((e) => e.id !== id) })),
    toggleHabit: (habitId, date) => patch((prev) => {
      const exists = prev.habitLogs.some((l) => l.habitId === habitId && l.date === date);
      return { ...prev, habitLogs: exists ? prev.habitLogs.filter((l) => !(l.habitId === habitId && l.date === date)) : [...prev.habitLogs, { habitId, date }] };
    }),
    addHabit: (name, owner, target, isPrivate) => {
      const me = stateRef.current.currentPerson;
      // Hábito não tem 'ambos': dono inválido cai para quem cria; "Só meu"
      // força o dono para quem cria.
      const effective = isPrivate ? me : normalizeHabitOwner(owner, me);
      patch((prev) => ({ ...prev, habits: [...prev.habits, { id: uid(), name, owner: effective, targetPerWeek: target, color: '#E85D75', isPrivate: Boolean(isPrivate), privateOwner: isPrivate ? me : undefined }] }));
    },
    addGoal: (title, owner) => patch((prev) => ({ ...prev, goals: [...prev.goals, { id: uid(), title, owner: normalizeAssignee(owner), year: 2027, steps: [] }] })),
    toggleGoalStep: (goalId, stepId) => patch((prev) => ({
      ...prev,
      goals: prev.goals.map((g) => g.id === goalId ? { ...g, steps: g.steps.map((s) => s.id === stepId ? { ...s, done: !s.done } : s) } : g),
    })),
    rescheduleGoalStep: (goalId, stepId, newDateISO) => {
      // Data inválida não remarca nada: o passo vencido continua vencido
      // e visível, em vez de ganhar um prazo mentiroso.
      if (!isValidISODate(newDateISO)) return;
      patch((prev) => ({
        ...prev,
        goals: prev.goals.map((g) => g.id === goalId ? { ...g, steps: g.steps.map((s) => s.id === stepId ? { ...s, date: newDateISO } : s) } : g),
      }));
    },
    removeGoalStep: (goalId, stepId) => patch((prev) => ({
      ...prev,
      goals: prev.goals.map((g) => g.id === goalId ? { ...g, steps: g.steps.filter((s) => s.id !== stepId) } : g),
    })),
    addBill: (name, amount, dueDay, payer) => {
      // Conta sem valor não é conta: rejeita na borda (a tela mostra o
      // motivo); nunca cria "Aluguel R$ 0,00".
      if (!name.trim() || !isBillAmountValid(amount)) return;
      patch((prev) => ({ ...prev, bills: [...prev.bills, { id: uid(), name: name.trim(), amount, dueDay, payer, paidMonths: [] }] }));
    },
    toggleBillPaid: (id, month) => patch((prev) => ({
      ...prev,
      bills: prev.bills.map((b) => b.id === id ? { ...b, paidMonths: b.paidMonths.includes(month) ? b.paidMonths.filter((m) => m !== month) : [...b.paidMonths, month] } : b),
    })),
    addHealthLog: (log) => patch((prev) => ({ ...prev, healthLogs: [{ ...log, id: uid(), date: todayISO(), time: nowTime() }, ...prev.healthLogs] })),
    addNote: (title, body) => {
      const me = stateRef.current.currentPerson;
      patch((prev) => ({ ...prev, notes: [{ id: uid(), person: me, title, body, isPrivate: true, createdAt: new Date().toISOString() }, ...prev.notes] }));
    },
    deleteNote: (id) => patch((prev) => ({ ...prev, notes: prev.notes.filter((n) => n.id !== id) })),
    saveTemplate: (t) => patch((prev) => ({
      ...prev,
      templates: prev.templates.some((x) => x.id === t.id) ? prev.templates.map((x) => x.id === t.id ? t : x) : [...prev.templates, t],
    })),
    deleteTemplate: (id) => patch((prev) => ({ ...prev, templates: prev.templates.filter((t) => t.id !== id) })),
    startChoreRun, completeCurrentStep, pauseCurrentStep, resumeCurrentStep,
    assumeCurrentStep, passCurrentStep, cancelChoreRun, startWaitingStepNow,
    exportJSON: () => JSON.stringify(stateRef.current, null, 2),
    importJSON: (json) => {
      try {
        const parsed = JSON.parse(json) as AppState;
        if (!parsed || !Array.isArray(parsed.tasks)) return false;
        // Importação também passa pela migração: JSON externo pode trazer
        // `owner` ausente ou "Só meu" sem dono — nunca vazar por aqui.
        setState(migrateStoredState(parsed));
        return true;
      } catch { return false; }
    },
    weeklyCounts: (() => {
      const weekAgo = new Date();
      weekAgo.setDate(weekAgo.getDate() - 7);
      const counts = { marcos: 0, rhayanne: 0 };
      for (const h of state.history) {
        if (new Date(h.date) >= weekAgo) counts[h.doneBy] += 1;
      }
      return counts;
    })(),
    addShoppingList: (name) => {
      const list: ShoppingList = { id: uid(), name: name.trim(), icon: 'list', isCustom: true, createdAt: new Date().toISOString() };
      patch((prev) => ({ ...prev, shoppingLists: [...prev.shoppingLists, list] }));
    },
    addShoppingItem,
    toggleShoppingItem,
    deleteShoppingItem: (id) => {
      patch((prev) => ({ ...prev, shoppingItems: prev.shoppingItems.filter((i) => i.id !== id) }));
      // P2-12: apagar propaga (itens de compra não têm "Só meu").
      void deleteRow('shopping_items', id);
    },
    addGeneratedItems: (items) => patch((prev) => ({ ...prev, shoppingItems: [...items, ...prev.shoppingItems] })),
    applyReceiptItems: (items, storeName) => {
      const month = currentMonth();
      const newItems: ShoppingItem[] = items.map((ri) => ({
        id: uid(), listId: categorizeLocal(ri.name) ?? 'mercado', name: ri.name,
        qty: ri.qty, unit: (ri.unit as Unit) ?? undefined, price: ri.price, store: storeName,
        bought: true, boughtAt: todayISO(), month, createdAt: new Date().toISOString(),
      }));
      const recs: PurchaseRecord[] = newItems.map((i) => ({
        id: uid(), itemName: i.name, listId: i.listId, qty: i.qty, unit: i.unit,
        price: i.price, store: i.store, date: todayISO(),
      }));
      patch((prev) => {
        // O ciclo da despensa é recalculado do histórico completo
        // (compras antigas + as da nota), como no toggleShoppingItem.
        const allPurchases = [...recs, ...prev.purchases];
        let pantry = prev.pantry;
        for (const rec of recs) pantry = updatePantryOnPurchase(pantry, rec, allPurchases);
        // Dá baixa nos itens da lista com o mesmo nome.
        const names = new Set(newItems.map((i) => i.name.toLowerCase()));
        return {
          ...prev,
          purchases: [...recs, ...prev.purchases],
          pantry,
          shoppingItems: [
            ...prev.shoppingItems.map((i) => names.has(i.name.toLowerCase()) && !i.bought
              ? { ...i, bought: true, boughtAt: todayISO(), price: i.price, store: storeName }
              : i),
            ...newItems.filter((ni) => !prev.shoppingItems.some((i) => i.name.toLowerCase() === ni.name.toLowerCase() && !i.bought)),
          ],
        };
      });
    },
    addWishlistItem: (name, targetPrice, source, offerUrl, opts) => {
      const me = stateRef.current.currentPerson;
      const createdAt = new Date().toISOString();
      const settings = stateRef.current.conscious;
      const item: WishlistItem = {
        id: uid(), name: name.trim(), targetPrice, source, offerUrl,
        createdAt,
        // Compra Consciente: todo desejo não essencial começa em resfriamento.
        reason: opts?.reason?.trim() || undefined,
        // "O que te fisgou?" — gatilho opcional, um toque (pode pular).
        trigger: opts?.trigger,
        status: 'resfriando',
        coolingEndsAt: coolingEndsAt(createdAt, targetPrice, settings),
        pipa: emptyPipa(),
        approvals: [],
        isPrivate: Boolean(opts?.isPrivate),
        privateOwner: opts?.isPrivate ? me : undefined,
      };
      patch((prev) => ({ ...prev, wishlist: [item, ...prev.wishlist] }));
      // P2-12: "Só meu" NUNCA sai do aparelho (mesma regra da tarefa).
      const row = householdRef.current ? buildWishlistRow(item, householdRef.current) : null;
      if (row) void pushRow('wishlist_items', row);
    },
    deleteWishlistItem: (id) => {
      const item = stateRef.current.wishlist.find((w) => w.id === id);
      patch((prev) => ({
        ...prev, wishlist: prev.wishlist.filter((w) => w.id !== id),
        priceHistory: prev.priceHistory.filter((p) => p.wishlistId !== id),
      }));
      // P2-12: apagar propaga para o servidor (só se compartilhado).
      if (item && !item.isPrivate) void deleteRow('wishlist_items', id);
    },
    recordPrice: (wishlistId, price, store) => {
      const point: PricePoint = { id: uid(), wishlistId, price, store, checkedAt: new Date().toISOString() };
      patch((prev) => {
        const points = [...prev.priceHistory, point];
        const itemPoints = points.filter((p) => p.wishlistId === wishlistId);
        const avg = averagePrice(itemPoints);
        const low = lowestPrice(itemPoints);
        return {
          ...prev,
          priceHistory: points,
          wishlist: prev.wishlist.map((w) => w.id === wishlistId ? {
            ...w,
            averagePrice: avg ?? w.averagePrice,
            lowestPrice: low?.price, lowestStore: low?.store,
            lastCheckedAt: point.checkedAt,
            belowAverage: isBelowAverage({ ...w, averagePrice: avg ?? w.averagePrice, lowestPrice: low?.price }),
          } : w),
        };
      });
    },
    pantryAnswer: (id, stillHave) => patch((prev) => ({
      ...prev,
      pantry: prev.pantry.map((p) => {
        if (p.id !== id) return p;
        if (stillHave) {
          // Aprende: o produto dura mais — adia a pergunta em 7 dias e
          // alonga o ciclo em 7 dias. Sem ciclo conhecido, não há o que
          // alongar: só adia a pergunta, o ciclo continua null.
          const until = new Date();
          until.setDate(until.getDate() + STILL_HAVE_DAYS);
          return { ...p, cycleDays: p.cycleDays != null ? p.cycleDays + STILL_HAVE_DAYS : null, dismissedUntil: until.toISOString().slice(0, 10) };
        }
        return p; // "Acabando!" — a tela adiciona o item à lista do mês.
      }),
    })),
    // ——— Compra Consciente ———
    updateConsciousSettings: (patchSettings) => {
      patch((prev) => ({
        ...prev,
        conscious: {
          ...prev.conscious,
          ...patchSettings,
          cofrinho: { ...prev.conscious.cofrinho, ...(patchSettings.cofrinho ?? {}) },
          savingGoal: { ...prev.conscious.savingGoal, ...(patchSettings.savingGoal ?? {}) },
        },
      }));
      const next = {
        ...stateRef.current.conscious, ...patchSettings,
        cofrinho: { ...stateRef.current.conscious.cofrinho, ...(patchSettings.cofrinho ?? {}) },
        savingGoal: { ...stateRef.current.conscious.savingGoal, ...(patchSettings.savingGoal ?? {}) },
      };
      if (householdRef.current) void pushRow('conscious_settings', { household_id: householdRef.current, settings: next });
    },
    answerPipa: (id, answers) => patch((prev) => ({
      ...prev,
      wishlist: prev.wishlist.map((w) => w.id === id ? { ...w, pipa: answers } : w),
    })),
    approveWishlist: (id) => {
      const me = stateRef.current.currentPerson;
      patch((prev) => ({
        ...prev,
        wishlist: prev.wishlist.map((w) => {
          if (w.id !== id) return w;
          const approvals = w.approvals ?? [];
          return { ...w, approvals: approvals.includes(me) ? approvals.filter((a) => a !== me) : [...approvals, me] };
        }),
      }));
    },
    decideWishlist: (id, decision, price) => {
      const item = stateRef.current.wishlist.find((w) => w.id === id);
      if (!item) return;
      const settings = stateRef.current.conscious;
      const now = new Date();
      // "Liberar" só vale se o resfriamento acabou + PIPA + dupla (se ligados).
      if (decision === 'liberado' && !canRelease(item, settings, now).ok) return;
      // "Comprar" só vale para item já liberado — o app aconselha, o casal decide.
      if (decision === 'comprado' && item.status !== 'liberado') return;
      patch((prev) => {
        const decidedAt = now.toISOString();
        let purchases = prev.purchases;
        let priceHistory = prev.priceHistory;
        if (decision === 'comprado') {
          const paid = price ?? item.lowestPrice ?? item.targetPrice;
          purchases = [{
            id: uid(), itemName: item.name, listId: 'mercado', price: paid,
            date: todayISO(), essential: false,
          }, ...prev.purchases];
          if (paid != null) {
            priceHistory = [...prev.priceHistory, { id: uid(), wishlistId: id, price: paid, store: 'compra', checkedAt: decidedAt }];
          }
        }
        return {
          ...prev,
          purchases,
          priceHistory,
          wishlist: prev.wishlist.map((w) => {
            if (w.id !== id) return w;
            if (decision === 'adiar') {
              const ends = new Date(w.coolingEndsAt ?? now.toISOString());
              ends.setDate(ends.getDate() + 7);
              return { ...w, status: 'resfriando' as WishlistStatus, coolingEndsAt: ends.toISOString() };
            }
            return { ...w, status: decision as WishlistStatus, decidedAt };
          }),
        };
      });
    },
    toggleWishlistPrivate: (id) => {
      const me = stateRef.current.currentPerson;
      patch((prev) => ({
        ...prev,
        wishlist: prev.wishlist.map((w) => w.id === id ? {
          ...w, isPrivate: !w.isPrivate, privateOwner: !w.isPrivate ? me : undefined,
        } : w),
      }));
    },
    toggleShoppingItemEssential: (id) => patch((prev) => ({
      ...prev,
      shoppingItems: prev.shoppingItems.map((i) => i.id === id ? { ...i, essential: !(i.essential ?? false) } : i),
    })),
    contributeCofrinho: (amount, source = 'manual') => {
      if (!(amount > 0)) return;
      const me = stateRef.current.currentPerson;
      const month = currentMonth();
      patch((prev) => ({
        ...prev,
        conscious: {
          ...prev.conscious,
          cofrinho: {
            ...prev.conscious.cofrinho,
            contributions: [
              ...prev.conscious.cofrinho.contributions,
              { id: uid(), person: me, amount, month, date: todayISO(), source },
            ],
          },
        },
      }));
    },
    markSavingPaid: () => {
      const month = currentMonth();
      const goal = stateRef.current.conscious.savingGoal;
      if (!goal || goal.monthlyAmount <= 0 || goal.paidMonths.includes(month)) return;
      const me = stateRef.current.currentPerson;
      patch((prev) => ({
        ...prev,
        conscious: {
          ...prev.conscious,
          savingGoal: { ...prev.conscious.savingGoal, paidMonths: [...prev.conscious.savingGoal.paidMonths, month] },
          cofrinho: {
            ...prev.conscious.cofrinho,
            contributions: [
              ...prev.conscious.cofrinho.contributions,
              { id: uid(), person: me, amount: goal.monthlyAmount, month, date: todayISO(), source: 'guardado' as const },
            ],
          },
        },
      }));
    },
    moveWishlistToCofrinho: (id) => {
      const item = stateRef.current.wishlist.find((w) => w.id === id);
      if (!item || item.status !== 'desistiu' || item.movedToCofrinho) return;
      const amount = referencePrice(item);
      if (amount == null || amount <= 0) return;
      const me = stateRef.current.currentPerson;
      const month = currentMonth();
      patch((prev) => ({
        ...prev,
        conscious: {
          ...prev.conscious,
          cofrinho: {
            ...prev.conscious.cofrinho,
            contributions: [
              ...prev.conscious.cofrinho.contributions,
              { id: uid(), person: me, amount, month, date: todayISO(), source: 'desistiu' as const },
            ],
          },
        },
        wishlist: prev.wishlist.map((w) => (w.id === id ? { ...w, movedToCofrinho: true } : w)),
      }));
    },
    // P2-11 — guia de primeira vez: pular ou concluir persiste no
    // estado (AsyncStorage), então o guia nunca reaparece.
    dismissGuide: () => patch((prev) => ({ ...prev, guide: { status: 'skipped' } })),
    markGuideDone: () => patch((prev) => ({ ...prev, guide: { status: 'done' } })),
    pairing,
    createPairing: createPairingAction,
    joinPairing: joinPairingAction,
    rotatePairingCode: rotatePairingCodeAction,
    unpair: unpairAction,
    syncNow,
    enablePush: enablePushAction,
  }), [state, visible, synced, hydrated, auth, signIn, signUp, signOut, patch, startChoreRun, completeCurrentStep, pauseCurrentStep, resumeCurrentStep, assumeCurrentStep, passCurrentStep, cancelChoreRun, startWaitingStepNow, addShoppingItem, toggleShoppingItem, pairing, createPairingAction, joinPairingAction, rotatePairingCodeAction, unpairAction, syncNow, enablePushAction]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
