# Loja 3D — "Montar loja" (tela única)

- **Status:** em implementação (2026-11-10)
- **Peso:** leve
- **Base:** [`loja-3d.md`](./loja-3d.md) (D-3: gôndola sem planograma é preenchida por categoria só na hora de mostrar).

## Problema

Para a Loja 3D mostrar produto certo na prateleira, cada gôndola do mapa precisa de um planograma. Montar um a um no editor de planograma é trabalho demais para quem está começando: a loja fica com prateleiras "provisórias" para sempre.

## O que já existe e é reaproveitado

- Gôndola do mapa ligada ao planograma por `PlanogramFixture.mapObjectId` (o mesmo vínculo do "Criar planograma" da gôndola, `planogram.create`).
- Medidas da gôndola em `MapObject.properties.fixture` (as mesmas que o `planogram.create` lê) e prateleiras com `buildShelvesForFixture` (o mesmo espaçamento do editor).
- Medidas do produto (`Product.widthMm/heightMm/depthMm`) gravadas como snapshot no item, como o editor faz.

Nenhuma tabela, coluna, flag ou função do Inngest nova.

## Decisões

- **D-1:** botão **"Montar loja"** na tela do mapa da loja (`/lojas/[id]/mapa`). Monta **só as gôndolas e ilhas sem planograma** daquele mapa: o que a empresa já montou nunca é tocado. Clicar de novo depois não duplica nada.
- **D-2:** produtos ativos da organização, agrupados por **categoria** (ordem alfabética, sem categoria no fim) e por nome dentro dela. Produto que já está num planograma deste mapa fica de fora (não repete).
- **D-3:** gôndolas na ordem do nome (a mesma da Loja 3D). Cada categoria começa numa prateleira nova; categoria grande continua na gôndola seguinte; categoria pequena divide a gôndola com a próxima.
- **D-4:** gôndola com 4 prateleiras e ilha com 2 (as mesmas da Loja 3D), ou as escolhidas no editor; um módulo a cada 1 m do comprimento. No máximo um produto a cada 25 cm de prateleira, 1 frente, para a foto ficar legível no 3D.
- **D-5:** cada gôndola vira um planograma em **rascunho**, com o nome da gôndola e a categoria principal. Ajuste fino continua no editor de planograma.
- **D-6:** tudo numa transação só com escritas de banco (Regra 18): ou monta todas, ou nenhuma.

## Tela única (2026-11-11)

- **D-7:** a loja é montada em `/lojas/[id]/montar`, em 3 passos: **tamanho** (cria a planta LOJA com a entrada), **móveis** (gôndola de parede, dupla, ilha, geladeira, caixa, balcão: tocou, aparece; arrasta de 25 em 25 cm; troca tipo, tamanho e gira) e **produtos** (categoria da frente e do verso por móvel e "Preencher os vazios"). Grava no mesmo `MapObject` e no mesmo planograma; o tipo do móvel fica em `MapObject.properties.builder` (config, não consultada por dentro). Dados de trade do espaço não são tocados.
- **D-8:** gôndola dupla, ilha e balcão têm **frente e verso**: duas gôndolas do planograma ligadas ao mesmo espaço (a primeira é a frente). A Loja 3D mostra cada uma de um lado (`LojaV1.fixtures[].backShelves`). Sem verso, continua metade de cada lado.
- **D-9:** trocar a categoria **refaz** os produtos daquele móvel; tirar o móvel apaga o planograma dele. O ajuste fino continua no Planograma ("Ajustar produto por produto").
- **D-10:** o botão "Montar loja" do mapa e da página da loja leva para a tela nova; o "preencher" que ficava no mapa saiu (está no passo 3).

## Editor 3D com móveis reais (2026-11-11)

- **D-11:** a tela "Montar loja" vira um **editor 3D** (vista 3D ou de planta) com móveis reais do 3D Warehouse, convertidos para GLB em `apps/web/public/store-models/` (créditos e licença em `CREDITOS.md` ali). Catálogo em `features/store-builder/domain/catalogo-moveis.ts`: gôndola (parede e dupla) por módulos de 1 m com pontas, prateleiras (1 a 5) e duas cores; geladeira por módulos; ilha, freezers, balcões e 6 caixas como peça pronta. Móveis sem arquivo, desenhados em código na medida da peça (`engine/moveis-desenhados.ts`): ilha de hortifruti e ilha de mesas encaixadas (madeira e ferro preto, para utilidades e louça).
- **D-12:** tudo o que se mexe fica num **rascunho** (no aparelho, por planta) e só vale para a Loja 3D e o planograma depois de **"Salvar alterações e publicar"**, que grava numa transação e remonta só o planograma do móvel cuja categoria, medida, tipo ou prateleiras mudaram. Se outra pessoa publicou depois que o rascunho abriu, a publicação é recusada (a versão é o `updatedAt` da planta).
- **D-13:** no próprio móvel: arrastar move (10 cm), bolas nas pontas esticam de módulo em módulo, anel gira (15°; Shift livre); a barra flutuante tem tipo, modelo, módulos, prateleiras, pontas, cores, frente/verso, girar, duplicar e tirar. Giro livre gravado em `geometry.rotation` (a Loja 3D já respeita).
- **D-14:** **loja padrão 10 × 30 m** ao criar: paredes com gôndolas, duas duplas com pontas, geladeiras e balcões no fundo, freezers, ilha e dois caixas. O módulo do planograma passou de 1,30 m para **1 m** (a medida do modelo).
- **Risco/dívida:** os GLB somam ~52 MB em `public/` (dois caixas passam de 10 MB; só baixam se escolhidos). Antes de produção: decidir se vão para o R2 e comprimir (quantização/Draco). A licença do 3D Warehouse proíbe redistribuir o modelo avulso: não há botão de baixar, mas o arquivo é público pela URL.

## Requisitos

- **RF-1:** "Montar loja" cria, para cada gôndola/ilha sem planograma, planograma + gôndola ligada + módulos + prateleiras + itens.
- **RF-2:** aviso no fim: quantas gôndolas foram montadas e com quantos produtos; se todas já tinham, diz isso.
- **RF-4:** botão "Loja 3D" ao lado do "Montar loja" (abre a visão da equipe) e atalho "Revisar" no aviso, para a tela de Planograma.
- **RF-3:** a Loja 3D passa a mostrar os produtos dos planogramas criados.

## Segurança

- Procedure com sessão e organização; o mapa tem de ser da organização e de loja (`purpose = LOJA`). Os produtos lidos são só da organização.

## Critérios de aceite

- **CA-1:** mapa com gôndolas sem planograma: depois do botão, cada uma tem um planograma ligado, com produtos agrupados por categoria.
- **CA-2:** segundo clique não cria nada novo.
- **CA-3:** mapa de outra organização devolve NOT_FOUND.

## Changelog

- 2026-11-10: spec criada.
- 2026-11-10: botão "Loja 3D" no mapa e "Revisar" no aviso (RF-4).
- 2026-11-11: tela única "Montar loja" (D-7 a D-10), frente e verso na Loja 3D. Conferido no computador: gôndola dupla com LIMPEZA na frente e Bebidas no verso (22 produtos), contrato da Loja 3D com os dois lados. Não conferido: celular e a vista 3D na tela.
- 2026-11-11: editor 3D com móveis reais, rascunho + "Salvar alterações e publicar", loja padrão 10 × 30 (D-11 a D-14). Conferido no computador: loja padrão criada e publicada, móvel arrastado, Gôndola 01 com LIMPEZA na frente e Bebidas no verso (5 prateleiras) chegando à Loja 3D. Não conferido: celular; a Loja 3D do cliente ainda desenha caixas simples, não os modelos.
- 2026-12-01: modelo "Ilha de mesas (madeira e ferro)" (`ilha-mesas`): mesa alta no meio, mesas baixas dos dois lados entrando por baixo e nicho em cima, repetindo a cada ~1,2 m; 3 níveis de produto. O "completar" que repete produtos passou a valer só para a ilha de hortifruti (antes valia para qualquer móvel desenhado). Conferido no editor da SEMPRE MIX (Expositor 02 trocado no rascunho, não publicado). Não conferido: produtos sobre as mesas, celular e a Loja 3D do cliente.
