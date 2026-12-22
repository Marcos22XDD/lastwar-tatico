/**
 * Monetização — STUB, sem paywall que bloqueie o uso básico.
 *
 * Princípio (decisão do Marcos): custo zero ou muito baixo para começar,
 * monetizar sem ser abusivo com o usuário.
 *
 * STATUS HOJE (P2-13): Premium continua STUB até o núcleo gratuito
 * estar sólido. NADA é limitado hoje: desejos monitorados e leituras
 * de nota fiscal não têm teto aplicado, e nenhuma função gratuita é
 * bloqueada atrás de pagamento. As constantes PLANNED_* abaixo são a
 * FRONTEIRA PLANEJADA para quando (e se) o Premium existir — não são
 * limites aplicados, e nenhuma tela pode citá-las como se fossem.
 * Se um dia o Premium for ligado, o limite passa a ser aplicado de
 * verdade no código ANTES de qualquer texto falar dele.
 *
 * GRÁTIS (núcleo, para sempre, para o casal):
 * - Planner completo (Hoje, Agenda, Tarefas, Hábitos, Metas, Contas, Saúde)
 * - Passa o Bastão, 1 domicílio, 2 perfis, "Só meu"
 * - Compras: listas ilimitadas, histórico, gerador do mês, despensa,
 *   desejos monitorados e leituras de nota fiscal por mês (IA gratuita),
 *   sem teto aplicado por enquanto
 * - Compra Consciente (núcleo, grátis para sempre): regra dos 7 dias,
 *   detector de coisinhas, resumo + veredito "Cabe ou não cabe",
 *   checklist PIPA, cofrinho do casal, total economizado por desistir
 *
 * PREMIUM (opcional, via RevenueCat — STUB: sem chaves, sem SDK ativo):
 * - Desejos monitorados ilimitados, leituras de nota ilimitadas
 * - Domicílios extras (ex.: casa dos pais), exportação avançada
 * - Compra Consciente avançada: lembretes de resfriamento ilimitados,
 *   relatórios de coisinhas por período, projeção do cofrinho
 * - Nunca bloqueia lista, planner ou Bastão. Sem anúncios no núcleo
 *   gratuito e sem venda de dados do usuário (ver Privacidade).
 *
 * AFILIADOS: os botões "Ir para Oferta" abrem o link da loja e podem
 * gerar comissão (Mercado Livre / Shopee, programas de afiliados).
 * O link é sempre rotulado como afiliado na tela e só é aberto quando
 * o casal toca nele — nunca em segundo plano, nunca vendendo clique.
 *
 * Quando for ligar o Premium de verdade: criar o projeto no RevenueCat,
 * colocar a chave pública no .env (EXPO_PUBLIC_REVENUECAT_KEY) e trocar
 * `isPremium` abaixo pela leitura do RevenueCat. Até lá, todo mundo é
 * gratuito e nada é cobrado.
 */
export interface PremiumLimits {
  maxWishlistMonitored: number; // 5 no gratuito (quando o Premium existir)
  maxReceiptReadsPerMonth: number; // 5 no gratuito (quando o Premium existir)
  extraHouseholds: boolean;
}

/**
 * Fronteira PLANEJADA do plano gratuito — NÃO aplicada hoje.
 * Nenhum código impõe estes números; servem só para desenhar o
 * Premium futuro. Não citar como limite vigente em nenhuma tela.
 */
export const PLANNED_FREE_LIMITS: PremiumLimits = {
  maxWishlistMonitored: 5,
  maxReceiptReadsPerMonth: 5,
  extraHouseholds: false,
};

export const PLANNED_PREMIUM_LIMITS: PremiumLimits = {
  maxWishlistMonitored: Infinity,
  maxReceiptReadsPerMonth: Infinity,
  extraHouseholds: true,
};

/** STUB: retorna false até o RevenueCat ser ligado. */
export async function isPremium(): Promise<boolean> {
  return false;
}

/** Limites PLANEJADOS para um plano — não aplicados hoje (ver acima). */
export function limitsFor(premium: boolean): PremiumLimits {
  return premium ? PLANNED_PREMIUM_LIMITS : PLANNED_FREE_LIMITS;
}
