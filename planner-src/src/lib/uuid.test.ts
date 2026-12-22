import { describe, expect, it } from 'vitest';
import { isUuid, newUuid } from './uuid';

describe('newUuid — id que o Postgres aceita (P2-12)', () => {
  it('gera UUID v4 canônico', () => {
    expect(newUuid()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
  it('dois ids nunca são iguais', () => {
    expect(newUuid()).not.toBe(newUuid());
  });
});

describe('isUuid — guarda do upsert', () => {
  it('aceita UUID válido', () => {
    expect(isUuid('123e4567-e89b-42d3-a456-426614174000')).toBe(true);
  });
  it('rejeita o formato legado de uid() e qualquer outra coisa', () => {
    expect(isUuid('mks9abc-xyz123')).toBe(false);
    expect(isUuid('123e4567e89b42d3a456426614174000')).toBe(false);
    expect(isUuid('')).toBe(false);
    expect(isUuid(undefined)).toBe(false);
    expect(isUuid(42)).toBe(false);
    expect(isUuid(null)).toBe(false);
  });
});
