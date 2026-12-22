import { describe, expect, it } from 'vitest';
import { screenContentPadding, SCREEN_GUTTER, type ScreenInsets } from './layout';

function insets(top: number, bottom: number): ScreenInsets {
  return { top, bottom, left: 0, right: 0 };
}

describe('screenContentPadding', () => {
  it('iPhone com Dynamic Island (top 59, bottom 34): título começa 75 px abaixo do topo', () => {
    expect(screenContentPadding(insets(59, 34), false)).toEqual({ paddingTop: 75, paddingBottom: 50 });
  });

  it('tela de aba ignora o inset inferior (a tab bar já respeita a área segura)', () => {
    expect(screenContentPadding(insets(59, 34), true)).toEqual({ paddingTop: 75, paddingBottom: SCREEN_GUTTER });
  });

  it('iPhone sem notch (top 20, bottom 0): título começa 36 px abaixo do topo', () => {
    expect(screenContentPadding(insets(20, 0), false)).toEqual({ paddingTop: 36, paddingBottom: 16 });
  });

  it('web (insets zero): igual ao respiro antigo de 16 px', () => {
    expect(screenContentPadding(insets(0, 0), false)).toEqual({ paddingTop: 16, paddingBottom: 16 });
    expect(screenContentPadding(insets(0, 0), true)).toEqual({ paddingTop: 16, paddingBottom: 16 });
  });

  it('falha rápido com inset inválido ou negativo', () => {
    expect(() => screenContentPadding(insets(-1, 0), false)).toThrow(RangeError);
    expect(() => screenContentPadding(insets(0, -5), false)).toThrow(RangeError);
    expect(() => screenContentPadding(insets(NaN, 0), false)).toThrow(RangeError);
  });
});
