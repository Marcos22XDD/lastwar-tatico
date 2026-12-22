// Edge Function: price-check — verificação diária de preços (1x/dia, via cron).
//   supabase functions deploy price-check
//   supabase secrets set ML_ACCESS_TOKEN='...' SHOPEE_APP_ID='...' SHOPEE_SECRET='...'
//   Agendar 1x/dia (pg_cron ou GitHub Actions) com POST para /functions/v1/price-check
//   e header x-price-secret = PRICE_CHECK_SECRET.
//
// FONTES — e por que só estas:
// - Mercado Livre: API oficial (api.mercadolibre.com/sites/MLB/search).
//   Precisa de app registrado + token OAuth (ML_ACCESS_TOKEN, server-side).
// - Shopee: Affiliate Open API (GraphQL). Precisa de conta de afiliado
//   (SHOPEE_APP_ID + SHOPEE_SECRET, server-side).
// - Amazon: NÃO monitorada aqui. A antiga PA-API foi descontinuada; a
//   Creators API exige 10 vendas qualificadas nos últimos 30 dias como
//   Associado E a política da Amazon proíbe rastreamento/alerta de preço
//   sem acordo com a Amazon.
// - Magalu / iFood: NÃO monitorados — não há API pública de busca de preço.
//   NUNCA raspar sites aqui: quebra fácil, tem anti-robô e pode violar
//   os termos de uso. Amazon/Magalu/iFood ficam como link direto no app.
//
// Para cada desejo, grava o preço em price_history e atualiza
// wishlist_items (average_price dos últimos 30 dias, lowest_price,
// below_average). O push de "abaixo da média" é enviado pela função
// de push (ou pelo próprio app ao abrir a aba Desejos).
import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

const ML_SEARCH = 'https://api.mercadolibre.com/sites/MLB/search';

serve(async (req) => {
  if (req.headers.get('x-price-secret') !== Deno.env.get('PRICE_CHECK_SECRET')) {
    return new Response('unauthorized', { status: 401 });
  }
  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );
  const { data: wishes } = await supabase.from('wishlist_items').select('*');
  const results: Array<{ wishlist_id: string; price: number | null; store: string }> = [];

  for (const w of wishes ?? []) {
    let price: number | null = null;
    let store = w.source ?? 'mercado-livre';
    try {
      if (w.source === 'mercado-livre') {
        const token = Deno.env.get('ML_ACCESS_TOKEN');
        if (token) {
          const res = await fetch(`${ML_SEARCH}?q=${encodeURIComponent(w.name)}&limit=1`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          const json = await res.json();
          price = json?.results?.[0]?.price ?? null;
        }
      }
      // Shopee: Affiliate Open API (GraphQL, productOfferV2) — implementar
      // aqui quando as credenciais de afiliado existirem. Sem elas, o
      // desejo fica como link e price continua null (sem inventar preço).
    } catch {
      price = null;
    }
    if (price != null) {
      await supabase.from('price_history').insert({
        household_id: w.household_id, wishlist_id: w.id, price, store,
      });
      const { data: points } = await supabase
        .from('price_history')
        .select('price, checked_at')
        .eq('wishlist_id', w.id)
        .gte('checked_at', new Date(Date.now() - 30 * 86_400_000).toISOString());
      const prices = (points ?? []).map((p) => Number(p.price));
      const avg = prices.length ? prices.reduce((a, b) => a + b, 0) / prices.length : null;
      const lowest = prices.length ? Math.min(...prices) : null;
      await supabase.from('wishlist_items').update({
        average_price: avg,
        lowest_price: lowest,
        lowest_store: lowest != null ? store : null,
        below_average: avg != null && lowest != null && (lowest < avg || (w.target_price != null && lowest <= Number(w.target_price))),
        last_checked_at: new Date().toISOString(),
      }).eq('id', w.id);
    }
    results.push({ wishlist_id: w.id, price, store });
  }
  return Response.json({ checked: results.length, results });
});
