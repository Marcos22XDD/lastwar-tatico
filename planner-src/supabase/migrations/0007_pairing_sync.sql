-- 0007 — Sincronização por pareamento (22/12/2026)
-- Tabelas acessíveis SOMENTE pela Edge Function planner-sync
-- (service_role). RLS ligado e nenhuma policy: anon/authenticated
-- não leem nem escrevem nada diretamente.
create extension if not exists pgcrypto;

create table if not exists public.planner_households (
  id uuid primary key default gen_random_uuid(),
  code_hash text unique,
  code_expires_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.planner_devices (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.planner_households(id) on delete cascade,
  person text not null check (person in ('marcos', 'rhayanne')),
  token_hash text not null unique,
  push_subscription jsonb,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index if not exists planner_devices_household_idx
  on public.planner_devices (household_id);

create table if not exists public.planner_shared_docs (
  household_id uuid primary key references public.planner_households(id) on delete cascade,
  rev bigint not null default 0,
  doc jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.planner_devices(id) on delete set null
);

create table if not exists public.planner_attempts (
  id bigint generated always as identity primary key,
  kind text not null,
  ip_hash text not null,
  attempted_at timestamptz not null default now()
);
create index if not exists planner_attempts_idx
  on public.planner_attempts (kind, ip_hash, attempted_at desc);

-- Segredos do servidor (ex.: par VAPID do web push). Só service_role.
create table if not exists public.planner_secrets (
  name text primary key,
  value jsonb not null,
  created_at timestamptz not null default now()
);

alter table public.planner_households enable row level security;
alter table public.planner_devices enable row level security;
alter table public.planner_shared_docs enable row level security;
alter table public.planner_attempts enable row level security;
alter table public.planner_secrets enable row level security;
-- Nenhuma policy de propósito: sem service_role, nada passa.
