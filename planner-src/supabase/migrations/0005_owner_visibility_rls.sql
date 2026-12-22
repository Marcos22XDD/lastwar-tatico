-- Planner do Casal (Expo) — migration 0005
-- Privacidade P0-2: o `owner` ("Para quem é?") passa a valer no servidor.
-- Até aqui o RLS (0002) só barrava o "Só meu" do outro parceiro; uma
-- tarefa `owner = 'marcos'` não privada voltava do servidor para a
-- Rhayanne e só o filtro do cliente a escondia. Agora o banco também
-- só devolve o que o usuário autenticado pode ver.
-- Aplicar DEPOIS da 0004 (ordem: 0001 → 0002 → 0003 → 0004 → 0005 → 0006).
-- Pré-requisito igual ao da 0002: Supabase Auth
-- com 2 usuários (Marcos e Rhayanne) e linhas em households +
-- household_members. Sem auth.uid(), o RLS bloqueia tudo — é o
-- comportamento seguro, e o app segue em modo local (AsyncStorage).
--
-- Leitura (USING): o usuário só lê linhas do domicílio que são 'ambos',
-- dele, ou sem `owner` (dado antigo — no cliente, vira 'ambos'), E que
-- não sejam "Só meu" de outra pessoa. Hábitos não têm 'ambos' (`owner`
-- é sempre uma pessoa): sem `owner` conhecido, o servidor não devolve
-- para ninguém (fail closed); o cliente infere o dono do perfil salvo.
-- Escrita (WITH CHECK): qualquer membro pode criar tarefa para o outro
-- ("Para Rhayanne"), mas um item "Só meu" só pode ter o próprio usuário
-- como `private_owner`. Consequência aceita: quem não vê a tarefa não
-- consegue marcá-la como feita no servidor — a tela só mostra o que
-- pode ver, então não há botão para isso.
-- Contas (`bills`): `payer` é quem paga, não quem vê — as contas do mês
-- são do casal e seguem com a política antiga (só o "Só meu" barra).
-- Desejos (`wishlist_items`): sem `owner`, só "Só meu" (política da 0003).
-- Notas e saúde: só o dono (políticas da 0002). Nada muda nessas tabelas.

-- Garante a coluna `owner` onde ela pode faltar (a 0001 não está no
-- repositório). Se já existe, é no-op. Dado antigo sem `owner` = 'ambos'.
alter table tasks add column if not exists owner text not null default 'ambos'
  check (owner in ('ambos','marcos','rhayanne'));
alter table events add column if not exists owner text not null default 'ambos'
  check (owner in ('ambos','marcos','rhayanne'));
alter table goals add column if not exists owner text not null default 'ambos'
  check (owner in ('ambos','marcos','rhayanne'));

-- ---------- tasks / events / goals ----------
do $$
declare t text;
begin
  for t in select unnest(array['tasks','events','goals']) loop
    execute format('drop policy if exists membros_ou_privado on %I', t);
    execute format($p$
      create policy membros_responsavel_ou_privado on %I for all using (
        is_household_member(household_id)
        and (owner is null or owner = 'ambos' or owner = my_person(household_id))
        and (not is_private or private_owner = my_person(household_id))
      ) with check (
        is_household_member(household_id)
        and (owner is null or owner in ('ambos','marcos','rhayanne'))
        and (not is_private or private_owner = my_person(household_id))
      )
    $p$, t);
  end loop;
end $$;

-- ---------- habits: `owner` é uma pessoa, nunca 'ambos' ----------
drop policy if exists membros_ou_privado on habits;
create policy membros_responsavel_ou_privado on habits for all using (
  is_household_member(household_id)
  and owner = my_person(household_id)
  and (not is_private or private_owner = my_person(household_id))
) with check (
  is_household_member(household_id)
  and owner in ('marcos','rhayanne')
  and (not is_private or private_owner = my_person(household_id))
);
