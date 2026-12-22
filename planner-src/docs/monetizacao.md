# Monetização — sem ser abusivo

## Princípio

O casal usa o app todo dia para a casa funcionar. Monetizar não pode
significar travar a rotina, encher de anúncio nem vender dado. A
receita vem de quem quer mais — e de comissão de loja, só quando o
casal decide comprar por ali.

## Planos

> **Status hoje (P2-13): Premium é STUB.** Nada é limitado nem
> cobrado: desejos monitorados e leituras de nota fiscal não têm teto
> aplicado, e nenhuma função gratuita é bloqueada. Os números "5" que
> apareciam aqui eram fronteira planejada, não limite vigente — foram
> movidos para `src/lib/monetization.ts` como `PLANNED_FREE_LIMITS`.
> O Premium só é ligado quando o núcleo gratuito estiver sólido, e o
> limite só passa a valer quando for aplicado de verdade no código,
> antes de qualquer texto falar dele.

### Grátis (núcleo, para sempre)

- Planner completo: Hoje, Agenda, Tarefas, Hábitos, Metas, Contas, Saúde
- Passa o Bastão (timer, repasse, alarme local + push)
- Compras: listas ilimitadas, histórico por mês, gerador da lista do mês,
  despensa inteligente, desejos monitorados e leituras de nota fiscal
  por mês (IA gratuita) — sem teto aplicado por enquanto
- 1 domicílio, 2 perfis, “Só meu”
- **Compra Consciente (núcleo, grátis para sempre):** regra dos 7 dias,
  detector de coisinhas, resumo do mês passado + veredito "Cabe ou não
  cabe", checklist PIPA, cofrinho do casal, total economizado por
  desistir.
- **Reforço positivo (núcleo, grátis para sempre):** "O que te fisgou?"
  / Radar do desejo, Vitórias (total economizado, decisões conscientes,
  sequência gentil), "Já se pagou?" (guardar pouco todo mês) e "Jogar
  no cofrinho". O incentivo básico nunca é pago.

### Premium (opcional, via RevenueCat — STUB, não existe hoje)

- Desejos monitorados ilimitados
- Leituras de nota fiscal ilimitadas
- Domicílios extras (ex.: casa dos pais)
- Exportação avançada / relatórios de economia do mês
- **Compra Consciente avançada (só Premium, nunca o básico):**
  lembretes de resfriamento ilimitados, relatórios de coisinhas por
  período, metas de economia do cofrinho com projeção
- **Reforço positivo avançado (só Premium, nunca o básico):**
  histórico do Radar do desejo por mais de 4 semanas e relatório
  anual de Vitórias

Fronteira planejada do gratuito quando o Premium existir (hoje NÃO
aplicada): até 5 desejos monitorados e 5 leituras de nota por mês —
ver `PLANNED_FREE_LIMITS` em `src/lib/monetization.ts`.

Preço sugerido (a validar com o casal e com a loja): assinatura mensal
baixa ou pagamento único — nunca bloquear lista, planner ou Bastão
atrás do Premium. Sem anúncios no núcleo gratuito.

## Afiliados

- Botões “Ir para Oferta” (Mercado Livre / Shopee) podem gerar comissão
  via programas de afiliados das lojas.
- Regras: link sempre rotulado como afiliado; só abre quando o casal
  toca nele; nunca em segundo plano; nunca priorizar uma loja por
  comissão em vez de preço — o menor preço manda.

## O que NÃO fazer

- Não vender dados do casal (compras, saúde, rotina) para ninguém.
- Não mostrar anúncio no meio da lista de compras ou do timer.
- Não cobrar para usar o básico que o casal já usa hoje.
- Não inventar preço nem “oferta” para empurrar clique.

## Custo para operar (caminho R$ 0)

Supabase free tier + Gemini free tier + EAS free tier + Expo Push
grátis. O custo só aparece com uso acima dos free tiers — e aí o
Premium e os afiliados pagam a conta, nessa ordem.
