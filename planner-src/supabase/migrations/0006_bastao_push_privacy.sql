-- Planner do Casal (Expo) — migration 0006
-- Privacidade do Passa o Bastão no servidor + RLS que faltava.
-- Aplicar DEPOIS da 0005 (ordem: 0001 → 0002 → 0003 → 0004 → 0005 → 0006).
--
-- O QUE ESTAVA ERRADO (P2-12):
-- 1) `chore_step_runs` (criada na 0001, no app Next.js) NÃO tinha RLS
--    habilitado — a 0001 só ligou o RLS nas tabelas da lista dela, e
--    `chore_step_runs` ficou de fora. Sem RLS, qualquer chave anon
--    lia/escrevia todas as etapas de todos os domicílios.
-- 2) `chore_step_runs` NÃO tinha `is_private`: a Edge Function
--    push-handoff não conseguia saber se a etapa era "Só meu" — e o
--    corpo do push incluía o título da etapa. Etapa privada vazava
--    para o celular do outro parceiro.
-- 3) `device_tokens`: qualquer membro lia o token do outro. O token
--    Expo Push permite mandar push direcionado; cada um só deve ver
--    o próprio (a Edge Function usa service_role e continua lendo
--    todos — o RLS não a afeta).
-- 4) `chore_template_steps` (0001) também não tinha `is_private`,
--    embora o tipo ChoreTemplateStep tenha o campo — sem a coluna,
--    uma sincronização futura de templates vazaria o título da etapa
--    privada. A coluna é criada aqui; o app ainda não sincroniza
--    templates (ver docs/SETUP.md).
--
-- O cliente AINDA NÃO escreve chore_runs/chore_step_runs (o run do
-- Bastão vive só no AsyncStorage) — esta migration prepara o esquema
-- e a privacidade para quando a sincronização do Bastão existir.
-- Sem ela, o push-handoff consultava tabelas sem a coluna e sem RLS.

-- ---------- 1) chore_step_runs: is_private + RLS ----------
alter table chore_step_runs add column if not exists is_private boolean not null default false;

alter table chore_step_runs enable row level security;
drop policy if exists membros_do_domicilio on chore_step_runs;
drop policy if exists membros_ou_privado on chore_step_runs;
-- Membro do domicílio vê a etapa, EXCETO a etapa "Só meu" do outro:
-- privada só é visível para o responsável (holder). O `holder` é a
-- pessoa da etapa; `my_person(household_id)` é quem está logado.
create policy membros_ou_privado on chore_step_runs for all using (
  exists (
    select 1 from chore_runs r
    where r.id = chore_step_runs.run_id
      and is_household_member(r.household_id)
      and (not chore_step_runs.is_private or chore_step_runs.holder = my_person(r.household_id))
  )
) with check (
  exists (
    select 1 from chore_runs r
    where r.id = chore_step_runs.run_id
      and is_household_member(r.household_id)
      and (not chore_step_runs.is_private or chore_step_runs.holder = my_person(r.household_id))
  )
);

-- ---------- 2) chore_template_steps: is_private + RLS ----------
alter table chore_template_steps add column if not exists is_private boolean not null default false;

alter table chore_template_steps enable row level security;
drop policy if exists membros_do_domicilio on chore_template_steps;
create policy membros_do_domicilio on chore_template_steps for all using (
  exists (
    select 1 from chore_templates t
    where t.id = chore_template_steps.template_id
      and is_household_member(t.household_id)
  )
) with check (
  exists (
    select 1 from chore_templates t
    where t.id = chore_template_steps.template_id
      and is_household_member(t.household_id)
  )
);

-- ---------- 3) device_tokens: cada um só vê o próprio token ----------
drop policy if exists membros_do_domicilio on device_tokens;
create policy proprio_token on device_tokens for all using (
  is_household_member(household_id) and person = my_person(household_id)
) with check (
  is_household_member(household_id) and person = my_person(household_id)
);
