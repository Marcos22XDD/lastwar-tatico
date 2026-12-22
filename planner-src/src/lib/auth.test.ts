import { describe, expect, it } from 'vitest';
import { friendlyAuthError, isValidEmail } from './auth';

describe('isValidEmail — portão do formulário de login', () => {
  it('aceita e-mail plausível', () => {
    expect(isValidEmail('marcos@email.com')).toBe(true);
    expect(isValidEmail('  rhayanne@email.com.br  ')).toBe(true);
  });
  it('rejeita texto sem formato de e-mail', () => {
    expect(isValidEmail('marcos')).toBe(false);
    expect(isValidEmail('marcos@')).toBe(false);
    expect(isValidEmail('@email.com')).toBe(false);
    expect(isValidEmail('')).toBe(false);
    expect(isValidEmail('a@b.c')).toBe(false);
  });
});

describe('friendlyAuthError — erro traduzido, sem vazar detalhe interno', () => {
  it('credencial inválida vira mensagem em português', () => {
    expect(friendlyAuthError(new Error('Invalid login credentials'))).toBe('E-mail ou senha incorretos.');
  });
  it('conta já registrada orienta a entrar', () => {
    expect(friendlyAuthError(new Error('User already registered'))).toBe(
      'Já existe uma conta com este e-mail. Toque em Entrar.',
    );
  });
  it('e-mail não confirmado orienta a confirmar', () => {
    expect(friendlyAuthError(new Error('Email not confirmed'))).toContain('Confirme o e-mail');
  });
  it('senha curta orienta o mínimo', () => {
    expect(friendlyAuthError(new Error('Password should be at least 6 characters'))).toBe(
      'A senha precisa ter pelo menos 6 caracteres.',
    );
  });
  it('falha de rede vira "sem conexão"', () => {
    expect(friendlyAuthError(new Error('Failed to fetch'))).toContain('Sem conexão');
    expect(friendlyAuthError(new Error('Network request failed'))).toContain('Sem conexão');
  });
  it('erro desconhecido NUNCA vaza o texto original', () => {
    const raw = 'segredo interno: service_role xyz';
    const out = friendlyAuthError(new Error(raw));
    expect(out).not.toContain('segredo');
    expect(out).not.toContain('service_role');
    expect(out).toBe('Não foi possível concluir. Confira os dados e tente de novo.');
  });
  it('não-Error também vira a mensagem genérica', () => {
    expect(friendlyAuthError('qualquer coisa')).toBe('Não foi possível concluir. Confira os dados e tente de novo.');
    expect(friendlyAuthError(undefined)).toBe('Não foi possível concluir. Confira os dados e tente de novo.');
  });
});
