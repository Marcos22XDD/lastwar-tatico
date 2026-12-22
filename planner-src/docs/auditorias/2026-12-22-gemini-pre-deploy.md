### P0 — Crítico (Impede deploy ou causa vazamento imediato)

1. **Assinatura com Debug Keystore no APK Android**
   * **Furo:** APK assinado com keystore pública de debug permite que qualquer pessoa gere uma atualização falsa (mesma assinatura de template) ou substitua o app em ataques locais/MitM de distribuição.
   * **Correção:** Gere uma keystore de release privada via CLI, coloque base64/senhas nos GitHub Actions Secrets (não no repo) e compile com assinatura real de release. Se não quiser gerenciar agora, corte a Fase 3 no D1 e lance só PWA.

2. **DDoS/Esgotamento da Edge Function e Rate Limit Bypass via IP**
   * **Furo:** `verify_jwt=false` sem Cloudflare na frente expõe a Edge Function a esgotamento da cota gratuita do Supabase (500k invocações/mês estouram fácil em botnets). Rate limit por IP em tabela SQL é contornado por rotação de IP (IPv6/proxies) e satura o pool de conexões do Postgres via chamadas repetidas de escrita.
   * **Correção:** Coloque o endpoint atrás de Cloudflare (plano grátis) com WAF/Rate Limiting na borda ou gere um token anônimo via Supabase Auth descartável para forçar `verify_jwt=true` e barrar tráfego sujo antes da execução da função.

3. **Validação Estrutural Frágil no Servidor para "Só meu"**
   * **Furo:** Sanitização no servidor baseada apenas em "remover chaves específicas" (blacklist) falha se o cliente enviar variações de schema, chaves aninhadas novas, ou mutação de tipos (ex.: array vs objeto). Se um item privado for renomeado no cliente sem o servidor saber, ele vaza para o outro aparelho.
   * **Correção:** Use **whitelist estrita de schema** no servidor (ex: validação com Zod). Rejeite a requisição (HTTP 400) se vier qualquer chave não mapeada ou campo `isPrivate`, em vez de apenas filtrar silenciosamente.

---

### P1 — Alto (Risco de quebra funcional, perda de dados ou abuso)

1. **Concorrência Otimista com Doc Monolítico (512KB) sob Polling de 5s**
   * **Furo:** Se ambos os aparelhos estiverem ativos editando itens diferentes, o polling de 5s causará tempestade de conflitos (`baseRev` desatualizado frequente). O cliente entrará em loop de `sync -> conflito -> merge -> retry`, saturando requisições e gerando perda de atualizações silenciosas com LWW (*Last-Write-Wins*) mal resolvido em tombstones.
   * **Correção:** Implemente backoff exponencial com jitter no retry de conflitos. A médio prazo, particione o doc por domínio (ex: doc de compras vs doc de rotina) em vez de um único blob monolítico de 512KB.

2. **Código de Pareamento sem TTL ou Expiração após Uso**
   * **Furo:** 40 bits de entropia com código permanente permite ataque de enumeração offline/distribuído lento ao longo do tempo. Se o código nunca expira após o parceiro entrar, ele permanece como vetor de entrada perpétuo.
   * **Correção:** Defina TTL curto para o código (ex: 15 minutos). Após a entrada do segundo aparelho (ou ao atingir o limite de 2 aparelhos iniciais), invalide o código imediatamente (`pairing_code_hash = NULL`).

3. **Supabase Free Tier: Pausa por Inatividade (7 dias)**
   * **Furo:** Projetos no free tier do Supabase pausam automaticamente se passarem 7 dias sem tráfego de API/banco. Se o casal viajar ou ficar sem usar, o app quebra silenciosamente ao retornar.
   * **Correção:** Crie um cron no GitHub Actions (agendado a cada 3 dias) que faz um ping autenticado no Supabase para manter o projeto ativo.

---

### P2 — Médio (Limitações operacionais e edge cases)

1. **Desalinhamento de Relógio Local no LWW**
   * **Furo:** Mesclagem cliente no modelo LWW baseada no `Date.now()` do aparelho perde dados se um dos celulares estiver com o relógio adiantado ou atrasado em alguns minutos.
   * **Correção:** Utilize contadores lógicos (Lamport Timestamps / versão incremental por item) em vez de timestamps físicos para desempate de mesclagem.

2. **Tombstones Infinitos e Degradação de Payload**
   * **Furo:** Exclusão lógica com tombstones em um doc único de 512KB vai inflar o payload com o tempo, atingindo o limite de 512KB sem conteúdo visível.
   * **Correção:** Defina purga automática (garbage collection) de tombstones: itens deletados há mais de 30 dias são descartados se ambos os aparelhos já confirmaram a revisão que contém a exclusão.

---

### O que cortar para lançar hoje sem quebrar

1. **Corte a Fase 3 (APK via Actions com Debug Keystore):** Não distribua app Android assinado com debug key. Rode 100% como PWA no D1 (iOS e Android instalam PWA via navegador perfeitamente).
2. **Corte o suporte a 4 aparelhos:** Force fixo em **2 aparelhos** (Marcos e Rhayanne). Isso simplifica a lógica de pareamento: uma vez pareado, o código morre, eliminando vetores de ataque de força bruta no código residual.
3. **Reduza o polling agressivo de 5s para 15s-30s:** Polling de 5s no Supabase Free vai gerar ~500k requisições/mês com apenas 1 aparelho aberto por ~2 horas/dia, estourando a cota grátis rapidamente ou ativando rate limits. Adicione disparo manual (pull-to-refresh) e sync on-focus/on-mutation.
