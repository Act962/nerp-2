# Segurança do estoque e do repositor

> Ninguém altera saldo, foto ou medida só por estar logado, e a quantidade que sai do depósito é conferida por mais de uma pessoa até a gôndola.
> Features: `src/app/router/stock` + `inventory` + `members` + `products` + `store-3d` + `store-inventory` + `wms` + `src/features/wms` + `src/lib/permissions.ts`
> Criado em: 2026-11-22 · Atualizado em: 2026-11-22
> Status: 🟡 Em andamento · etapa 0 implementada, aguardando teste na tela e PR · **urgente**
> Peso: completa

---

## Problema

O repositor vai usar a Loja 3D para conferir, medir, fotografar e repor. Pedido: isso não pode ser liberado para todos, e ele não pode informar uma quantidade e colocar outra na gôndola.

Lendo o código (não foi testado em produção), a situação é mais grave que o pedido. O que está com ✱ foi comparado e é igual na `main`.

- **F-1 · Qualquer membro se dá permissão. ✱** `members.updatePermissions` confere se o **alvo** é da empresa, mas não quem está chamando. Um membro comum pode chamar a rota e liberar tudo para si. Enquanto isso existir, nenhuma outra trava vale. As rotas vizinhas (`updateRole`, `remove`, convites) já conferem com `isOrgAdmin`; esta ficou de fora.
- **F-2 · Permissões de ação não são salvas. ✱** A mesma rota só aceita chaves de **página** (`PAGE_PERMISSION_KEYS`) e descarta as de ação (`estoque-aprovar-perda`, `caixa-abrir`…) a cada salvamento, inclusive as que o membro já tinha. O convite filtra do mesmo jeito.
- **F-3 · Estoque sem permissão na rota. ✱** `stock.create.entry`, `.output` e `.adjustment` e as rotas de inventário (criar, contar, aplicar, cancelar) exigem só login e empresa. A permissão `estoque` está só na página: quem chama a rota direto passa, inclusive um promotor ou um caixa. `entry` e `output` ainda aceitam **qualquer** tipo de movimento, sem validar.
- **F-4 · A contagem cega não é cega. ✱** `inventory.countItem` devolve `systemQuantity` mesmo quando a contagem é cega. Quem cria a contagem escolhe se é cega, e a mesma pessoa cria, conta e aplica.
- **F-5 · Preço e foto. ✱** `storeInventory.setClearance` (preço promocional por loja), `products.setImages` e `products.setThumbnail` exigem só login e empresa. Foto trocada aparece na hora no catálogo público.
- **F-6 · Duas movimentações juntas perdem uma.** Entrada e saída leem o saldo, calculam e gravam o valor pronto, fora de transação.
- **F-7 · Reposição confirmada por uma pessoa só.** Quem pega a tarefa conclui sozinho e informa a quantidade. A leitura do endereço não é obrigatória para concluir.
- **F-8 · Pedido da Loja 3D não fecha.** `requestRestock` cria a tarefa sem lote, e concluir uma `REPOSICAO` exige picking do produto no galpão. Sem picking, dá erro; com picking, nada se move porque não há lote.
- **F-9 · Dois saldos.** "Movimentar produto" muda `Product.currentStock`; a Loja 3D mostra `StoreProduct.currentStock` quando ele existe. O repositor pode movimentar e ver o número parado.
- **F-10 · Histórico com filtro errado.** `stock.list` filtra as datas pela criação do **usuário**, não do movimento, e calcula `skip` negativo quando `offset` é 0.
- **F-12 · Apagar produto de outra empresa. ✱** `products.delete` não conferia a empresa: qualquer pessoa logada apagava o produto, e com ele o histórico de movimentos. Corrigido na etapa 0.
- **F-13 · Duplicar e apagar categoria de outra empresa. ✱** `category.delete` e `category.duplicate` também não conferem a empresa. Corrigido na mesma branch, com 7 testes; a cópia também passou a ter caminho próprio na hierarquia.
- **F-11 · Estoque inicial.** `products.create` grava estoque de abertura (movimento `ENTRADA`), também só com login e empresa; a importação grava `currentStock` pelo mesmo caminho.

## O que esta spec não promete

Sistema não vê a mão de ninguém. Se quem entrega e quem recebe combinarem, uma quantidade falsa passa na hora. O que dá para garantir é: ninguém sozinho fecha o ciclo, ninguém vê o número que deveria conferir, tudo tem autor, e a recontagem por sorteio encontra a diferença com nome e data.

## Fora de escopo

- Câmera com contagem automática, balança e RFID.
- Punição, desconto ou qualquer decisão automática sobre a pessoa.
- Rever a permissão de **todas** as rotas do NERP: aqui, só as desta spec.

## O que já existe e será reaproveitado

- `isOrgAdmin` (já usado em cargo, remoção e convites), `memberHasPermission`, `memberCan`, `hasFullAccess` e o modelo `getPurchaseAccess` (quem digita a nota não é quem processa).
- "Quem registrou não aprova a própria perda" (`requireDecider`, ocorrências do WMS).
- `StockMovement` (saldo antes e depois, autor, origem, destino) e `StockOccurrence` (bloqueia sem mexer no saldo, com aprovação de outra pessoa).
- `WarehouseTask` com `quantity`, `doneQuantity`, `assigneeId`, `scannedAt` e `scannedAddress`; a conclusão já é protegida contra dois cliques.
- `InventoryCount` com contagem cega e `buildAdjustmentPlan`.
- PIN de autorização do membro (`cancelPinHash`).

## Decisões

- **D-1 · A trava mora na rota.** Página e botão escondidos são conforto, não segurança.
- **D-2 · Permissões de ação novas, negadas por padrão** (dono e administrador seguem com tudo):

| Chave | Libera |
|---|---|
| `produto-medir` | Salvar a medida da unidade pela ficha |
| `produto-trocar-foto` | Enviar foto pela ficha |
| `produto-aprovar-alteracao` | Aprovar foto e medida enviadas por outra pessoa |
| `estoque-repor` | Pedir reposição e receber na gôndola |
| `estoque-entregar` | Separar e entregar do depósito |
| `estoque-movimentar` | Entrada e saída manual |
| `estoque-contar` | Contar em inventário e em recontagem |
| `estoque-ajustar` | Criar inventário, aplicar contagem, ajuste direto e aprovar diferença |

- **D-3 · `estoque` passa a ser ver.** Abre as páginas e a Loja 3D da equipe, mas não altera saldo. Consequência: quem hoje movimenta com `estoque` deixa de movimentar até o administrador liberar. Alternativa descartada: dar as novas chaves a todo mundo que tem `estoque`, porque manteria o problema.
- **D-4 · Repor não muda o saldo da empresa.** É mercadoria saindo do depósito e chegando à gôndola. O repositor nunca digita saldo.
- **D-5 · Três mãos na reposição.** Pede, entrega e recebe. Quem entrega não recebe a mesma tarefa, nem quem tem acesso total pode fechar sozinho sem registrar o motivo. Quem pede pode receber.
- **D-6 · O recebimento é cego.** Quem recebe na gôndola conta e informa sem ver a quantidade pedida nem a entregue.
- **D-7 · Diferença não se ajusta sozinha.** Vira pendência com os dois nomes, e o saldo só muda com `estoque-ajustar`, por pessoa que não participou.
- **D-8 · Foto e medida passam por aprovação** quando quem envia não tem `produtos` nem `produto-aprovar-alteracao`: ficam pendentes e só valem depois de aprovadas. Quem tem, grava direto. Motivo: a foto aparece no catálogo público.
- **D-9 · Movimentar na Loja 3D sai da ficha** para quem não tem `estoque-movimentar`.

## Etapa 0 — travar agora (sem migration)

- **RF-1:** `members.updatePermissions` só com dono ou administrador (`isOrgAdmin`), ninguém altera as próprias permissões, e ninguém altera as do dono. Aceita chaves de página **e** de ação, recusa chave inventada e preserva a que o membro já tinha, mesmo desconhecida nesta versão. O convite e o link de entrada aceitam as mesmas chaves.
- **RF-2:** função única `requireMemberPermission(context, chave)` na pasta das rotas, usada em: entrada, saída e ajuste (`estoque-movimentar`; ajuste com `estoque-ajustar`); inventário (criar e aplicar com `estoque-ajustar`, contar com `estoque-contar`); foto (`produtos`, `produto-trocar-foto`, `planograma` ou `catalogo-promocional-editar`, as telas que já trocavam foto); foto tratada pelo planograma (`normalizeProductPhoto` e `recutProductPhoto`, que tinham ficado de fora); medida (`produtos`, `produto-medir` ou `planograma`); editar e apagar produto (`produtos`, porque editar também troca a foto); `setClearance` (`precos`); tarefas do WMS (`estoque-entregar` ou `estoque-repor`, conforme o tipo); `requestRestock` (`estoque-repor`); a loja da equipe (`estoque`), a ficha (`estoque` ou `lojas`) e o editor da loja (`lojas`, a mesma da página).
- **RF-3:** entrada só aceita `ENTRADA`, `COMPRA` e `DEVOLUCAO`; saída só `SAIDA` e `PERDA`. Sai o `z.custom` sem validação.
- **RF-4:** entrada, saída e ajuste numa transação só, com atualização condicionada ao saldo lido; se mudou no meio, recusa com "o saldo mudou, atualize".
- **RF-5:** motivo obrigatório na entrada, na saída e no ajuste manuais.
- **RF-6:** `countItem` não devolve `systemQuantity` nem `divergence` em contagem cega. Quem só conta não escolhe contagem aberta. Quem contou um item não aplica essa contagem, exceto dono, com motivo.
- **RF-7:** `stock.list` filtra pela data do movimento e corrige a paginação.
- **RF-8:** aparelhos (PDV) e integrações (S2S) continuam pela lista fechada que já existe (`device-scopes.ts`, `s2s-scopes.ts`): a conferência de membro não se aplica a eles, e nenhuma rota de escrita de saldo, inventário ou permissão entra nessas listas. Exceção a fechar: a chave de integração com **escopo total** (`S2S_ESCOPO_TOTAL`) passa por cima da lista e alcança qualquer rota; `members.updatePermissions` e as escritas de saldo e inventário passam a recusar chamada S2S. O Station do Órbita usa as rotas de WMS já listadas e precisa ser testado (CA-13).
- **RF-8a:** criar produto com estoque inicial e importar saldo exigem `estoque-movimentar`; sem ela, o produto é criado com saldo zero e a tela avisa. Vale para pessoas; a integração segue o escopo dela.
- **RF-9:** na tela de permissões, as chaves novas com explicação curta, e um aviso para o administrador listando quem tem `estoque` e nenhuma das novas.

## Etapa 1 — reposição em três mãos (migration pequena)

- **RF-10:** colunas opcionais em `WarehouseTask`: `deliveredById`, `deliveredAt`, `deliveredQuantity`, `receivedById`, `receivedAt`, `receivedQuantity` e `receivedPhotoKey`. Tarefas antigas ficam nulas e seguem como hoje. Sem tabela nova.
- **RF-11:** fluxo da reposição da loja: **pedida** → **entregue** (quem tem `estoque-entregar` informa quanto saiu, lendo o código de barras do produto e o endereço de origem) → **recebida** (quem tem `estoque-repor`, outra pessoa, lê o QR da gôndola, conta às cegas e fotografa a prateleira).
- **RF-12:** recebida = entregue: conclui. Diferente: uma segunda contagem cega, por pessoa com `estoque-contar` que não entregou nem recebeu. Persistindo, vira pendência para `estoque-ajustar`.
- **RF-13:** o pedido da Loja 3D passa a achar o lote do depósito e o destino na gôndola, corrigindo o F-8. Sem WMS, a entrega registra só a quantidade, e as três mãos valem do mesmo jeito.
- **RF-14:** leitura obrigatória para concluir. Sem câmera ou QR, só com PIN de quem tem `estoque-ajustar`, e a tarefa fica marcada "sem leitura".
- **RF-15:** a ficha passa a mostrar o saldo que a movimentação muda (F-9): saldo da loja quando existe, e "Movimentar" atualiza esse mesmo saldo.

## Etapa 2 — foto e medida com aprovação (tabela nova)

- **RF-16:** model `ProductChange`: organização, produto, tipo (`FOTO` ou `MEDIDA`), valor anterior, valor novo, situação (`PENDENTE`, `APLICADA`, `RECUSADA`, `DESFEITA`), quem enviou, quem decidiu e quando. Por que tabela: tem ciclo de vida próprio, são várias por produto e é consultada sozinha (fila e histórico). Não há model de log ou aprovação que sirva: `CancellationRequest` é de venda. Índices por organização e situação e por produto. Volume estimado: até uma por produto por mês; retenção de 24 meses para as decididas.
- **RF-17:** fila "Alterações a aprovar" com foto e medida lado a lado (antes e depois), aprovar, recusar e **desfazer** (volta o valor anterior). Ninguém aprova a própria.
- **RF-18:** a Loja 3D da equipe mostra "aguardando aprovação" a quem enviou; cliente e catálogo continuam com o valor anterior.
- **RF-19:** limite por pessoa: 100 envios por hora. Acima, recusa e avisa quem aprova.

## Etapa 3 — recontagem por sorteio e painel

- **RF-20:** ao concluir uma reposição, o sistema sorteia no servidor (5% das reposições, até 20 por dia por loja, e sempre as de maior valor) uma recontagem cega por outra pessoa. Sem cron: nasce no próprio fechamento.
- **RF-21:** painel para `estoque-ajustar`: diferenças por pessoa, por produto e por loja; movimentações manuais por pessoa; tarefas "sem leitura"; inventários aplicados por quem contou.
- **RF-22:** movimentação manual acima de um valor definido pela empresa (custo × quantidade; vazio = sem limite) exige PIN de outra pessoa com `estoque-ajustar`.

## Segurança e privacidade

- **S-1:** toda consulta e escrita com `organizationId`; registro de outra empresa devolve NOT_FOUND.
- **S-2:** o servidor não envia ao aparelho o número que a pessoa deveria conferir (cego de verdade, não só escondido na tela).
- **S-3:** as fotos de conferência da prateleira ficam na empresa, com a mesma posse de upload das demais, e não entram no catálogo.
- **S-4:** registros de movimento, entrega e recebimento não são apagáveis pela tela.
- **S-5:** o painel (RF-21) mostra fatos, com acesso só de `estoque-ajustar`; não gera nota nem ranking de pessoa.

## Custo e volume

- Nenhuma função nem cron novo no Inngest.
- Etapa 0 acrescenta uma consulta leve (`member`) por chamada protegida.
- Fotos: até 1 por reposição; com 200 por dia, cerca de 6.000 por mês. Definir retenção antes da etapa 1 (proposta: 90 dias).

## Dados que já existem

- Membros com `estoque` perdem a movimentação até serem liberados (D-3). Antes do deploy: listar por empresa, com permissão, quantos são, e avisar.
- Permissões de ação já descartadas pelo F-2 não voltam: o administrador precisa conferir (caixa, perdas, entrada de nota).
- Tarefas abertas continuam no fluxo antigo.
- Não é possível saber, por esta leitura, se o F-1 já foi usado: `Member` não guarda quem mudou a permissão.

## Critérios de aceite

- [x] **CA-1:** membro comum chamando `members.updatePermissions` para si ou para outro é recusado; administrador altera outro, mas não a si mesmo nem o dono.
- [x] **CA-2:** salvar uma permissão de ação preserva as demais de página e de ação do membro.
- [x] **CA-3:** membro só com `estoque` é recusado em entrada, saída, ajuste, aplicar inventário, trocar foto e promoção por loja.
- [x] **CA-4:** `entry` com tipo `VENDA` é recusado pela validação, antes de gravar.
- [x] **CA-5:** duas saídas simultâneas de 6 com saldo 10: uma passa, a outra é recusada; saldo final 4.
- [x] **CA-6:** em contagem cega, a resposta de `countItem` não tem saldo nem diferença.
- [x] **CA-7:** quem contou não aplica a própria contagem (exceto dono, com motivo).
- [ ] **CA-8:** quem entregou uma reposição é recusado ao receber a mesma.
- [ ] **CA-9:** entregue 10, recebida 6: a tarefa não conclui, pede segunda contagem e depois vira pendência com os dois nomes; o saldo não muda.
- [ ] **CA-10:** a resposta enviada ao celular de quem recebe não contém a quantidade pedida nem a entregue.
- [ ] **CA-11:** foto enviada por quem só tem `produto-trocar-foto` não aparece no catálogo até outra pessoa aprovar; desfazer volta à foto anterior.
- [ ] **CA-12:** concluir sem leitura só com PIN de outra pessoa, e a tarefa fica marcada.
- [ ] **CA-13:** venda no PDV e integrações que já movimentavam estoque continuam funcionando.
- [ ] **CA-14:** produto, tarefa ou membro de outra empresa devolve NOT_FOUND.

Cada `CA-n` vira ao menos um teste com o id no nome.

## Ordem e entrega

1. **Etapa 0, sozinha e em PR própria, a partir da `main`.** A branch do WMS/Loja 3D tem muita coisa ainda não commitada e migrations pendentes; a correção não pode esperar por ela. As partes que só existem na Loja 3D (ficha, editor, `requestRestock` e "Trocar foto" da ficha) entram na branch dela.
2. Entrega 1 de `produto-medidas-reais.md`, já com as permissões.
3. Etapa 1 (migration com autorização), etapa 2 (tabela nova, com autorização) e etapa 3.

Enquanto a etapa 2 não existir, `produto-medir` e `produto-trocar-foto` gravam direto: liberar só para pessoas de confiança.

## Pendências

- [ ] Revisão desta spec e da D-3 (quem tem `estoque` deixa de movimentar até ser liberado).
- [ ] Definir o limite de valor (RF-22), a retenção das fotos e se 5% de sorteio é adequado.
- [ ] Conferir em produção, com permissão, quantos membros têm `estoque` por empresa.

## Changelog

- 2026-11-22: spec criada, a partir da preocupação com o repositor informar uma quantidade e colocar outra.
- 2026-11-22: etapa 0 implementada na branch `fix/W-estoque-permissoes-20261122`, a partir da `main`, com 15 testes (`src/app/router/stock/seguranca.test.ts`): CA-1 a CA-7 e parte do CA-14. Três deles conferidos contra as rotas antigas, onde falham. As travas do WMS e da Loja 3D (`requestRestock`, tarefas, ficha, editor) ficaram na branch da Loja 3D, sem teste próprio. Faltam: teste na tela com membro comum, CA-13 (PDV e Station do Órbita) e checagem de tipos (CI).
- Divergência: as chaves `produto-aprovar-alteracao`, `estoque-repor` e `estoque-entregar` não entram na `main` agora, para não existir permissão sem função; as duas últimas entram com a Loja 3D.
- Limite conhecido: na contagem cega, a busca do produto por código ainda envia o saldo ao aparelho. A tela esconde. Fechar na etapa 1 (S-2).
- 2026-11-22: categorias (F-13) e as duas rotas de foto do planograma entraram na branch. Achados da varredura, **não corrigidos**: `promotionalCatalog.updateProductPrice` muda preço só com login e empresa; `org.updateLogo`, `updateSigla` e `updatePublicProfile` aceitam qualquer membro; `members.updateSupervisor` também.
- 2026-11-22: **dados do cliente do catálogo** (a pedido, "Corrigir agora"), na mesma branch. Antes, `catalogSettings.getUser` e `updateCustomer` devolviam e alteravam o cadastro de qualquer cliente só com loja e e-mail, e o checkout acreditava no id enviado. Agora: sessão assinada em cookie `HttpOnly`, por loja, 30 dias, derrubada ao trocar a senha, sem tabela nova (`storefront/lib/customer-session.ts`); ver e alterar só o próprio cadastro, sem anotação interna nem crédito; compra como cliente só com sessão (convidado segue igual); tabela de preço só para o comprador da sessão; login com resposta única; botão "Sair"; convidado não troca mais o nome de cadastro pelo telefone; o token do Asaas não vai mais para o log. 16 testes. No servidor local, conferido por HTTP sem gravar nada: recusa sem sessão, login errado e cookie de saída.
- Aberto: limite de tentativas de login, confirmação de e-mail no cadastro, e convidado com o telefone de um cliente ainda compra com a tabela de preço dele.
- 2026-12-02: branch atualizada sobre a `main` (`4f74577`, sem conflito). Entrou `sales.get` filtrando pela organização (IDOR: abria venda de outra empresa pelo id; mesma correção do `e3e9d43` da branch fiscal, sem os campos de cancelamento que a `main` ainda não tem), com 2 testes em `router/sales/seguranca.test.ts` — o de outra empresa falha na rota antiga. 117 arquivos / 1115 testes unitários passando. Origem: diagnóstico `wms-coletor-inteligente-diagnostico.md`, etapa 0b.
