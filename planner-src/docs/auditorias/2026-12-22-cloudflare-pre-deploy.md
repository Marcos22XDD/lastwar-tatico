<!-- auditor: cloudflare / @cf/meta/llama-3.3-70b-instruct-fp8-fast -->

Aqui está a lista priorizada de problemas e sugestões de correção:

**P0 (Críticos)**

1. **Falta de autenticação e autorização**: A Edge Function `planner-sync` tem `verify_jwt=false`, o que permite que qualquer um acesse a API sem autenticação. **Correção**: Implementar autenticação e autorização adequadas, como JWT ou OAuth.
2. **Código de pareamento é segredo compartilhado**: Quem tem o código de pareamento pode entrar no domicílio. **Correção**: Implementar um mecanismo de autenticação mais seguro, como um token de acesso único por dispositivo.
3. **Rate limit por IP e código é insuficiente**: O rate limit pode ser facilmente contornado. **Correção**: Implementar um sistema de rate limit mais robusto, como um limite por dispositivo ou usuário.

**P1 (Alta Prioridade)**

1. **Falta de criptografia**: A comunicação entre o cliente e o servidor não é criptografada. **Correção**: Implementar HTTPS ou outro protocolo de criptografia.
2. **Sanitização de dados**: O servidor remove apenas alguns campos sensíveis, mas não garante que todos os dados sejam sanitizados. **Correção**: Implementar uma sanitização mais robusta de dados, como remover todos os campos sensíveis.
3. **Polling gasta bateria e dados**: O polling a cada 5 segundos pode gastar bateria e dados. **Correção**: Implementar um mecanismo de atualização mais eficiente, como WebSockets ou Server-Sent Events.

**P2 (Média Prioridade)**

1. **Doc LWW por entidade mesclada no cliente**: A mesclagem de documentos pode levar a conflitos. **Correção**: Implementar um mecanismo de resolução de conflitos mais robusto.
2. **Repo público expõe código e anon key**: O repositório público expõe o código e a chave anônima. **Correção**: Remover a chave anônima do repositório público e usar um mecanismo de autenticação mais seguro.
3. **Falta de notificação de push**: A notificação de push não é implementada. **Correção**: Implementar a notificação de push para iOS e Android.

**Cortaria para lançar hoje**

* Fase 4 (iOS nativo)
* Implementação de notificação de push
* Otimização do polling

Essas são as principais correções necessárias para garantir a segurança e a estabilidade do aplicativo. É importante priorizar as correções P0 e P1 antes de lançar o aplicativo.
