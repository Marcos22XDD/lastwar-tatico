-- Planner do Casal (Expo) — migration 0004
-- Reforço positivo: "O que te fisgou?" / "Radar do desejo" e
-- "Já se pagou?" (pague-se primeiro).
-- Aplicar DEPOIS da 0003. Nada aqui move dinheiro de verdade: o app
-- só REGISTRA a intenção de guardar; a transferência acontece no
-- banco do casal.
--
-- - Gatilho do desejo ("O que te fisgou?"): coluna `trigger` em
--   wishlist_items. É opcional (pode ser nulo) e segue a MESMA regra
--   de privacidade do desejo: se o desejo é "Só meu", o gatilho
--   também só é visível para o dono (política membros_ou_privado
--   da 0003 — nenhuma política nova é necessária).
-- - Origem da contribuição do cofrinho: coluna `source` em
--   cofrinho_contributions ('guardado' = toque em "Guardei" no
--   "Já se pagou?"; 'desistiu' = valor jogado no cofrinho ao
--   desistir de um desejo; 'manual' = contribuição digitada).
--   A meta de guardar ("Já se pagou?": valor mensal, dia do
--   pagamento, meses pagos) vive dentro do jsonb de
--   conscious_settings (savingGoal) — sem coluna nova.
-- - Nenhuma tabela nova. Nenhuma mudança de RLS além da já
--   existente: o gatilho herda a privacidade do desejo.

alter table wishlist_items add column if not exists trigger text
  check (trigger in ('tedio','estresse','promocao','rede-social','viu-alguem','passando-loja','outro'));

alter table cofrinho_contributions add column if not exists source text
  check (source in ('guardado','desistiu','manual'));
