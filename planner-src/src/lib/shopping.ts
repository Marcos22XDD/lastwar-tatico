/**
 * Gerador da Lista do Mês — lógica pura.
 *
 * Modal com 2 métricas (do app do Gemini, melhorado):
 * - Métrica 1 "Nossas Listas": o casal escolhe quais listas puxar do
 *   histórico (Mercado, Farmácia, Quitanda...) e o gerador traz os itens
 *   habituais dessas listas (comprados nos meses anteriores).
 * - Métrica 2 "Categorização IA": a IA (ou, sem IA, o dicionário local)
 *   reorganiza tudo por setor e monta a lista do tipo escolhido:
 *   Completa / Reposição Essencial / Quitanda / Farmácia / Limpeza.
 *   Opcional: até 3 sugestões complementares (pares que vão juntos).
 *
 * O gerador NUNCA adiciona sozinho: devolve uma proposta e o casal
 * confirma (marca/desmarca) antes de entrar na lista do mês.
 */
import { categorizeLocal, COMPLEMENT_PAIRS } from './categorize';
import type { PurchaseRecord, ShoppingItem, ShoppingListId } from './types';
import { uid } from './seed';

export type GeneratorMetric = 'nossas-listas' | 'ia';
export type GeneratorType = 'completa' | 'essencial' | 'quitanda' | 'farmacia' | 'limpeza';

/** Identidade de um produto: minúsculas, sem acento, espaços colapsados.
 *  "Leite 1L", "leite 1l" e "  Leite  1l " são o mesmo produto — sem isso
 *  o mesmo item aparecia duas vezes no Comparar e no gerador. */
export function normalizeProductName(name: string): string {
  return name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');
}

/**
 * Uma linha por produto: o histórico (`purchases`) guarda UM registro por
 * vez que o item foi marcado como comprado, então o mesmo produto aparece
 * várias vezes. O Comparar precisa de uma linha por produto — fica a
 * compra mais recente de cada um (o histórico chega mais recente primeiro).
 */
export function latestPurchasePerProduct(purchases: PurchaseRecord[]): PurchaseRecord[] {
  const seen = new Set<string>();
  const out: PurchaseRecord[] = [];
  for (const p of purchases) {
    const key = normalizeProductName(p.itemName);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
  }
  return out;
}

const TYPE_LIST: Record<GeneratorType, ShoppingListId[] | null> = {
  completa: null,
  essencial: null, // essencial = itens comprados em pelo menos 2 meses
  quitanda: ['quitanda'],
  farmacia: ['farmacia'],
  limpeza: ['limpeza'],
};

export interface GeneratedProposal {
  items: Array<{ name: string; listId: string; qty?: number; unit?: string }>;
  /** De onde veio cada sugestão — transparência, não caixa-preta. */
  source: string;
}

export function habitualItems(purchases: PurchaseRecord[], monthsBack = 3): PurchaseRecord[] {
  const cutoff = new Date();
  cutoff.setMonth(cutoff.getMonth() - monthsBack);
  const seen = new Map<string, PurchaseRecord>();
  for (const p of purchases) {
    if (new Date(p.date) < cutoff) continue;
    const key = normalizeProductName(p.itemName);
    if (!seen.has(key)) seen.set(key, p);
  }
  return [...seen.values()];
}

export function generateMonthList(opts: {
  metric: GeneratorMetric;
  selectedLists?: ShoppingListId[];
  type?: GeneratorType;
  allowSuggestions?: boolean;
  purchases: PurchaseRecord[];
}): GeneratedProposal {
  const habitual = habitualItems(opts.purchases);
  let base = habitual;
  if (opts.metric === 'nossas-listas' && opts.selectedLists?.length) {
    base = habitual.filter((p) => opts.selectedLists!.includes(p.listId));
  }
  if (opts.metric === 'ia' && opts.type) {
    const lists = TYPE_LIST[opts.type];
    if (lists) base = habitual.filter((p) => lists.includes(p.listId));
  }
  if (opts.metric === 'ia' && opts.type === 'essencial') {
    const counts = new Map<string, number>();
    for (const p of opts.purchases) {
      const key = normalizeProductName(p.itemName);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    base = habitual.filter((p) => (counts.get(normalizeProductName(p.itemName)) ?? 0) >= 2);
  }
  const items = base.map((p) => ({
    name: p.itemName,
    listId: categorizeLocal(p.itemName) ?? p.listId,
    qty: p.qty,
    unit: p.unit,
  }));
  const source =
    opts.metric === 'nossas-listas'
      ? 'Histórico das suas listas'
      : 'Categorização (dicionário local + histórico do casal)';

  if (opts.allowSuggestions) {
    const names = new Set(items.map((i) => i.name.toLowerCase()));
    const suggestions: Array<{ name: string; listId: string }> = [];
    for (const item of items) {
      const key = item.name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(' ')[0];
      for (const sug of COMPLEMENT_PAIRS[key] ?? []) {
        if (!names.has(sug) && suggestions.length < 3) {
          suggestions.push({ name: sug, listId: categorizeLocal(sug) ?? 'mercado' });
          names.add(sug);
        }
      }
      if (suggestions.length >= 3) break;
    }
    return { items: [...items, ...suggestions], source: `${source} + até 3 sugestões` };
  }
  return { items, source };
}

/** Totais por mês / por lista, em reais. */
export function monthTotal(items: ShoppingItem[], month: string): number {
  return items
    .filter((i) => i.month === month && i.bought && i.price)
    .reduce((s, i) => s + (i.price ?? 0), 0);
}

export function listTotal(items: ShoppingItem[], listId: string, month: string): number {
  return items
    .filter((i) => i.listId === listId && i.month === month && i.bought && i.price)
    .reduce((s, i) => s + (i.price ?? 0), 0);
}

export function toShoppingItems(
  proposal: GeneratedProposal,
  month: string,
): ShoppingItem[] {
  return proposal.items.map((p) => ({
    id: uid(),
    listId: p.listId,
    name: p.name,
    qty: p.qty,
    unit: (p.unit as ShoppingItem['unit']) ?? undefined,
    bought: false,
    month,
    createdAt: new Date().toISOString(),
  }));
}
