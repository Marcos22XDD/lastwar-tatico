/**
 * Monitoramento de preço — lógica pura + cliente das Edge Functions.
 *
 * COMO FUNCIONA (versão 1, honesta):
 * - O casal cadastra um desejo com nome + preço-alvo (opcional).
 * - Uma Edge Function (`price-check`, agendada 1x/dia) consulta as lojas
 *   e grava o preço em `price_history`. O app NUNCA raspa site nenhum
 *   no celular e nunca inventa preço: preço só existe se veio de uma
 *   fonte oficial ou foi digitado pelo casal.
 * - A média é a média dos preços registrados nos últimos 30 dias.
 * - Alerta ("ABAIXO DA MÉDIA" + push) quando o preço atual é menor que
 *   a média OU menor que o preço-alvo do casal.
 *
 * FONTES (ver supabase/functions/price-check/index.ts):
 * - Mercado Livre: API oficial (api.mercadolibre.com, site MLB). Precisa
 *   de app registrado + token OAuth (server-side, na Edge Function).
 * - Shopee: Affiliate Open API (GraphQL). Precisa de conta de afiliado
 *   (appId + secret, server-side). Sem ela, Shopee fica como link.
 * - Amazon: LINK APENAS. A antiga PA-API foi descontinuada; a Creators
 *   API exige 10 vendas qualificadas nos últimos 30 dias como Associado
 *   E a política da Amazon proíbe rastreamento/alerta de preço sem
 *   acordo com a Amazon. Não prometer monitoramento da Amazon na v1.
 * - Magalu / iFood: LINK APENAS — não há API pública de busca de preço.
 *   O radar "Físico vs Online vs iFood" da v1 compara o preço online
 *   (ML/Shopee) com o preço que o casal JÁ PAGOU no físico (histórico
 *   próprio de compras), e mostra o link do iFood para conferência
 *   manual. É uma comparação honesta, não um preço ao vivo do iFood.
 */
import type { PricePoint, WishlistItem, WishlistSource } from './types';

export const STORE_LABELS: Record<WishlistSource, string> = {
  'mercado-livre': 'Mercado Livre',
  shopee: 'Shopee',
  amazon: 'Amazon',
  magalu: 'Magalu',
  ifood: 'iFood',
  outro: 'Outra loja',
};

/** Lojas com monitoramento automático na v1 (API oficial). */
export const MONITORED_SOURCES: WishlistSource[] = ['mercado-livre', 'shopee'];
/** Lojas só com link direto (sem API pública / com restrição de uso). */
export const LINK_ONLY_SOURCES: WishlistSource[] = ['amazon', 'magalu', 'ifood'];

/** Média dos preços dos últimos 30 dias (null se não há dados). */
export function averagePrice(points: PricePoint[], now = new Date()): number | null {
  const cutoff = now.getTime() - 30 * 86_400_000;
  const recent = points.filter((p) => new Date(p.checkedAt).getTime() >= cutoff);
  if (recent.length === 0) return null;
  const sum = recent.reduce((s, p) => s + p.price, 0);
  return Math.round((sum / recent.length) * 100) / 100;
}

export function lowestPrice(points: PricePoint[]): { price: number; store: string } | null {
  if (points.length === 0) return null;
  const best = points.reduce((a, b) => (b.price < a.price ? b : a));
  return { price: best.price, store: best.store };
}

/** O item está abaixo da média ou do alvo? */
export function isBelowAverage(item: WishlistItem): boolean {
  if (item.averagePrice == null || item.lowestPrice == null) return false;
  if (item.lowestPrice < item.averagePrice) return true;
  if (item.targetPrice != null && item.lowestPrice <= item.targetPrice) return true;
  return false;
}

export function formatBRL(v: number): string {
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}
