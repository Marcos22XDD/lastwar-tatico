/**
 * Despensa / aprendizado de consumo — lógica pura, testável.
 *
 * Ideia (do app do Gemini, melhorada): cada produto comprado registra
 * quantidade e data. Com duas ou mais compras, o app estima quantos dias
 * o produto dura em casa (média dos intervalos). Quando o tempo desde a
 * última compra passa de ~80% do ciclo, o app pergunta:
 * "Ainda tem Sabão em Pó (2kg)?"
 * - "Ainda temos (+7 dias)": o ciclo real era maior — o app aprende e
 *   adia a próxima pergunta em 7 dias.
 * - "Acabando! Adicionar à Lista": o produto entra na lista do mês e o
 *   ciclo é encurtado levemente (o casal consome mais rápido do que
 *   a média dizia).
 *
 * Sem histórico suficiente (menos de 2 compras em datas diferentes),
 * cycleDays é null e o app NÃO inventa uma previsão — mostra
 * "sem dados suficientes ainda". Só com 2+ compras o app estima o ciclo
 * (média dos intervalos) e o rótulo é "estimativa".
 */
import type { PantryItem, PurchaseRecord } from './types';
import { normalizeProductName } from './shopping';

export const PANTRY_PROMPT_AT = 0.8; // 80% do ciclo
export const STILL_HAVE_DAYS = 7;

export function daysBetween(a: string, b: string): number {
  const ms = new Date(b).getTime() - new Date(a).getTime();
  return Math.max(1, Math.round(ms / 86_400_000));
}

/** Estima o ciclo em dias a partir das compras anteriores do produto. */
export function estimateCycleDays(purchases: PurchaseRecord[]): number | null {
  const dates = [...new Set(purchases.map((p) => p.date))].sort();
  if (dates.length < 2) return null;
  const gaps: number[] = [];
  for (let i = 1; i < dates.length; i++) gaps.push(daysBetween(dates[i - 1], dates[i]));
  const avg = gaps.reduce((s, g) => s + g, 0) / gaps.length;
  return Math.max(3, Math.round(avg));
}

/** O produto está perto de acabar? (tempo desde a última compra >= 80% do ciclo)
 *  Sem ciclo conhecido (menos de 2 compras), nunca pergunta — não há
 *  ritmo para comparar. */
export function isNearEnd(item: PantryItem, todayISO: string): boolean {
  if (item.cycleDays == null) return false;
  if (item.dismissedUntil && todayISO < item.dismissedUntil) return false;
  const elapsed = daysBetween(item.lastBoughtAt, todayISO);
  return elapsed >= Math.floor(item.cycleDays * PANTRY_PROMPT_AT);
}

/** Texto da pergunta, ex.: "Ainda tem Sabão em Pó (2kg)?" */
export function pantryPromptText(item: PantryItem): string {
  const qty = item.qty ? ` (${item.qty}${item.unit ?? 'un'})` : '';
  return `Ainda tem ${item.name}${qty}?`;
}

/** Atualiza a despensa quando um item é marcado como comprado.
 *  O ciclo é sempre recalculado do histórico real (`allPurchases`, que já
 *  inclui o registro novo): com menos de 2 compras em datas diferentes,
 *  cycleDays fica null — sem inventar ritmo. A comparação de nomes usa
 *  a mesma normalização do Comparar (P1-7): "Leite 1l" e "leite 1L" são
 *  o mesmo produto e contam juntos para o ritmo. */
export function updatePantryOnPurchase(
  pantry: PantryItem[],
  rec: PurchaseRecord,
  allPurchases: PurchaseRecord[],
): PantryItem[] {
  const key = normalizeProductName(rec.itemName);
  const cycle = estimateCycleDays(allPurchases.filter((p) => normalizeProductName(p.itemName) === key));
  const same = pantry.find((p) => normalizeProductName(p.name) === key);
  if (!same) {
    return [
      ...pantry,
      {
        id: `pantry-${Date.now()}`,
        name: rec.itemName,
        listId: rec.listId,
        qty: rec.qty,
        unit: rec.unit,
        cycleDays: cycle,
        lastBoughtAt: rec.date,
      },
    ];
  }
  return pantry.map((p) =>
    p.id === same.id
      ? { ...p, qty: rec.qty ?? p.qty, unit: rec.unit ?? p.unit, cycleDays: cycle, lastBoughtAt: rec.date, dismissedUntil: undefined }
      : p,
  );
}

/** Migração: recalcula o ciclo de cada item da despensa salva a partir
 *  do histórico real. Itens com o ciclo "30 dias" herdado da versão que
 *  inventava o padrão voltam para null quando não há 2 compras — o dado
 *  inventado não sobrevive ao carregamento. */
export function migratePantry(pantry: PantryItem[], purchases: PurchaseRecord[]): PantryItem[] {
  return pantry.map((item) => {
    const key = normalizeProductName(item.name);
    const cycle = estimateCycleDays(purchases.filter((p) => normalizeProductName(p.itemName) === key));
    return { ...item, cycleDays: cycle };
  });
}
