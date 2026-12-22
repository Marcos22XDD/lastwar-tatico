-- Planner do Casal (Expo) — migration 0003
-- Módulo Compra Consciente: status de resfriamento nos desejos,
-- configurações do pacto do casal e cofrinho compartilhado.
-- Aplicar DEPOIS da 0002.
--
-- Sobre as técnicas (ver src/lib/conscious-buying.ts):
-- - Regra dos 7 dias / escalonada 24h-7d-30d: espera antes de comprar.
-- - PIPA: checklist de 4 perguntas INSPIRADO no método PIPA, de Nádia
--   Pace — adaptação genérica, não é o curso nem cópia de material dela.
-- - Cofrinho: INSPIRADO nas ROSCAs africanas (tontine, chama, esusu,
--   susu, likelemba, njangi, abotas) e nas VSLA — adaptado para um pote
--   de 2 pessoas com um objetivo por vez, não uma rotação multi-pessoa.

-- ---------- 1) Desejos: status + PIPA + privacidade ----------
alter table wishlist_items add column if not exists status text not null default 'resfriando'
  check (status in ('resfriando','liberado','comprado','desistiu'));
alter table wishlist_items add column if not exists reason text;
alter table wishlist_items add column if not exists cooling_ends_at timestamptz;
alter table wishlist_items add column if not exists pipa jsonb not null default
  '{"preciso": null, "imediatamente": null, "possoPagar": null, "menorPreco": null}'::jsonb;
alter table wishlist_items add column if not exists approvals text[] not null default '{}';
alter table wishlist_items add column if not exists decided_at timestamptz;
alter table wishlist_items add column if not exists is_private boolean not null default false;
alter table wishlist_items add column if not exists private_owner text check (private_owner in ('marcos','rhayanne'));

-- RLS: desejo "Só meu" só é visível para o dono (mesma regra de tasks).
drop policy if exists membros_do_domicilio on wishlist_items;
create policy membros_ou_privado on wishlist_items for all using (
  is_household_member(household_id)
  and (not is_private or private_owner = my_person(household_id))
) with check (
  is_household_member(household_id)
  and (not is_private or private_owner = my_person(household_id))
);

-- ---------- 2) Essencial vs "coisinha" ----------
-- Essencial (remédio, básico da casa, reparo urgente) nunca conta no
-- detector de coisinhas. O casal marca na lista de compras.
alter table shopping_items add column if not exists essential boolean not null default false;
alter table purchase_history add column if not exists essential boolean not null default false;

-- ---------- 3) Configurações do pacto (uma linha por domicílio) ----------
create table if not exists conscious_settings (
  household_id uuid primary key references households(id) on delete cascade,
  settings jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table conscious_settings enable row level security;
drop policy if exists membros_do_domicilio on conscious_settings;
create policy membros_do_domicilio on conscious_settings for all using (
  is_household_member(household_id)
) with check (is_household_member(household_id));

-- ---------- 4) Cofrinho do casal ----------
create table if not exists cofrinho_contributions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  person text not null check (person in ('marcos','rhayanne')),
  amount numeric(10,2) not null check (amount > 0),
  month text not null, -- "2026-12"
  date date not null,
  created_at timestamptz not null default now()
);
alter table cofrinho_contributions enable row level security;
drop policy if exists membros_do_domicilio on cofrinho_contributions;
create policy membros_do_domicilio on cofrinho_contributions for all using (
  is_household_member(household_id)
) with check (is_household_member(household_id));
