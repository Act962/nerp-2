# MCP de agentes de IA — ChatGPT, Claude, Codex e outros conversando com o NERP

> Abrir o NERP para agentes de IA por um servidor MCP com OAuth, configurado
> numa aba "Agentes de IA" em Configurações: Book de PDV, Fornecedores, Lojas
> e Mapas, Calendário de Ações, a operação de campo (Promotores, App
> Promotor, Mapa de Campo) e o varejo (Produtos, Estoque, Tabelas de preço).
> Feature: `apps/web/src/features/mcp` + `apps/web/src/app/router/mcp` + `apps/web/src/app/api/mcp` + `/configuracoes`
> Criado em: 2026-12-03 · Atualizado em: 2026-12-03 (Fornecedores, Promotor, Lojas e Mapas, Calendário, Produtos)
> Status: 🟡 Em andamento

---

## Situacao atual

Já existe um MCP em `/api/mcp` (SDK oficial, Streamable HTTP sem sessão), mas
só para o mapeamento/importação do banco do ERP, e só por **chave fixa**
(`Authorization: Bearer`, guardada como hash na tabela `Device` com a
plataforma `agente-ia`). A tela que gera a chave fica escondida em
Integrações › Banco de dados. ChatGPT e claude.ai não aceitam chave fixa:
conectam por OAuth ("Conectar" → tela de permitir → volta), o que o NERP não
oferece.

Referência de desenho: o MCP do quizio (spec 044 / ADR 0023 daquele repo),
adaptado a Prisma + oRPC + organizações.

---

## Decisoes tomadas

- **Better Auth 1.4 → 1.7** — o servidor OAuth vem dos plugins oficiais
  (`jwt`, `@better-auth/mcp` sobre `@better-auth/oauth-provider`), como no
  quizio. Escolha do dev (2026-12-03), em vez do plugin `mcp` embutido no 1.4.
- **A conexão vale para TODAS as empresas da pessoa** (dev, 2026-12-03;
  substitui "uma empresa por conexão, escolhida numa tela"). Não há "empresa
  atual": o MCP não tem sessão, e seguir a org ativa da tela mudaria onde o
  agente grava sem aviso. Por isso, quando a pessoa está em mais de uma
  empresa, toda ferramenta ganha o campo obrigatório `empresa` (id ou nome,
  como em `conta_conectada`), e o agente pergunta quando ela não disse. A
  permissão é a da pessoa EM CADA empresa: a ferramenta aparece se algum
  módulo que a traz está liberado em alguma empresa, e a chamada é recusada
  (`FORBIDDEN`) na empresa em que não está. O consentimento fica sem
  `referenceId`; os antigos, presos a uma empresa, continuam valendo só nela
  (o Better Auth pede para permitir de novo, e aí vira de todas). Chave de
  acesso continua de uma empresa só — é criada dentro dela —, e é a única que
  mapeia/importa o banco do ERP.
  A tela antiga de escolher empresa voltava para si mesma em produção — o
  `/oauth2/continue` reavalia o `shouldRedirect` com a sessão do pedido, e a
  org recém-ativada (provavelmente) não chegava nela. Saiu junto com o modelo.
- **Dois jeitos de entrar, um só agente** — token OAuth (JWT, audiência
  `<BETTER_AUTH_URL>/api/mcp`) ou chave de acesso (as do `Device` que já
  existem). Os dois viram o mesmo `AgenteConectado { usuario, empresas, ... }`;
  cada ferramenta recebe o `AgenteAutenticado` da empresa escolhida.
- **Revogar de verdade** — JWT não se revoga; a cada chamada o MCP confere que
  o consentimento ainda existe e relê as empresas e permissões da pessoa.
  "Desconectar" apaga o consentimento e os tokens daquele cliente, em todas as
  empresas.
- **Permissão = a da tela** — cada módulo do MCP tem a chave de página dele
  (`books` para o Book de PDV). O agente só ganha as ferramentas dos módulos
  que o membro pode abrir (`PAGE_PERMISSIONS`; owner/admin passam). Nada de
  escopo OAuth por módulo: quem decide é a permissão do membro, reconferida a
  cada chamada.
- **As ferramentas chamam as procedures oRPC** (`call()` com o contexto do
  agente), não o Prisma direto: herdam o filtro por organização e as
  validações da tela. Regra nova só entra na procedure.
- **Book de PDV, primeira leva: ler + criar/editar, sem excluir.** Ações que
  gravam pedem confirmação do usuário (instruções do servidor + anotações
  `readOnlyHint`/`destructiveHint`).
- **Fornecedores: ler, criar e editar, sem excluir** (escolha do dev,
  2026-12-03): excluir apaga vínculos de promotor e afeta books, fica na tela.
  `criar_fornecedor` não duplica CNPJ/CPF.
- **Lojas e Mapas: ler, criar, editar e corrigir o pino; sem excluir nem
  desenhar planta** (2026-12-03). `criar_loja` faz o mesmo passo do formulário
  (geocode + catálogo nacional) e não duplica nome+cidade. Corrigir o pino de
  loja existente não tinha procedure: nasceu `fieldMap.setStorePosition`
  (permissão `lojas`, só Brasil, entra como `MANUAL` — a mesma régua de
  "cadastrar pelo clique").
- **Promotor em quatro módulos, cada um pela página que já o libera** —
  Promotores (`promotor-vinculos`: equipe, vínculos, cargo no trade, fila de
  aprovação), App Promotor (`promotor`: o trabalho da própria pessoa, rota do
  dia), Mapa de Campo (`mapa-de-campo`: posição e trajeto; quem não tem
  `mapa-ver-todos` vê só o próprio, regra da procedure). Ferramenta que serve a
  dois módulos (fila de aprovação, `pedir_link_de_envio`) é registrada uma vez.
- **Foto de PDV pelo agente: sim, marcada "via IA"** (escolha do dev,
  2026-12-03). Origem nova `PdvPhotoSource.AGENTE_IA` (migration
  `20261203130000_foto_pdv_via_agente`). A captura com `isAgente` ignora o que
  o agente disser de GPS, data e origem: entra sem coordenada, sem selo e já na
  fila da coordenadora, com o aviso "Enviada por IA". **Só gente aprova** —
  `review-photo`, `review-photos-bulk` e `apply-seal` recusam aprovar foto
  `AGENTE_IA` quando quem chama é o agente; reprovar continua livre.
- **Calendário de Ações: ler, criar, editar, remarcar, checklist e anotação;
  sem excluir** (2026-12-03). Ação que não vai acontecer vira `cancelado`
  (`mudar_status_da_acao`): o histórico de quem foi escalado e do checklist
  fica. Datas e horas entram e saem no fuso da empresa (UTC−3, Fortaleza), como
  na tela; sem hora é dia inteiro (00:00–23:59 local). `editar_acao` lê a ação
  e manda o conjunto inteiro, porque `updateCalendarEvent` troca tudo; listas
  (lojas, indústrias, promotores) são substituídas, não somadas. A agenda traz
  as datas comemorativas (nacionais e das UFs das lojas) com a dica de ação,
  para o agente sugerir campanha. Os auxiliares de fuso (`DIA`, `HORA`,
  `instanteNoFuso`, `noFuso`) passaram para `compartilhadas.ts`, e o Mapa de
  Campo usa os mesmos.
- **Produtos em três módulos, cada um pela página que já o libera** (escolha
  do dev, 2026-12-03): Produtos (`produtos`: cadastro, foto, categorias,
  reajuste em massa, ativar/desativar), Estoque (`estoque`: movimentações,
  entrada, saída, ajuste por contagem) e Tabelas de preço (`precos`: tabelas,
  preço por produto e quantidade, desconto por categoria, simulação do preço do
  PDV). `listar_produtos`, `achar_produto_por_codigo` e `listar_categorias`
  servem a mais de um e são registradas uma vez.
- **Sem excluir produto, categoria nem tabela** (escolha do dev): o agente
  desativa. Tirar uma regra de DENTRO da tabela (preço de produto, desconto de
  categoria) é edição comum e o agente faz.
- **Reajuste em massa com prévia** (escolha do dev): `prever_reajuste_de_preco`
  não grava e devolve uma `impressao` (hash da base, do percentual e dos ids
  selecionados); `reajustar_precos` exige a mesma impressão, recusa se a
  seleção mudou no meio (não só a contagem: produto que saiu e outro que
  entrou) ou se a base ou o percentual não são os da prévia, e grava nos ids
  conferidos, não no filtro. A prévia lê o Prisma direto, escopada pela
  org e com o mesmo `whereDaSelecao` da procedure.
- **`editar_produto` lê e manda o cadastro inteiro** — `products.update` tinha
  defaults (ativo, destaque, controla estoque, estoque mínimo) e recalculava a
  foto principal a cada chamada; isso foi corrigido na procedure (campo que não
  vem fica como está), e a leitura antes continua como garantia. Mesmo motivo
  do `editar_acao` do calendário. Estoque não
  muda por ele: só pelas ferramentas do Estoque, que deixam movimento.
- **Categoria e fornecedor conferidos pela org no agente** — `products.create`
  e `products.update` gravavam `categoryId`/`supplierId` sem conferir a
  empresa; hoje as duas conferem (o create em `createProductForOrg`, que vale
  também para a importação), e o módulo confere antes de chamar.
- **Achados do teste em produção (2026-12-04)**:
  - **CNPJ/CPF com dígito verificador.** `criar_fornecedor` e
    `editar_fornecedor` só gravam documento com os dígitos verificadores
    certos; um CNPJ errado criava um fornecedor "novo" e ocupava o número do
    dono real. A tela e a procedure ainda não conferem.
  - **Painéis com nome que diz o que conta.**
    - `painel_books` chama de "completo" o book com todas as fotos aprovadas,
      que é diferente de ter PDF gerado; isso vai no nome
      (`comTodasAsFotosAprovadas`).
    - O `painel_das_lojas` passa a falar em `booksComPdfGerado`.
    - `aprovacao_das_fotos` conta só fotos aprovadas e agora diz isso.
    - As chaves saem em português.
  - **Busca no mapa** junta os trechos da mesma via na mesma cidade (com
    `trechos`); estabelecimento com o mesmo nome não se junta.
  - **Aprovação em massa explica o que ignorou.** Fotos enviadas por IA (só
    gente aprova) aparecem separadas das que não estão na fila desta empresa.

---

## Pendencias

### Funcional

- [x] **Upgrade do Better Auth para 1.7** — `auth.ts`, plugins próprios
  (`cross-login`, `sandbox`), organization; schema gerado pela CLI + migration
  `20261203120000_agentes_oauth`.
- [x] **Servidor OAuth** — plugins, `/.well-known/*`, login e tela "Conectar ao
  NERP" com escolha da organização.
- [x] **`/api/mcp` aceita JWT e chave** — CORS, 401 com `resource_metadata`.
- [x] **Aba "Agentes de IA" em Configurações** (`?aba=agentes`) — endereço,
  "Como conectar" por cliente (ChatGPT, Claude, Codex, Cursor, VS Code, Gemini
  CLI, Outro), agentes conectados (desconectar) e chaves de acesso
  (criar/revogar).
- [x] **Módulo Book de PDV** — listar/abrir books e pastas, dashboard,
  aprovação; criar book, gerar PDF, aprovar/reprovar item, marcar enviado.
- [x] **Book automático pelo agente** — `fotos_para_aprovar` e
  `aprovar_fotos_dos_promotores` (a fila da aba Aprovação, permissão
  `books-aprovar`), `planejar_book_automatico` e `gerar_book_automatico` (as
  mesmas procedures do botão "Gerar automático"). Criar padrão de página
  continua na tela (`/padroes`): é desenho, não dado.
- [x] **Imagem do agente para o book** (mesmo problema e solução do nasa.ex,
  spec 0136: ChatGPT e claude.ai rodam código sem internet e não fazem PUT) —
  `colocar_foto_na_pagina` aceita link https público, o arquivo da conversa
  (`openai/fileParams`) ou a chave de `pedir_link_de_envio` (PUT, agentes
  locais). Link de fora vira cópia no R2 da empresa, com as travas de
  `src/lib/endereco-publico-seguro.ts` (só https público, IP conferido e fixado
  na conexão, redirecionamento conferido a cada salto), tipo pelos bytes, 15 MB
  e cota diária de upload. `uploadSlotPhoto` passou a conferir a posse da chave.
- [ ] **Gravar no R2 de verdade** — o dev local não tem bucket: o download e as
  travas foram verificados, a gravação e o PUT só em homologação. Depois,
  ChatGPT real mandando a imagem da conversa.
- [x] **`uploadImageFromUrl` (importação de produtos) sem trava de rede** —
  baixava qualquer URL, inclusive endereço interno, seguia redirecionamento sem
  conferir, confiava no Content-Type (SVG passava) e gravava em `imports/`, sem
  dono. Agora usa `src/lib/baixar-imagem-publica.ts`, o mesmo download do MCP:
  tipo pelos bytes, chave em `<orgId>/imports/`. Continua aceitando `http`
  (catálogo de fornecedor), com as mesmas travas de IP. Não conta na cota
  diária de upload: uma importação grande passaria dos 200 MB do dia.
- [x] **Módulo Fornecedores** — listar, abrir (com as pessoas vinculadas),
  criar (sem duplicar documento), editar, trocar logo ou senha do mês
  (`definir_imagem_do_fornecedor`, mesmas três fontes de imagem do book).
- [x] **Módulo Promotores** — `listar_equipe_de_campo`,
  `ver_vinculos_do_promotor`, `alterar_vinculos_do_promotor` (acrescenta/tira
  sem apagar o resto; a procedure troca os três conjuntos de uma vez),
  `definir_cargo_no_trade`, `listar_lojas`, `listar_distribuidores`,
  `resumo_da_aprovacao` + a fila do book.
- [x] **Módulo App Promotor** — perfil, minhas lojas/indústrias/fotos (com o
  motivo das reprovadas), `enviar_foto_de_pdv` (via IA) e a rota do dia
  (adicionar, remover, reordenar, otimizar).
- [x] **Módulo Mapa de Campo** — `onde_estao_os_promotores` e
  `trajeto_dos_promotores` (dia de trabalho em UTC−3, Fortaleza).
- [x] **Módulo Lojas e Mapas** — `painel_das_lojas`, `listar_lojas`,
  `abrir_loja` (pino, plantas, promotores), `buscar_lugar_no_mapa`,
  `criar_loja`, `editar_loja` (inclui desativar), `corrigir_localizacao_da_loja`,
  `definir_logo_da_loja`, `espacos_das_lojas`, `oportunidades_de_espaco`,
  `pdf_da_planta`.
- [x] **Módulo Calendário de Ações** (`trade-calendario`) — `agenda_do_periodo`
  (ações, anotações e datas comemorativas), `abrir_acao`, `opcoes_para_acoes`,
  `criar_acao`, `editar_acao`, `remarcar_acao` (mantém o horário local),
  `mudar_status_da_acao`, `definir_checklist_da_acao`,
  `marcar_item_do_checklist`, `progresso_do_checklist`, `criar_anotacao`.
- [x] **Módulo Produtos** — `painel_dos_produtos`, `listar_produtos`,
  `achar_produto_por_codigo`, `abrir_produto`, `criar_produto` (não duplica
  código de barras nem SKU), `editar_produto` (inclui desconto com vigência e
  fiscal), `definir_foto_do_produto`, `prever_reajuste_de_preco`,
  `reajustar_precos`, `ativar_ou_desativar_produtos`, `listar_categorias`,
  `criar_categoria`, `editar_categoria`.
- [x] **Módulo Estoque** — `movimentos_de_estoque`,
  `registrar_entrada_de_estoque`, `registrar_saida_de_estoque`,
  `ajustar_estoque_por_contagem`.
- [x] **Módulo Tabelas de preço** — `listar_tabelas_de_preco`,
  `criar_tabela_de_preco`, `editar_tabela_de_preco`, `precos_da_tabela`,
  `definir_preco_na_tabela`, `remover_preco_da_tabela`,
  `descontos_por_categoria`, `definir_desconto_da_categoria`,
  `remover_desconto_da_categoria`, `simular_preco`.
- [x] **IDOR em `products.delete` e `categories.delete`** — nenhuma das duas
  tinha `requireOrgMiddleware`; apagavam por id sem conferir a empresa (a de
  categoria procurava um PRODUTO com o id, sem `await`). Agora
  `findFirst({ id, organizationId })` antes de apagar.
- [x] **`products.create`/`update` sem conferir categoria e fornecedor** — um id
  de outra org entrava na FK. Agora `findFirst({ id, organizationId })` nas
  duas.
- [x] **`products.update` parcial revertia campos** — os `.default()` de ativo,
  destaque, controla estoque e estoque mínimo viraram `.optional()`, e a foto
  principal só é recalculada quando a foto ou a galeria vêm.
- [x] **Excluir produto com histórico dava 500** — o P2003 (FK `Restrict`)
  vira BAD_REQUEST pedindo para desativar.
- [ ] **`stock.list`** — o filtro de data aplica em `createdBy.createdAt` (a
  data de criação do USUÁRIO, não do movimento), `name` é ignorado, `offset`
  padrão 0 vira `skip` negativo e há um `console.log(input)`. O agente só usa
  produto + página, que funcionam.
- [ ] **Foto de PDV via IA ponta a ponta** — a regra (origem, fila, recusa de
  aprovação) foi verificada contra a procedure real; a gravação da imagem no
  R2 só em homologação, como o resto.
- [ ] **Teste com agentes reais** — conectar o ChatGPT e o claude.ai exige o
  NERP num endereço público (HTTPS); em localhost só os agentes locais (Claude
  Code, Codex, Cursor, VS Code, Gemini CLI).
- [ ] **Teste de integração do multi-tenant pelo agente** — `abrir_book` com id
  de outra org deve dar NOT_FOUND (hoje coberto só pelas procedures).

---

## Proximos passos

1. Upgrade do Better Auth sem quebrar o login (Google, e-mail, cross-login, anônimo).
2. OAuth + tela de conectar.
3. MCP com os dois tipos de credencial.
4. Aba Agentes de IA.
5. Ferramentas do Book de PDV; depois, módulo a módulo (feitos: Fornecedores,
   Lojas e Mapas, Calendário de Ações, Promotores, App Promotor, Mapa de
   Campo, Produtos, Estoque, Tabelas de preço).

---

## Melhorias futuras (nao urgentes)

- CIMD (`@better-auth/cimd`) além do registro dinâmico.
- Limite de requisições por usuário no MCP.
- Desconectar todos os agentes ao trocar a senha.
- Impressão digital (SHA-256/dHash) da foto via IA no servidor, para a trava
  de reuso valer também para ela (hoje só o app calcula).
- Excluir fornecedor pelo agente, se o dev decidir abrir (ferramenta
  destrutiva, com confirmação).
