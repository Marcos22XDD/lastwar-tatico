# Planner do Casal — Expo

Planner para casais em **React Native + Expo**, com sincronização no
Supabase. Agenda, tarefas, hábitos, metas, contas do mês, saúde e o
**Passa o Bastão** (tarefas domésticas com timer compartilhado e
encadeado), mais o módulo novo de **Compras**: listas colaborativas,
leitura de nota fiscal, gerador da lista do mês, despensa inteligente
e monitoramento de preço.

Feito para Marcos e Rhayanne, em português, mobile-first. Pensado para
escalar para outros casais: um domicílio, dois membros, dados isolados
por RLS no Supabase.

"> **Status (22/12/2026): NO AR como PWA** em
> https://marcos22xdd.github.io/lastwar-tatico/planner/ — abre nos dois
> iPhones e adiciona à tela inicial. Sincronização entre os dois
> celulares ligada (pareamento por código, Supabase free + Edge
> Function `planner-sync`); "Só meu"/saúde/notas nunca saem do
> aparelho. Detalhes, limites e rotas iOS sem loja em
> `docs/ESTADO-2026-12-22.md`.
>
> **SDK do Expo: 58** (atualizado em 2026-12-07, porque o Expo Go do
> iPhone do Marcos é SDK 58 e recusava o projeto em SDK 54:
> "Project is incompatible with this version of Expo Go"). Versões:
> expo ~58.1.1, react-native 0.88.1, react 19.3.0, expo-router
> ~58.0.34, TypeScript ~6.0.3. Na migração, o plugin
> `expo-router/babel` foi removido do `babel.config.js` — ele não
> existe mais no expo-router do SDK 58 e quebrava o export
> (`ERR_PACKAGE_PATH_NOT_EXPORTED`); o `babel-preset-expo` já cobre
> o necessário. O `tsconfig.json` ganhou `"ignoreDeprecations": "6.0"`
> porque o TypeScript 6 marca `baseUrl` como depreciado (o `baseUrl`
> continua necessário para o alias `@/*`).

Este projeto **não** substitui o app Next.js/Capacitor em
`../planner-do-casal-app/` — ele é a migração para Expo, pedida pelo
Marcos porque o build na nuvem (EAS) resolve o problema do Gradle/APK
e deixa o app a um passo da loja, para iPhone e Android com o mesmo
código.

## O que tem aqui

- `app/` — telas (Expo Router): Hoje, Bastão, Compras, Tarefas, Mais
  (Agenda, Hábitos, Metas, Contas, Saúde, Só meu, Configurações,
  Privacidade).
- `src/lib/` — lógica: `types.ts`, `store.tsx` (estado + AsyncStorage +
  sync Supabase), `alarm.ts` (regras do timer, testadas), `notifications.ts`
  (expo-notifications + Expo Push), `supabase.ts`, `seed.ts`,
  `choreTemplates.ts`, `categorize.ts` (dicionário local), `pantry.ts`
  (despensa), `pricing.ts` (monitoramento de preço), `shopping.ts`
  (gerador da lista do mês), `gemini.ts` (IA via Edge Function),
  `conscious-buying.ts` (Compra Consciente — resfriamento, PIPA,
  cofrinho, veredito "Cabe ou não cabe", detector de coisinhas),
  `positive.ts` (reforço positivo — Vitórias, "O que te fisgou?" /
  Radar do desejo, "Já se pagou?"),
  `monetization.ts` (Premium — stub).
- `supabase/migrations/0002_private_and_shopping.sql` — `is_private` +
  `updated_at` e as tabelas de Compras, com RLS de privacidade.
- `supabase/migrations/0003_conscious_buying.sql` — Compra Consciente:
  status de resfriamento nos desejos, configurações do pacto e cofrinho.
- `supabase/migrations/0004_positive_reinforcement.sql` — reforço
  positivo: gatilho do desejo ("O que te fisgou?") e origem da
  contribuição do cofrinho (guardado / desistiu / manual).
- `supabase/migrations/0005_owner_visibility_rls.sql` — o `owner` ("Para quem é?") passa a valer no servidor (RLS), não só no filtro do cliente.
- `supabase/migrations/0006_bastao_push_privacy.sql` — `is_private` em `chore_step_runs` (+ RLS que faltava na 0001), `is_private` em `chore_template_steps` e `device_tokens` só visível para o dono do token.
- `supabase/functions/` — `parse-receipt` (Gemini), `price-check`
  (preços 1x/dia), `push-handoff` (Expo Push do Bastão).
- `docs/` — setup, monetização e o que ainda falta do Marcos.

## Inspiração — e o que foi melhorado

O módulo Compras foi inspirado nos prints do app de lista de compras
que o Marcos fez no Gemini (cabeçalho verde “Nossa Lista”, abas
Compras / Consumo & Economia / Desejos, “Ler Nota / Print”, “Gerar
Lista do Mês”, “Comparar: Físico vs Online vs iFood”). Melhorias
nesta versão:

- Sem lista suspensa ao digitar o produto: a lista aberta manda, ou o
  dicionário local categoriza (Dorflex → Farmácia). A IA só entra
  quando o casal pede.
- A nota fiscal é revisada pelo casal antes de dar baixa — nada entra
  na lista sem confirmação.
- O radar de economia é honesto: compara o preço que o casal já pagou
  no físico com o menor preço monitorado online. iFood e Amazon não
  têm preço ao vivo na v1 (ver `src/lib/pricing.ts`).
- Preço só existe se veio de API oficial ou foi digitado pelo casal.
  Nada de raspagem de site, nada de preço inventado pela IA.

## Compra Consciente — pacto do casal, sem culpa

Todo desejo não essencial entra em **resfriamento** antes de poder ser
comprado (Desejos → "Decidir juntos"). A mesma regra vale para os dois;
o app adia e aconselha — nunca bloqueia uma compra fora do app. O casal
decide. Essenciais (remédio, reparo urgente, básico da casa) são sempre
isentos — marque-os como "Essencial" na lista de compras.

- **Regra dos 7 dias** (padrão): o desejo espera 7 dias; depois o app
  pergunta se ainda querem e se cabe no orçamento.
- **Escalonada** (opcional): até R$ 50 = 24h; R$ 50–200 = 7 dias; acima
  de R$ 200 = 30 dias. Limites configuráveis.
- **PIPA**: checklist de 4 perguntas na liberação — Preciso?
  Imediatamente? Posso pagar à vista sem apertar os fixos? É o menor
  preço? Inspirado no método PIPA, de Nádia Pace (adaptação genérica,
  não é o curso dela).
- **Cofrinho do Casal**: pote compartilhado para UM objetivo por vez,
  com contribuição mensal combinada. Inspirado nas poupanças coletivas
  africanas (tontine, chama, esusu, susu, likelemba, njangi, abotas) e
  nas VSLA — adaptado para 2 pessoas, não é uma rotação multi-pessoa.
- **Resumo + veredito "Cabe ou não cabe"**: na decisão, o app mostra o
  mês passado (entradas, saídas, saldo, coisinhas) e o orçamento de
  desejos. Verde = cabe; Amarelo = cabe, mas aperta; Vermelho = não
  cabe este mês. Sem renda informada, não há veredito inventado.
- **Detector de "coisinhas"**: total e quantidade de compras pequenas
  não essenciais no mês, com teto combinado. Ao bater o teto, só um
  lembrete gentil — nunca bloqueio.
- **Aprovação em dupla** (opcional, desligada): acima de um valor, os
  dois precisam tocar em "concordo".
- **"Desistiu" soma no total economizado** do casal, exibido em Desejos.
- **Reforço positivo — Vitórias, "O que te fisgou?" / Radar do desejo,
  "Já se pagou?"** (grátis para sempre): ao adicionar um desejo, o casal
  pode tocar em "O que te fisgou?" (Tédio, Estresse, Promoção, rede
  social…) — opcional, um toque, pode pular. O "Radar do desejo" mostra
  o padrão da semana, sem culpa e sem apontar quem. "Já se pagou?" é o
  pague-se primeiro: guardar pouco todo mês (padrão R$ 20) no dia do
  pagamento — o botão "Guardei" só registra a intenção, a transferência
  acontece no banco do casal. Desistir de um desejo mostra o total
  economizado, a sequência gentil de dias sem impulso (se quebrar, tudo
  bem, recomeçar faz parte) e o botão "Jogar no cofrinho".
- Tudo em Configurações → Compra Consciente. O núcleo (regra dos 7 dias
  + resumo + veredito) é gratuito para sempre; o Premium (stub) só
  poderia liberar lembretes ilimitados e relatórios avançados.

## Rodar com Expo Go (teste, sem build)

**SDK 58 — o Expo Go do iPhone precisa ser o atual (SDK 58).** No PC
(Windows), com o Node.js LTS instalado:

```bash
# 1. Baixe o ZIP do projeto e extraia (não rode de dentro do ZIP)
# 2. No terminal, entre na pasta extraída:
cd C:\Users\marco\Desktop\planner-do-casal-expo\planner-do-casal-expo
# 3. Instale as dependências (só na primeira vez, demora alguns minutos):
npm install
# 4. Ligue o servidor de teste:
npx expo start
# Escaneie o QR com a câmera do iPhone (mesma Wi-Fi do PC) e abra no Expo Go.
# Se aparecer a pergunta de login do Expo, escolha "Proceed anonymously"
# (seta para baixo + Enter).
```

Se der o erro de SDK incompatível ("Project is incompatible... SDK
58.0.0 ... uses SDK 54"), o ZIP está desatualizado — baixe o ZIP novo
desta versão (SDK 58) e repita o `npm install`. Não dá para instalar
uma versão antiga do Expo Go no iPhone; só a mais recente funciona.

Sem Supabase, o app funciona em **modo local** (dados no aparelho).
Com Supabase, copie `.env.example` para `.env` e preencha:

```bash
cp .env.example .env   # EXPO_PUBLIC_SUPABASE_URL + EXPO_PUBLIC_SUPABASE_ANON_KEY
```

## Supabase — setup

```bash
# 1. Crie o projeto em https://supabase.com/dashboard (plano gratuito)
# 2. Aplique as migrations (0001 do app Next.js + 0002/0003/0004/0005/0006 daqui)
supabase db push
#    ou cole o SQL no SQL Editor, na ordem 0001 → 0002 → 0003 → 0004 → 0005 → 0006
# 3. Crie 2 usuários no Auth (Marcos e Rhayanne) e as linhas em
#    households + household_members (ver docs/SETUP.md)
# 4. Edge Functions
supabase functions deploy parse-receipt
supabase functions deploy price-check
supabase functions deploy push-handoff
supabase secrets set GEMINI_API_KEY='sua-chave-do-google-ai-studio'
supabase secrets set PRICE_CHECK_SECRET='gere-uma-senha-longa'
supabase secrets set HANDOFF_SECRET='gere-outra-senha-longa'
supabase secrets set ML_ACCESS_TOKEN='token-do-app-mercado-livre'
supabase secrets set SHOPEE_APP_ID='...' SHOPEE_SECRET='...'
```

Nunca coloque a `service_role` no app nem a chave do Gemini no app —
elas vivem só como secrets do Supabase.

## Build com EAS (APK / AAB / IPA na nuvem)

```bash
npm install -g eas-cli
eas login
eas init            # preenche o projectId em app.json
eas build --profile preview --platform android   # APK para testar
eas build --profile production --platform all    # AAB + IPA para as lojas
eas submit --platform android   # depois de criar a conta Google Play
eas submit --platform ios       # depois de criar a conta Apple Developer
```

O `appId` atual (`dev.andejo.plannerdocasal`) é um **PLACEHOLDER** —
troque pelo bundle ID / application ID real antes de submeter.

## Verificar

```bash
npm test          # testes da lógica (vitest): alarme, despensa, preço, gerador, compra consciente
npm run typecheck # tsc --noEmit
npx expo export   # exporta o bundle (web) para checar o build
```

**Testar a Compra Consciente no Expo Go:** Compras → Desejos → adicione
"Airfryer" com alvo R$ 120 — ele entra em "Em resfriamento" com a
contagem de 7 dias. Em Configurações → Compra Consciente, troque a técnica
para "Escalonada" e veja o prazo mudar (R$ 120 = 7 dias; mude o alvo para
R$ 30 e vira 24h). Para ver o veredito, informe a renda do mês em
Configurações e cadastre uma conta fixa + uma compra no mês passado
(Contas → Resumo do mês passado mostra os números).

**Testar o reforço positivo no Expo Go:** ao adicionar o desejo, toque em
"O que te fisgou?" (ex.: Promoção). Depois, toque em "💚 Desistir —
economizei" e veja o total em Vitórias subir, com a opção "🏺 Jogar no
cofrinho". Em Compras → Desejos ou Contas, o "📡 Radar do desejo" mostra
o gatilho mais comum da semana. Em Configurações → Compra Consciente,
defina "Guardar por mês" (padrão R$ 20) e o dia do pagamento; depois, em
Desejos → Vitórias, toque em "Guardei R$ 20" e veja a barra de progresso
e os marcos de 25% / 50% / 75% / 100%.

## O alarme com o app fechado — resumo

1. **Notificação local:** ao iniciar uma etapa, o celular agenda o
   alarme para a hora do fim. O sistema operacional dispara mesmo com
   o app fechado. Funciona sem servidor.
2. **Push do servidor (Expo Push):** se ninguém concluir em 5 min
   (na hora, se urgente), a Edge Function `push-handoff` envia o push
   para o outro parceiro. Precisa de APNs configurado no EAS para o
   iPhone (ver `docs/SETUP.md`). **Código pronto, não testado ao vivo:**
   o cliente já escreve o run do Bastão no servidor, a tela de login
   existe e o token push é registrado depois do login — falta o projeto
   Supabase real, o projectId EAS e o APNs para o push chegar. A
   privacidade já está pronta (migration 0006: etapa "Só meu" nunca
   vira push) e o passo a passo do que falta está em `docs/SETUP.md` §4.

## Custo — caminho R$ 0

| Camada | Plano gratuito | Quando começa a custar |
|---|---|---|
| Supabase | Free tier (banco, Auth, Realtime, Edge Functions) | Uso acima do free tier |
| Gemini API | Free tier (Google AI Studio, sem cartão) | Acima dos limites por dia/minuto |
| EAS Build | Free tier (builds limitados/mês) | Builds frequentes / produção pesada |
| Expo Push | Grátis | — |

Nada aqui exige cartão para começar. Custos só crescem com uso real.

## Monetização — sem ser abusivo

Ver `docs/monetizacao.md`. Resumo: núcleo gratuito para sempre
(planner, Bastão, Compras, 1 domicílio, desejos e leituras de nota sem
limite aplicado por enquanto). Premium opcional (RevenueCat — stub, sem
chaves) para desejos ilimitados, leituras ilimitadas e domicílios
extras. **Premium continua stub até o núcleo gratuito estar sólido:**
nada é limitado nem cobrado hoje, e os "5 desejos / 5 leituras" são
fronteira planejada (`PLANNED_FREE_LIMITS`), não limite vigente. Nunca
bloqueia lista, planner ou Bastão. Sem anúncios no núcleo, sem venda
de dados. Links de afiliado só abrem quando o casal toca em
“Ir para Oferta” e são rotulados.

## Publicar nas lojas — checklist

- [ ] Conta Apple Developer ativa — US$ 99/ano
- [ ] Conta Google Play ativa — US$ 25 (pagamento único)
- [ ] Bundle ID / application ID real criado nas duas contas e no `app.json`
- [ ] Projeto EAS criado (`eas init`) + APNs configurado para iOS
- [ ] Supabase do casal criado, migrations aplicadas, Auth dos dois
- [ ] Chave Gemini (Google AI Studio) como secret da Edge Function
- [ ] Ícone 1024×1024, prints de iPhone e Android, descrição em português
- [ ] Política de privacidade publicada (`PRIVACIDADE.md`) e URL nas lojas
- [ ] Conta de teste para a Apple revisar o app
- [ ] Teste em iPhone e Android físicos: timer, alarme com app fechado,
      passagem de bastão, sincronização dos dois perfis, Compras

## Limites honestos

- O push só funciona com APNs configurado no iOS e projeto EAS ativo.
  Sem eles, o alarme local continua funcionando.
- A sincronização exige Supabase + Auth dos dois; sem isso, cada
  celular fica com os próprios dados (modo local). O que sincroniza
  hoje: tarefas, itens de compra, desejos, as configurações da
  Compra Consciente e o run ativo do Bastão (só etapas não privadas).
  O que **não** sincroniza: templates e histórico do Bastão,
  Agenda, hábitos, metas, contas, saúde e notas — ver a tabela
  completa em `docs/SETUP.md` §4. O push do Bastão para o outro
  celular e o teste com dois celulares **não foram testados ao vivo**
  (não há chaves nem projeto EAS); o passo a passo do teste está no mesmo §4.
- Monitoramento de preço na v1: Mercado Livre e Shopee (APIs oficiais).
  Amazon, Magalu e iFood são link apenas — ver `src/lib/pricing.ts`.
- A leitura de nota fiscal depende da chave Gemini; sem ela, o app
  oferece o preenchimento manual.
- Ao abrir pelo toque numa notificação com o app morto, a aba Bastão
  mostra "Carregando…" até os dados locais carregarem — o estado vazio
  não pisca antes. Isso não muda o alarme: ele já foi disparado pelo
  sistema operacional.
- Os textos das notificações do Bastão são texto puro, sem emoji.
- A aprovação nas lojas é decisão da Apple e do Google; este projeto
  entrega o código pronto, não a publicação.

## Refino de produção (08/12/2026) — o que mudou, item por item

Protocolo: cirurgia, não demolição. Após cada item: [aa] pausa,
[dc] double check, [tc] triple check e [dce] debate do conselho
(Designer, Arquiteto, AppSec, QA). Só se avança com nota 9 ou 10.

- **P0-1 — Bastão: Render Error do Slot (SDK 58): 9/10.** Causa raiz:
  array de estilos no filho do `<Slot>` no cartão do Bastão na Hoje.
  Corrigido com `StyleSheet.flatten`, sem reescrever a tela.
  Notificações intactas. Falta teste automatizado de componente.
- **P0-2 — Vazamento de perfil: 9/10.** Regra única em
  `src/lib/privacy.ts`: um campo "Para quem é?" (Ambos/Marcos/
  Rhayanne) + "Só meu" ortogonal; checkbox contraditório removido;
  migração segura (sem responsável vira Ambos, nunca Só meu);
  filtro no estado e RLS 0005. RLS só vale com Auth ativo.
- **P0-3 — Notificações do Bastão: 9,5/10.** Tolerância de 5 min
  (0 se urgente) com clamp de gatilho passado, cancel-before-schedule,
  trava de duplo clique/idempotência, deep link para o Bastão com
  timer recuperado, texto discreto na tela bloqueada, sem emoji.
  Falta só a prova de entrega em aparelho físico.
- **P0-4 — Cabeçalho / área segura: 9/10.** Wrapper `Screen`
  compartilhado com insets reais em todas as 13 telas, cabeçalho
  compacto, sem depender da camada do Expo Go (engrenagem azul e
  "Scanner de C..." são ferramentas do Expo Go, não do app).
  Prova visual em iPhone real ainda pendente.
- **P1-5 — Ícones vetoriais: 9,5/10.** `@expo/vector-icons`
  (Ionicons), componente `Icon` único, zero emoji como ícone de UI.
  Falta só a conferência visual dos glifos no Expo Go.
- **P1-6 — Configurações: 9,5/10.** Sem vazamento de dev (sem nomes
  de variável/código), validação na borda (`settings-validation.ts`),
  campo "30 dias" virou número, barra de salvar fixa com indicador
  de alterações não salvas e confirmação, trava de duplo clique.
  Não há guarda de navegação ao sair sem salvar (só o aviso).
- **P1-7 — Duplicação na fonte: 9/10.** Leite deduplicado por
  identidade normalizada; hábitos não são mais semeados como tarefas
  (migração preserva "feito hoje"); Vitórias/Radar só em Desejos,
  Resumo só em Contas, com links entre as telas.
- **P1-8 — Números honestos: 9,5/10.** Ritmo só com 2+ compras,
  senão "sem dados suficientes ainda"; conta de R$ 0 rejeitada;
  resumo do mês rotulado como parcial ("saídas informadas").
- **P1-9 — Agenda e metas vencidas: 9,5/10.** Datas DD/MM/AAAA na
  borda (`dates.ts`), título do evento visível, passo vencido com
  estado "Vencida" e remarcar/concluir/remover. O padrão frágil
  `split('-').reverse()` ainda existe em Compras/Saúde/Só meu
  (só exibição, correto hoje).
- **P1-10 — Compras a 375px: 9/10.** Chips com quebra de linha
  (nada cortado), empty state com ações, formulário de Desejos
  colapsado (nome + preço primeiro, resto opcional). Falta a
  conferência visual a 375px em aparelho real.
- **P2-11 — Primeira vitória guiada: 9/10.** Guia de 3 passos em
  Hoje (Bastão ou tarefa, item de compra, desejo), só com dados
  reais, pulável, persistido, invisível para quem já tem dados.
  Regressão manual em aparelho ainda pendente.
- **P2-12 — Sync e push real: 9/10.** Login por e-mail (Supabase
  Auth) em `app/login.tsx`, sync do run do Bastão, token de push
  registrado só com projeto EAS real, ids agora UUID v4 (antes
  nenhum upsert funcionaria), "Só meu" nunca sobe nem vira push.
  Falta o teste ao vivo com dois celulares (sem chaves/projeto).
- **P2-13 — Resumo semanal e Premium: 9/10.** "Resumo da semana"
  em Hoje, no máximo 5 linhas com dados reais, "sem dados" quando
  vazio, sem revelar "Só meu". Premium segue stub: a falsa
  promessa "até 5 desejos grátis" foi removida. "Tarefas feitas
  na semana" não entra no resumo porque `Task` não tem
  `doneAt` (exigiria mudança na linha de sync).

Verificação final (08/12/2026): `npx tsc --noEmit` limpo,
`npx vitest run` **148/148**, `npx expo export --platform web` OK.

### Avaliação final do conselho (todos os itens)

- **Designer:** o app deixou de ter cara de template de IA —
  ícones vetoriais únicos, cabeçalho compacto, textos curtos e
  honestos, sem parede de explicação. Nota 9/10.
- **Arquiteto:** correções na causa raiz, em módulos puros e
  testáveis, sem reescrita de telas; as dívidas restantes estão
  documentadas (doneAt, guarda de navegação, `split('-').reverse()`
  residual). Nota 9/10.
- **AppSec:** privacidade com duas camadas (cliente + RLS), "Só meu"
  nunca sai do aparelho nem vira push, sem segredo no código,
  entradas validadas na borda. Nota 9/10.
- **QA:** 148 testes verdes (de 25 no início do refino), export
  limpo, regressões manuais documentadas por item. Nota 9/10.

**Nota final do conselho: 9/10.** O que falta para 10/10 não está
no código: teste em aparelho físico (Expo Go, iPhone do Marcos),
teste com dois celulares (Supabase + login + EAS/APNs) e a prova
visual a 375px. Nada disso foi prometido como testado.
