-- Planner do Casal (Expo) — migration 0002
-- 1) Privacidade "Só meu": is_private + updated_at nas tabelas sincronizadas.
-- 2) Módulo Compras: shopping_lists, shopping_items, purchase_history,
--    pantry_items, wishlist_items, price_history.
-- Aplicar DEPOIS da 0001: supabase db push (ou SQL Editor).
-- Pré-requisito do RLS: Supabase Auth com 2 usuários (Marcos e Rhayanne)
-- e linhas em households + household_members. Sem auth.uid(), o RLS
-- bloqueia tudo — é o comportamento seguro.

-- ---------- 1) is_private / updated_at ----------
alter table tasks add column if not exists is_private boolean not null default false;
alter table tasks add column if not exists private_owner text check (private_owner in ('marcos','rhayanne'));
alter table tasks add column if not exists updated_at timestamptz not null default now();

alter table events add column if not exists is_private boolean not null default false;
alter table events add column if not exists private_owner text check (private_owner in ('marcos','rhayanne'));
alter table events add column if not exists updated_at timestamptz not null default now();

alter table habits add column if not exists is_private boolean not null default false;
alter table habits add column if not exists private_owner text check (private_owner in ('marcos','rhayanne'));
alter table habits add column if not exists updated_at timestamptz not null default now();

alter table goals add column if not exists is_private boolean not null default false;
alter table goals add column if not exists private_owner text check (private_owner in ('marcos','rhayanne'));
alter table goals add column if not exists updated_at timestamptz not null default now();

alter table bills add column if not exists is_private boolean not null default false;
alter table bills add column if not exists private_owner text check (private_owner in ('marcos','rhayanne'));
alter table bills add column if not exists updated_at timestamptz not null default now();

-- Saúde: sempre privada. A coluna person já existe (dono do registro).
-- Nenhum outro membro pode ler: ver a política abaixo.
alter table health_logs add column if not exists updated_at timestamptz not null default now();

-- Anotações (notas): privadas por padrão.
create table if not exists notes (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  person text not null check (person in ('marcos','rhayanne')),
  title text not null,
  body text not null default '',
  is_private boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Função: qual é o "person" do usuário logado neste domicílio?
create or replace function my_person(h uuid) returns text as $$
  select person from household_members
  where household_id = h and user_id = auth.uid()
  limit 1;
$$ language sql stable security definer;

-- RLS de privacidade: item privado só é visível para o dono.
-- Substitui a política genérica de membro nas tabelas com is_private.
do $$
declare t text;
begin
  for t in select unnest(array['tasks','events','habits','goals','bills']) loop
    execute format('drop policy if exists membros_do_domicilio on %I', t);
    execute format($p$
      create policy membros_ou_privado on %I for all using (
        is_household_member(household_id)
        and (not is_private or private_owner = my_person(household_id))
      ) with check (
        is_household_member(household_id)
        and (not is_private or private_owner = my_person(household_id))
      )
    $p$, t);
  end loop;
end $$;

-- Saúde: só o dono (person) lê/escreve os próprios registros.
alter table health_logs enable row level security;
drop policy if exists membros_do_domicilio on health_logs;
create policy saude_so_do_dono on health_logs for all using (
  is_household_member(household_id) and person = my_person(household_id)
) with check (
  is_household_member(household_id) and person = my_person(household_id)
);

-- Notas: só o dono.
alter table notes enable row level security;
create policy notas_so_do_dono on notes for all using (
  is_household_member(household_id) and person = my_person(household_id)
) with check (
  is_household_member(household_id) and person = my_person(household_id)
);

-- ---------- 2) Compras ----------
create table if not exists shopping_lists (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  name text not null,
  icon text not null default '📋',
  is_custom boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists shopping_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  list_id text not null, -- 'mercado' | 'farmacia' | 'quitanda' | 'limpeza' | id de lista custom
  name text not null,
  qty numeric,
  unit text check (unit in ('kg','g','L','ml','mg','un')),
  price numeric(10,2),
  store text,
  bought boolean not null default false,
  bought_at date,
  month text not null, -- "2026-12"
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists purchase_history (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  item_name text not null,
  list_id text not null,
  qty numeric,
  unit text,
  price numeric(10,2),
  store text,
  date date not null,
  created_at timestamptz not null default now()
);

create table if not exists pantry_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  name text not null,
  list_id text not null,
  qty numeric,
  unit text,
  cycle_days int not null default 30,
  last_bought_at date not null,
  last_asked_at date,
  dismissed_until date,
  updated_at timestamptz not null default now(),
  unique (household_id, name)
);

create table if not exists wishlist_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  name text not null,
  target_price numeric(10,2),
  average_price numeric(10,2),
  lowest_price numeric(10,2),
  lowest_store text,
  offer_url text,
  source text check (source in ('mercado-livre','shopee','amazon','magalu','ifood','outro')),
  below_average boolean not null default false,
  last_checked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists price_history (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  wishlist_id uuid not null references wishlist_items(id) on delete cascade,
  price numeric(10,2) not null,
  store text not null,
  checked_at timestamptz not null default now()
);

-- RLS das tabelas de Compras: membros do domicílio (compras são do casal).
do $$
declare t text;
begin
  for t in select unnest(array['shopping_lists','shopping_items','purchase_history','pantry_items','wishlist_items','price_history','notes']) loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists membros_do_domicilio on %I', t);
    if t <> 'notes' then
      execute format('create policy membros_do_domicilio on %I for all using (is_household_member(household_id))', t);
    end if;
  end loop;
end $$;
