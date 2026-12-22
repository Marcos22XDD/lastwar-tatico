/**
 * Medidas da área segura (notch / barra de status / home indicator).
 *
 * Regra única para todas as telas: o conteúdo começa abaixo da área
 * segura real do aparelho + um respiro de 16 px. O cabeçalho continua
 * compacto (o título tem ~28 px de altura); o deslocamento extra em
 * iPhones com notch / Dynamic Island é o inset do próprio sistema,
 * não um cabeçalho maior — não há como mostrar o título inteiro com
 * menos que isso. Na web os insets são zero e o respiro fica igual
 * ao antigo (16 px), então nada muda no export web.
 */

/** Respiro interno padrão das telas, abaixo da área segura (px). */
export const SCREEN_GUTTER = 16;

export interface ScreenInsets {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface ScreenContentPadding {
  paddingTop: number;
  paddingBottom: number;
}

/**
 * Padding vertical do conteúdo de uma tela a partir dos insets reais.
 *
 * Telas de aba (`isTabScreen = true`): a tab bar já respeita a área
 * segura sozinha, então embaixo vai só o respiro. Telas fora das abas
 * (Agenda, Saúde, etc.): soma o inset inferior para o último conteúdo
 * não ficar escondido atrás do home indicator.
 *
 * Falha rápido com inset inválido ou negativo — inset negativo nunca
 * vem do sistema e indicaria um bug no provedor de área segura.
 */
export function screenContentPadding(insets: ScreenInsets, isTabScreen: boolean): ScreenContentPadding {
  if (!Number.isFinite(insets.top) || !Number.isFinite(insets.bottom)) {
    throw new RangeError('[layout] insets da área segura inválidos');
  }
  if (insets.top < 0 || insets.bottom < 0) {
    throw new RangeError('[layout] insets da área segura não podem ser negativos');
  }
  return {
    paddingTop: insets.top + SCREEN_GUTTER,
    paddingBottom: isTabScreen ? SCREEN_GUTTER : insets.bottom + SCREEN_GUTTER,
  };
}
