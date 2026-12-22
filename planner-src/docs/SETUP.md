# Setup — Planner do Casal (Expo)

## 1. O que o Marcos precisa enviar / criar

| Item | Onde | Observação |
|---|---|---|
| Supabase Project URL + anon key | supabase.com/dashboard → Settings → API | **Nunca** a `service_role` |
| Chave Gemini API | Google AI Studio (aistudio.google.com) → Get API key | Plano gratuito, sem cartão; vai como secret, nunca no app |
| Conta Apple Developer | developer.apple.com | US$ 99/ano — só quando for submeter |
| Conta Google Play | play.google.com/console | US$ 25 único — só quando for submeter |
| Projeto Firebase (opcional, iOS push) | console.firebase.google.com | Só se o push iOS via APNs precisar de Firebase; o Expo Push já resolve a entrega via EAS na maioria dos casos |

## 2. Supabase — passo a passo

1. Crie o projeto `planner-do-casal` (plano gratuito, região mais próxima).
2. SQL Editor → rode as migrations **nesta ordem** (a 0001 é do app Next.js, na pasta vizinha):
   `../planner-do-casal-app/supabase/migrations/0001_initial.sql`, depois `supabase/migrations/0002_private_and_shopping.sql`, `supabase/migrations/0003_conscious_buying.sql`, `supabase/migrations/0004_positive_reinforcement.sql`, `supabase/migrations/0005_owner_visibility_rls.sql` e `supabase/migrations/0006_bastao_push_privacy.sql`.
   A 0006 é obrigatória para o push do Bastão: sem ela, `chore_step_runs` não tem a coluna `is_private` nem RLS, e a função `push-handoff` falha fechada (não envia nada).
3. Authentication → Users → crie os usuários de Marcos e Rhayanne (e-mail + senha de cada um).
4. SQL Editor → crie o domicílio e os membros (substitua os UUIDs dos usuários criados):
   ```sql
   insert into households (name) values ('Nossa casa') returning id;
   insert into household_members (household_id, user_id, person)
   values ('<HOUSEHOLD_ID>', '<UUID_MARCOS>', 'marcos'),
          ('<HOUSEHOLD_ID>', '<UUID_RHAYANNE>', 'rhayanne');
   ```
   Anote o UUID do domicílio: o app precisa dele (ver item 5).
5. No app, o login é por e-mail/senha do Supabase Auth — tela **Conta e sincronização** (Mais → Conta e sincronização, ou Configurações → Sincronização → Entrar na conta). O store resolve o domicílio do usuário logado via `household_members` e usa esse UUID no sync; o seletor de perfil (Marcos/Rhayanne) continua local — o login é do domicílio, não de quem segura o celular. Se a conta não estiver vinculada a nenhum domicílio, o app avisa na própria tela de login e segue local.

## 3. Edge Functions + agendadores

```bash
supabase functions deploy parse-receipt
supabase functions deploy price-check
supabase functions deploy push-handoff
supabase secrets set GEMINI_API_KEY='...' PRICE_CHECK_SECRET='...' HANDOFF_SECRET='...'
```

- `push-handoff`: chamar a cada 1 min (pg_cron ou GitHub Actions com `curl` + header `x-handoff-secret`).
- `price-check`: chamar 1x/dia (mesmo mecanismo, header `x-price-secret`).

## 4. O que sincroniza hoje, o que NÃO sincroniza e o que ainda falta

Estado em 2026-12-08 (P2-12). Sem Supabase configurado, o app funciona 100% em modo local (AsyncStorage) — nada quebra, e a tela Configurações mostra "Sincronização desligada".

### Sincroniza (com Supabase + login — ainda não testado com dois celulares)

| Dado | Como | Privacidade |
|---|---|---|
| Tarefas (criar, concluir/desmarcar, apagar) | upsert/delete em `tasks` + load inicial e Realtime | "Só meu" **nunca sai do aparelho** (P2-12); o resto segue o RLS 0005 (`owner` + privado) |
| Itens de compra (criar, marcar comprado, apagar) | upsert/delete em `shopping_items` | Compras são do casal; sem "Só meu" |
| Desejos (criar, apagar) | upsert/delete em `wishlist_items` | "Só meu" **nunca sai do aparelho** (P2-12); o resto segue o RLS 0003 |
| Configurações da Compra Consciente + cofrinho | upsert do JSON em `conscious_settings` | Pacto do casal, compartilhado por desenho |
| Bastão — run ativo (P2-12, fix-up) | upsert do run em `chore_runs` + etapas em `chore_step_runs` a cada mudança; o outro celular adota o run (load + Realtime); ao terminar/cancelar, a linha é apagada do servidor | Run **todo privado não sobe** (nem o `template_name`); etapa "Só meu" nunca vira linha; run/etapa com id fora do formato UUID (criado antes desta versão) fica só local. O run adotado é atualizado pelo servidor; o run próprio nunca é sobrescrito |

Regras do merge (P2-12): ao abrir o app, o servidor **não substitui** o estado local — é união por id (o servidor vence no conflito do mesmo id; o que só existe no aparelho continua). Antes, abrir com Supabase apagava tarefas criadas offline. Limitação honesta: sem tombstones, apagar **offline** não apaga no servidor — o item volta no próximo load. Apagando online, propaga.

### NÃO sincroniza (fica só no aparelho, mesmo com Supabase)

- Bastão: templates e histórico — só o **run ativo** sincroniza (ver tabela acima). Sem o run no servidor, o push da `push-handoff` não dispara: ela consulta `chore_step_runs`.
- Agenda, hábitos (+ registros), metas, contas, saúde, notas — nunca saem do aparelho. As tabelas e o RLS existem (0001/0002/0005), mas o store não faz push nem load delas. Saúde e notas são privadas por desenho e nunca devem sincronizar sem uma decisão explícita do casal.
- Preços de desejos (`recordPrice`), PIPA, aprovações, decisões de desejo, contribuições do cofrinho fora do JSON de settings — ficam locais (o `price-check` escreve `price_history` direto no servidor, mas o app não lê de volta).
- Contribuições do cofrinho vão dentro do JSON de `conscious_settings`, não na tabela `cofrinho_contributions` (que existe mas nunca é escrita pelo cliente).

### Privacidade — o que nunca sai do aparelho

- "Só meu" (tarefas e desejos): o app nem envia a linha (P2-12) — antes, ela subia com `is_private` e só o RLS a escondia do outro. O RLS continua como 2ª camada.
- Saúde e notas: nunca enviadas.
- Push do Bastão: etapa "Só meu" nunca vira push — a `push-handoff` pula a etapa e a marca como avisada (P2-12; antes, o título da etapa ia no corpo do push para o outro celular). O alarme local no próprio aparelho continua funcionando e já escondia o título (ver `notificationContent.ts`).
- Exportar backup (Configurações) inclui os privados — é o backup do próprio aparelho, compartilhado só por quem o usuário escolher.

### O que o Marcos ainda precisa fornecer / fazer

1. **Supabase**: criar o projeto `planner-do-casal`, aplicar as migrations 0001→0006 na ordem, criar os 2 usuários no Auth + domicílio e membros, e passar a URL + anon key (nunca `service_role`). Sem isso, tudo fica local — o que é o estado atual do celular dele.
2. **Tela de login (existe desde o fix-up P2-12)**: Mais → Conta e sincronização (`app/login.tsx`), com entrar/criar conta/sair e o estado honesto quando não há Supabase ou domicílio vinculado. O que ainda falta testar de verdade: login contra um projeto real (sessão persistida em AsyncStorage) e os dois usuários.
3. **Sincronização do Bastão (existe no cliente desde o fix-up P2-12)**: o run ativo espelha em `chore_runs`/`chore_step_runs` (só etapas não privadas, com `is_private`) e o outro celular adota o run via load + Realtime. O que ainda falta testar de verdade: os dois celulares com o mesmo run (ver "Teste de dois celulares", passo 6).
4. **Registro do token push (ligado desde o fix-up P2-12)**: `registerPushToken` é chamado uma vez por sessão, depois do login, com o `person` do vínculo — e só registra com projectId EAS real (o placeholder `00000000-…` faz a função retornar sem registrar). Falta o projectId real (`eas init`) + APNs para o push chegar no iPhone.
5. **Gemini API key** (Google AI Studio, gratuita): como secret `GEMINI_API_KEY` — só para a leitura de nota fiscal. Sem ela, a leitura cai para o preenchimento manual.
6. **EAS / push**: `eas init` (preenche o projectId real em `app.json`), configurar APNs para iOS (EAS Credentials → Push Notifications), deploy das 3 Edge Functions + secrets (`HANDOFF_SECRET`, `PRICE_CHECK_SECRET`, `GEMINI_API_KEY`) e agendar `push-handoff` a cada 1 min e `price-check` 1x/dia.
7. **Contas das lojas** (só na hora de publicar): Apple Developer US$ 99/ano, Google Play US$ 25 único, bundle ID real.

### Teste de dois celulares (só depois dos itens 1–4 e 6)

1. Nos dois celulares, faça login (um como Marcos, outro como Rhayanne) e confirme em Mais: bolinha verde "Sincronizado com o Supabase".
2. Celular A (Marcos): crie a tarefa "Teste sync — comprar pão" (Para: ambos). Celular B (Rhayanne): feche e reabra o app (ou aguarde o Realtime) — a tarefa aparece.
3. Celular B: marque a tarefa como feita. Celular A: reabra Tarefas — aparece feita.
4. Celular A: crie uma tarefa "Só meu" (ex.: "Surpresa para a Rhayanne"). Celular B: não aparece em lugar nenhum — nem em Tarefas, nem em Hoje, nem em "Só meu".
5. Celular A: apague a tarefa de teste. Celular B: reabra — sumiu (não "ressuscitou").
6. Bastão entre dois celulares: **código pronto, não testado ao vivo** (falta o projeto Supabase real + os dois celulares). O que funciona hoje: o alarme local no celular de quem iniciou a tarefa, com app fechado. Para testar: celular A (Marcos, logado) inicia um Bastão; celular B (Rhayanne, logada) reabre o app — o run aparece na aba Bastão com o timer; celular B conclui a etapa — celular A vê a próxima etapa. O push para o outro celular quando a tolerância vence só existe depois do passo 6 (EAS + APNs) e do agendamento da `push-handoff`.
7. Offline: desligue a internet no celular A, crie uma tarefa, reabra o app — a tarefa continua lá (o load do servidor não apaga o local — P2-12).

## 5. EAS / lojas

```bash
npm install -g eas-cli
eas login
eas init
eas build --profile preview --platform android   # APK de teste
eas build --profile production --platform all
```

- Troque `dev.andejo.plannerdocasal` por um bundle ID real antes de submeter.
- iOS: no EAS, configure as credenciais (o EAS gera o certificado e o perfil; o APNs é configurado em Credentials → Push Notifications).

## 6. Testar com Expo Go

```bash
npm install
npx expo start
```

Abra o QR no Expo Go. Teste: trocar de perfil (Marcos/Rhayanne), iniciar um Bastão com duração curta (edite o template no código ou aguarde), Compras → adicionar item, Ler Nota (sem chave Gemini, cai para manual), Gerar Lista do Mês (sem histórico, a proposta vem vazia — é o comportamento correto), Desejos → registrar um preço e ver a média.
