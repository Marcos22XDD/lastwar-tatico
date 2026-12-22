/**
 * Sincronização por pareamento (22/12/2026) — funções puras.
 *
 * O documento compartilhado (SharedDoc) é a ÚNICA coisa que sai do
 * aparelho: tarefas não-privadas, compras, desejos não-privados,
 * templates do Bastão (sem etapas privadas), o run ativo do Bastão
 * (sem etapas privadas) e as configurações de Compra Consciente.
 * "Só meu", saúde, notas, agenda, hábitos, metas, contas e histórico
 * do Bastão NUNCA entram — nem no cliente, e o servidor rejeita o
 * documento se algo privado aparecer (whitelist no Edge Function).
 *
 * Mesclagem: união por id em cada coleção; no conflito do mesmo id
 * vence o item com carimbo mais recente (updatedAt/decidedAt/createdAt);
 * sem carimbo confiável, vence o remoto (determinístico). Exclusões
 * viajam como tombstones (purga após 30 dias). O run ativo é objeto
 * único: mesmo id, vence o documento mais recente; ids diferentes,
 * vence o run iniciado por último que ainda tem etapa ativa.
 */
import type {
  AppState, ChoreRun, ChoreTemplate, PantryItem, PricePoint, PurchaseRecord,
  ShoppingItem, ShoppingList, Task, WishlistItem,
} from './types';
import type { ConsciousSettings } from './conscious-buying';

export type TombstoneKind =
  | 'tasks' | 'shoppingLists' | 'shoppingItems' | 'wishlist'
  | 'templates' | 'purchases' | 'pantry' | 'priceHistory';

export interface Tombstone { kind: TombstoneKind; id: string; deletedAt: string }

export interface SharedDoc {
  v: 1;
  updatedAt: string;
  tasks: Task[];
  shoppingLists: ShoppingList[];
  shoppingItems: ShoppingItem[];
  wishlist: WishlistItem[];
  templates: ChoreTemplate[];
  activeRun: ChoreRun | null;
  purchases: PurchaseRecord[];
  pantry: PantryItem[];
  priceHistory: PricePoint[];
  conscious: ConsciousSettings;
  tombstones: Tombstone[];
  /** Run encerrado/cancelado: sem isto o merge ressuscitaria o run. */
  endedRun: { id: string; endedAt: string } | null;
}

const COLLECTIONS: TombstoneKind[] = [
  'tasks', 'shoppingLists', 'shoppingItems', 'wishlist',
  'templates', 'purchases', 'pantry', 'priceHistory',
];

const TOMBSTONE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function stripPrivate<T extends { isPrivate?: boolean; privateOwner?: unknown }>(item: T): T {
  const { isPrivate: _ip, privateOwner: _po, ...rest } = item;
  return rest as T;
}

/** Run compartilhável: sem etapas privadas; todo privado = null. */
export function shareableRun(run: ChoreRun | null): ChoreRun | null {
  if (!run) return null;
  const steps = run.steps.filter((s) => !s.isPrivate).map((s) => stripPrivate({ ...s }));
  if (steps.length === 0) return null;
  return { ...run, steps };
}

function shareableTemplates(templates: ChoreTemplate[]): ChoreTemplate[] {
  return templates
    .map((t) => ({ ...t, steps: t.steps.filter((s) => !s.isPrivate).map((s) => stripPrivate({ ...s })) }))
    .filter((t) => t.steps.length > 0);
}

/**
 * Monta o documento a partir do estado local. `lastSynced` é o último
 * documento confirmado pelo servidor: ids que sumiram dele viram
 * tombstones (exclusão propaga em vez de ressuscitar no merge).
 */
export function buildSharedDoc(state: AppState, lastSynced: SharedDoc | null, now = new Date()): SharedDoc {
  const doc: SharedDoc = {
    v: 1,
    updatedAt: now.toISOString(),
    tasks: state.tasks.filter((t) => !t.isPrivate).map((t) => stripPrivate({ ...t })),
    shoppingLists: state.shoppingLists.map((l) => ({ ...l })),
    shoppingItems: state.shoppingItems.map((i) => ({ ...i })),
    wishlist: state.wishlist.filter((w) => !w.isPrivate).map((w) => stripPrivate({ ...w })),
    templates: shareableTemplates(state.templates),
    activeRun: shareableRun(state.activeRun),
    purchases: state.purchases.map((p) => ({ ...p })),
    pantry: state.pantry.map((p) => ({ ...p })),
    priceHistory: state.priceHistory.map((p) => ({ ...p })),
    conscious: state.conscious,
    tombstones: [],
    endedRun: lastSynced?.endedRun ?? null,
  };
  const tombstones = new Map<string, Tombstone>();
  for (const t of lastSynced?.tombstones ?? []) tombstones.set(`${t.kind}:${t.id}`, t);
  if (lastSynced) {
    for (const kind of COLLECTIONS) {
      const current = new Set((doc[kind] as Array<{ id: string }>).map((i) => i.id));
      for (const item of lastSynced[kind] as Array<{ id: string }>) {
        if (!current.has(item.id) && !tombstones.has(`${kind}:${item.id}`)) {
          tombstones.set(`${kind}:${item.id}`, { kind, id: item.id, deletedAt: now.toISOString() });
        }
      }
    }
  }
  if (!doc.activeRun && lastSynced?.activeRun) {
    doc.endedRun = { id: lastSynced.activeRun.id, endedAt: now.toISOString() };
  }
  if (doc.activeRun && doc.endedRun?.id === doc.activeRun.id) doc.endedRun = null;
  // Item presente de novo cancela o próprio tombstone; purga >30 dias.
  for (const kind of COLLECTIONS) {
    for (const item of doc[kind] as Array<{ id: string }>) tombstones.delete(`${kind}:${item.id}`);
  }
  doc.tombstones = [...tombstones.values()]
    .filter((t) => now.getTime() - new Date(t.deletedAt).getTime() < TOMBSTONE_TTL_MS)
    .slice(-500);
  return doc;
}

function stamp(item: Record<string, unknown>): number {
  for (const key of ['updatedAt', 'decidedAt', 'checkedAt', 'boughtAt', 'createdAt', 'date', 'lastBoughtAt']) {
    const v = item[key];
    if (typeof v === 'string') {
      const t = new Date(v).getTime();
      if (!Number.isNaN(t)) return t;
    }
  }
  return 0;
}

function mergeCollection<T extends { id: string }>(local: T[], remote: T[]): T[] {
  const byId = new Map<string, T>();
  for (const item of remote) byId.set(item.id, item);
  for (const item of local) {
    const existing = byId.get(item.id);
    if (!existing) { byId.set(item.id, item); continue; }
    const ls = stamp(item as unknown as Record<string, unknown>);
    const rs = stamp(existing as unknown as Record<string, unknown>);
    if (ls > rs) byId.set(item.id, item);
    // empate/sem carimbo: remoto vence (determinístico nos dois lados)
  }
  return [...byId.values()];
}

function hasActiveStep(run: ChoreRun): boolean {
  return run.steps.some((s) => ['waiting', 'running', 'paused', 'ringing'].includes(s.status));
}

function mergeRun(local: SharedDoc, remote: SharedDoc): ChoreRun | null {
  const a = local.activeRun;
  const b = remote.activeRun;
  // Encerramento explícito vence o run de mesmo id do outro lado.
  const endedIds = new Set([local.endedRun?.id, remote.endedRun?.id].filter(Boolean));
  const aAlive = a && !endedIds.has(a.id) ? a : null;
  const bAlive = b && !endedIds.has(b.id) ? b : null;
  if (!aAlive) return bAlive;
  if (!bAlive) return aAlive;
  if (aAlive.id === bAlive.id) {
    return new Date(local.updatedAt) > new Date(remote.updatedAt) ? aAlive : bAlive;
  }
  const aActive = hasActiveStep(aAlive);
  const bActive = hasActiveStep(bAlive);
  if (aActive !== bActive) return aActive ? aAlive : bAlive;
  return new Date(aAlive.startedAt) > new Date(bAlive.startedAt) ? aAlive : bAlive;
}

/** Mescla local + remoto (conflito de revisão ou pull com edição local). */
export function mergeSharedDocs(local: SharedDoc, remote: SharedDoc, now = new Date()): SharedDoc {
  const tombstones = new Map<string, Tombstone>();
  for (const t of [...remote.tombstones, ...local.tombstones]) {
    const key = `${t.kind}:${t.id}`;
    const existing = tombstones.get(key);
    if (!existing || new Date(t.deletedAt) > new Date(existing.deletedAt)) tombstones.set(key, t);
  }
  const merged: SharedDoc = {
    v: 1,
    updatedAt: now.toISOString(),
    tasks: mergeCollection(local.tasks, remote.tasks),
    shoppingLists: mergeCollection(local.shoppingLists, remote.shoppingLists),
    shoppingItems: mergeCollection(local.shoppingItems, remote.shoppingItems),
    wishlist: mergeCollection(local.wishlist, remote.wishlist),
    templates: mergeCollection(local.templates, remote.templates),
    activeRun: mergeRun(local, remote),
    purchases: mergeCollection(local.purchases, remote.purchases),
    pantry: mergeCollection(local.pantry, remote.pantry),
    priceHistory: mergeCollection(local.priceHistory, remote.priceHistory),
    conscious: new Date(local.updatedAt) > new Date(remote.updatedAt) ? local.conscious : remote.conscious,
    endedRun: [local.endedRun, remote.endedRun]
      .filter((e): e is { id: string; endedAt: string } => e != null)
      .sort((x, y) => new Date(y.endedAt).getTime() - new Date(x.endedAt).getTime())[0] ?? null,
    tombstones: [...tombstones.values()]
      .filter((t) => now.getTime() - new Date(t.deletedAt).getTime() < TOMBSTONE_TTL_MS)
      .slice(-500),
  };
  for (const kind of COLLECTIONS) {
    const dead = new Set(merged.tombstones.filter((t) => t.kind === kind).map((t) => t.id));
    if (dead.size === 0) continue;
    (merged[kind] as Array<{ id: string }>) = (merged[kind] as Array<{ id: string }>)
      .filter((item) => !dead.has(item.id));
  }
  return merged;
}

/**
 * Aplica o documento ao estado local preservando TUDO que é local:
 * Só meu (tarefas/desejos privados), saúde, notas, agenda, hábitos,
 * metas, contas, histórico e o perfil atual.
 */
export function applySharedDoc(state: AppState, doc: SharedDoc): AppState {
  const privateTasks = state.tasks.filter((t) => t.isPrivate);
  const privateWishlist = state.wishlist.filter((w) => w.isPrivate);
  // Templates locais com etapa privada não podem ser apagados pelo doc
  // (o doc só conhece a versão sem a etapa privada).
  const localPrivateTemplates = state.templates.filter((t) => t.steps.some((s) => s.isPrivate));
  const docTemplateIds = new Set(doc.templates.map((t) => t.id));
  const templates = [
    ...doc.templates,
    ...localPrivateTemplates.filter((t) => !docTemplateIds.has(t.id)),
  ];
  // Run local todo privado nunca é sobrescrito pelo compartilhado.
  const localRunAllPrivate = state.activeRun != null && state.activeRun.steps.every((s) => s.isPrivate);
  let activeRun = localRunAllPrivate ? state.activeRun : doc.activeRun;
  if (activeRun && state.activeRun && activeRun.id === state.activeRun.id) {
    const privateSteps = state.activeRun.steps.filter((s) => s.isPrivate);
    if (privateSteps.length > 0) {
      const ids = new Set(activeRun.steps.map((s) => s.id));
      activeRun = { ...activeRun, steps: [...activeRun.steps, ...privateSteps.filter((s) => !ids.has(s.id))] };
    }
  }
  return {
    ...state,
    tasks: [...doc.tasks, ...privateTasks],
    shoppingLists: doc.shoppingLists.length > 0 ? doc.shoppingLists : state.shoppingLists,
    shoppingItems: doc.shoppingItems,
    wishlist: [...doc.wishlist, ...privateWishlist],
    templates: templates.length > 0 ? templates : state.templates,
    activeRun,
    purchases: doc.purchases,
    pantry: doc.pantry,
    priceHistory: doc.priceHistory,
    conscious: doc.conscious ?? state.conscious,
  };
}

/** Igualdade de conteúdo ignorando updatedAt (evita push à toa). */
export function sharedDocContentKey(doc: SharedDoc): string {
  const { updatedAt: _u, ...rest } = doc;
  return JSON.stringify(rest);
}
