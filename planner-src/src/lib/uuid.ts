/**
 * UUID v4 — identificadores que o banco aceita.
 *
 * Por que existe este arquivo (P2-12): as tabelas do Supabase usam `uuid`
 * como chave primária (`tasks.id`, `chore_runs.id`, …). O `uid()` antigo
 * gerava `${Date.now().toString(36)}-${Math.random()…}` — string válida
 * no aparelho, mas o Postgres rejeita no upsert ("invalid input syntax
 * for type uuid") e o sync falhava em silêncio (best-effort). Todo id
 * novo passa a ser um UUID v4 de verdade; id antigo (formato legado)
 * continua funcionando localmente e só não sobe para o servidor.
 *
 * Usa `crypto.getRandomValues` quando existe (Node nos testes, Hermes
 * moderno) e cai para `Math.random` quando não existe — id de linha,
 * não segredo: a unicidade basta, não é material criptográfico.
 */
export function newUuid(): string {
  const bytes = new Uint8Array(16);
  const g = globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array } };
  if (g.crypto?.getRandomValues) {
    g.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40; // versão 4
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // variante RFC 4122
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** UUID canônico (8-4-4-4-12 hex, com hífens). O servidor só aceita isto. */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}
