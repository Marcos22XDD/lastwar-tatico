Aqui está a auditoria técnica de UI para viewport de 375px (iPhone padrão), focada em consistência de design system, redução de carga cognitiva e acabamento editorial premium.

---

### 12 Correções Priorizadas

#### 1. Normalização da Escala Tipográfica (Anti-Gigantismo em 375px)
* **Problema:** Títulos de 28–32px com peso 800 engolem o topo útil; títulos de card de 20–22px competem visualmente com os títulos de tela.
* **Solução:** Adote uma escala contida: Título de Tela `22px` (peso 600, `#111827`), Título de Seção/Card `15–16px` (peso 600), Corpo `14px` (peso 400, `#4B5563`), Captions/Metas `12px` (peso 500, `#6B7280`). Reduza a linha de base para evitar quebra desnecessária de palavras.

#### 2. Higienização Cromática (Morte às Cores Não Sistêmicas)
* **Problema:** Azul `#2563EB`, rosa, amarelo/creme no card-guia, verde claro solto e badge amarelo coexistem, criando aspecto de app infantil/amador.
* **Solução:** Fixe uma única primária: **Verde-Esmeralda Contido** (ex: `#0F766E` para texto/ícone ativo; `#115E59` para estados pressionados; `#F0FDF4` para tint de seleção sutil). Avatares de perfil não devem usar rosa/azul de gênero: use fotos reais ou círculos com tom neutro e as iniciais (`#E5E7EB` fundo, `#374151` texto) com apenas uma borda de 1.5px na primária quando selecionado.

#### 3. Consistência do Header Global (Remover o Bloco Verde de "Compras")
* **Problema:** A tela de Compras usa um header verde sólido gigante arredondado, enquanto as outras telas usam fundo neutro `#F9FAFB`. Quebra grave de modelo mental.
* **Solução:** Remova o bloco verde. Todas as 5 abas devem compartilhar a mesma barra superior: fundo neutro `#F9FAFB` com título de 22px alinhado à esquerda e ícones de ação rápida em outline fino à direita.

#### 4. Correção e Refinamento da Tab Bar
* **Problema:** Bug crítico de `activeTintColor` (label fixa em preto 11px peso 700; apenas ícone fica verde). O peso 700 empastela o micro-texto.
* **Solução:** Alinhe ícone e label ao mesmo estado: Ativo = Esmeralda `#0F766E`, Inativo = Cinza `#9CA3AF`. Reduza a label para `10px` peso 500. Aumente o padding vertical (8px top, 4px bottom + safe area) para área de toque precisa.

#### 5. Limpeza da Tela "Hoje": Fim do Card-Guia Creme Monolítico
* **Problema:** Um card amarelo/creme gigante com 3 passos, barra de progresso e checkboxes ocupa a primeira dobra inteira da tela principal.
* **Solução:** Reduza o onboarding a uma barra de progresso linear fina de 4px no topo ou um card dismissible (com botão fechar) de no máximo 72px de altura: *"Configuração do casal: 2 de 3 concluídos"* com link simples de texto sublinhado, liberando espaço para o conteúdo operacional do dia.

#### 6. Microcopy Enxuta e Fim de Parágrafos Instrutivos
* **Problema:** Saudações longas no "Hoje" e parágrafo explicativo de 4 linhas no "Passa o Bastão" tratam o usuário como leigo a cada abertura do app.
* **Solução:** 
  * "Hoje": Trocar texto longo por `Hoje, 24 de Out` (12px uppercase) + `Marcos & Rhayanne` (20px peso 600).
  * "Passa o Bastão": Eliminar o parágrafo de 4 linhas. A interface (timer + nome da responsabilidade ativa) deve se autoexplicar. Instruções cabem em um ícone de interrogação discreto no topo.

#### 7. Arquitetura de Ações no "Passa o Bastão"
* **Problema:** Um único card engloba 4 templates com bullets e dois botões concorrentes lado a lado: "Iniciar" (verde sólido) e "Urgente" (verde claro).
* **Solução:** Divida em cards independentes (ou lista agrupada limpa). Cada template deve ter **um único CTA principal** (ex: botão outline compacto "Passar bastão"). O estado "Urgente" não é um botão alternativo; é uma flag/toggle booleana antes de disparar a ação.

#### 8. Ocultamento de Formulários Expostos (Telas "Compras" e "Tarefas")
* **Problema:** Inputs, chips de unidade e botões de submissão largura total ocupam a metade superior das telas, empurrando a visualização dos dados para fora da tela de 375px.
* **Solução:** As telas de listagem devem listar primeiro. Mova a criação para um **Bottom Sheet modal** acionado por um botão fixo no canto inferior ou transforme o formulário em um campo inline compacto de 1 linha: `+ Adicionar item...` com enter direto.

#### 9. Racionalização de Chips e Filtros em "Compras"
* **Problema:** Competição visual entre segmented control (Compras/Consumo/Desejos), dois botões massivos (Ler Nota/Gerar Lista), chips de lista e chips de unidade.
* **Solução:** Mantenha o segmented control no topo. Transforme "Ler Nota" e "Gerar Lista" em botões secundários iconográficos no header (ícone de câmera/nota e ícone de varinha/raio). Os chips de listas ficam em scroll horizontal único com altura de 32px, tipografia 13px e borda neutra fina.

#### 10. Limpeza de Linha nas Tarefas e Ação Destrutiva Oculta
* **Problema:** Texto "Excluir" explicitamente em vermelho em cada card de tarefa polui a lista e gera cliques acidentais. Atribuição redundante ("Só meu" vs chips de pessoas). Erro ortográfico no metadado: "media" sem acento.
* **Solução:** Remova o botão textual "Excluir". Utilize gesto nativo de deslizar para a esquerda (swipe-to-delete) com fundo vermelho e ícone de lixeira, ou menu `···` sutil. Corrija o metadado para badge neutro cinza: `Ambos · Prioridade média`.

#### 11. Redesenho da Aba "Mais": De Cards Isolados para Inset Grouped List
* **Problema:** Cards individuais soltos, idênticos, com títulos grandes e sem chevron parecem banners desconexos em vez de opções navegáveis de sistema.
* **Solução:** Adote o padrão *Inset Grouped* (estilo iOS Settings): um único bloco arredondado (radius 12), fundo branco, com linhas separadoras de 0.5px que não tocam a borda esquerda. Cada item contém ícone vetorial de 20px cinza-escuro, label em 15px peso 500, e um chevron discreto (`chevron-forward`, 16px, tom `#9CA3AF`) à direita indicando navegabilidade.

#### 12. Tratamento Técnico de Empty States e Mock Data
* **Problema:** O badge amarelo "Onde comprar + barato" e dados de exemplo semeados poluem o layout sem distinguir o que é dado real do casal e o que é placeholder/marketing interno.
* **Solução:** Empty state deve ser minimalista: ilustração vetorial monocromática (ou apenas ícone esmeralda desbotado de 40px), título de 15px peso 600, corpo explicativo de no máximo 2 linhas em tom cinza neutro e um único botão primário de ação contextual. Elimine dados mockados com visual de dados reais para não induzir o usuário a tentar editar registros inexistentes.

---

### Diagnóstico Final

* **Nota Atual:** **4.5 / 10**  
  *Justificativa:* O produto sofre da "síndrome de painel administrativo comprimido": formulários abertos onde deveriam haver listas, múltiplos botões brigando por atenção primária, escala tipográfica desproporcional para telas compactas e cromatismo fragmentado (azul, rosa, amarelo, esmeralda e verde claro no mesmo fluxo).

* **O que falta para chegar a 9.0:**
  1. **Redução de densidade vertical:** Eliminar formulários estáticos abertos nas telas de Compras e Tarefas (mover para sheets contextuais).
  2. **Contenção cromática rígida:** 90% da interface deve viver em escala de cinzas neutros (`#F9FAFB` a `#111827`); o esmeralda atua unicamente como ponto focal de ação primária e feedback ativo.
  3. **Adoção estrita de padrões nativos de plataforma:** Listas agrupadas na aba Mais, swipe-actions para deletar itens e consistência total de headers e Safe Areas na Tab Bar.
