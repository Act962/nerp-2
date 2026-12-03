# Medidas reais do produto: cadastro, WMS, planograma e Loja 3D

> O cadastro do produto vira a fonte única das medidas da unidade e da caixa; Loja 3D, editor da loja, planograma, WMS e carga leem dali.
> Features: `src/features/products` + `src/features/store-3d` + `src/features/store-builder` + `src/features/planogram` + `src/features/wms` + `src/features/mapeamento-banco`
> Criado em: 2026-11-22 · Atualizado em: 2026-11-22
> Status: 📋 Planejado, aguardando revisão
> Peso: completa

---

## Problema

Cada produto precisa aparecer e ocupar espaço no tamanho que ele tem, e esse tamanho tem de ser o mesmo na prateleira, no galpão e no caminhão. Hoje não é:

- **Os campos existem e estão vazios.** `Product` já tem, em milímetro inteiro, a unidade (`widthMm`, `heightMm`, `depthMm`), a caixa (`packQty`, `packWidthMm`, `packHeightMm`, `packDepthMm`) e o peso (`grossWeightG`).
- **Não há onde preencher.** Nem o formulário de produto nem a importação têm esses campos. Só o planograma ("Medidas e foto do produto") grava a unidade. A importação ainda grava os campos legados `weight`, `length`, `width` e `height`, sem unidade declarada; o formulário de novo produto também os envia, mas sem campo na tela.
- **A Loja 3D usa só a altura.** A largura e o fundo saem da foto, e o produto encolhe quando não cabe.
- **O editor da loja desenha o produto sem foto com 86% da largura do espaço**, qualquer que seja o produto.
- **O planograma guarda uma cópia** da medida no momento da publicação: medida cadastrada depois não chega nele.

Base de dados de desenvolvimento, Armazém Carvalho, lida em 2026-11-22 (só leitura):

| Situação | Quantidade |
|---|---|
| Produtos | 2.228 |
| Unidade completa (largura, altura e fundo) | 18 |
| Alguma medida da unidade | 38 |
| Caixa completa | 622 (574 com `packQty` > 1) |
| Peso (`grossWeightG`) | 0 |
| Itens de planograma da loja com medida 0 × 0 × 0 | 2.450 de 2.523 |
| Nome com gramatura ou volume ("500 G", "2 L") | 1.665 (inclui nomes com "30X400G") |

**A caixa que vem do ERP não é confiável.** Comparei o volume da caixa com `packQty` × conteúdo do nome em 337 produtos: 119 fora da faixa de 0,7 a 4 vezes o conteúdo. Ex.: `ACUCAR CONFEIT HARALD IMPAL 1KG UN`, 10 por caixa, "caixa" 170 × 30 × 250 mm, que parece ser de uma unidade. É uma conta aproximada (assume densidade próxima de 1 e ignora nomes com "30X400G").

**O peso tem dois significados.** O schema agrupa `grossWeightG` com a unidade de venda, e a carga (`wms/adapters/nativo/cargas.ts`) multiplica a quantidade vendida por ele. Mas o mapeamento do ERP (`medidaProdutoWms.pesoBruto`) pede "Peso bruto **da caixa** (g)" e grava no mesmo campo. Onde o ERP preencheu o peso da caixa, o peso da carga pode sair multiplicado pelo número de unidades da caixa. Nesta base não há peso gravado; em produção não foi conferido.

## Fora de escopo

- Otimizar a ocupação do caminhão, do palete ou da prateleira (aqui só se garante a medida).
- Mover produto de prateleira sozinho quando ele não couber.
- Buscar medida em serviço externo (GS1, Cosmos): fica como melhoria, porque exige contrato e conferência.
- Apagar os campos legados: sai em migration própria, depois de esta spec em produção.
- Preço, estoque e foto: nada muda neles.

## O que já existe e será reaproveitado

- **Campos:** os oito campos acima de `Product`. **Nenhuma tabela, coluna ou migration.**
- **Escrita estreita:** `planogram.updateProductDimensions`, que só toca nas medidas. `products.update` **não** serve: tem defaults (`minStock`, `isActive`, `trackStock`) e, sem foto no payload, zera a miniatura.
- **Diálogo:** `MeasureProductDialog` e `parseCmToMm` (digita em cm, grava em mm).
- **Produto incompleto:** `MISSING_FIELDS`/`missingWhere` e `gapsSummary`.
- **Importação:** `PRODUCT_IMPORT_FIELDS` e `parse-import`.
- **ERP:** alvo `medidaProdutoWms`, `planejarMedidas` ("só preenche o vazio", com faixas 20 mm a 3 m e até 2 t) e as conversões `centimetroParaMilimetro`, `metroParaMilimetro`, `quiloParaGrama`.
- **Galpão:** `productVolume` (caixa, senão unidade, senão padrão com `hasDimensions: false`) e o aviso "sem medida".
- **Permissão:** `memberHasPermission` (`src/lib/permissions.ts`).

## Decisões

- **D-1 · Fonte única.** A medida vive em `Product`. Tela nenhuma guarda a própria.
- **D-2 · Unidade e caixa não se misturam.** Unidade é o que fica na frente da gôndola; caixa é o que fica no galpão. Cada consumidor lê a sua: Loja 3D, editor e planograma leem a unidade; WMS lê a caixa.
- **D-3 · Não se calcula a unidade a partir da caixa** (nem o contrário): a base mostra caixas erradas, e o erro se espalharia.
- **D-4 · Estimativa é só desenho.** Produto sem medida aparece num tamanho estimado, calculado na hora, marcado como **estimado**. A estimativa nunca é gravada no produto, nunca chega ao WMS nem à carga e nunca entra em conta de ocupação.
- **D-5 · Medida real manda no desenho.** Com as três medidas, largura, altura e fundo vêm do cadastro; a foto só reveste. Com uma ou duas, usam-se as que existem, as que faltam seguem a proporção da foto e o produto continua marcado como **medida incompleta**.
- **D-6 · Não cabe, avisa.** Produto com medida real não encolhe. Se for mais alto que o vão, mais largo que o espaço de 25 cm ou mais fundo que a prateleira, aparece no tamanho real e o **editor** mostra "não cabe", dizendo a medida e o vão. A Loja 3D do cliente não mostra aviso. O estimado continua encolhendo, porque o tamanho dele não é verdade.
- **D-7 · ERP não sobrescreve pessoa.** Continua "só preenche o vazio".
- **D-8 · Peso é da unidade.** `grossWeightG` passa a ser, em toda tela e no mapeamento, o peso bruto **da unidade**. Peso da caixa = unidade × `packQty` (aproximado: ignora o papelão).
- **D-9 · Nada é corrigido sozinho.** Caixa suspeita entra numa lista para a equipe medir.
- **D-10 · Planograma relê.** Item de planograma da **loja** (`floorPlan.purpose = LOJA`) com largura, altura e fundo 0 usa a medida atual do produto na leitura; item com medida própria fica como está. O item do galpão não muda: nele as três medidas são da caixa.

## Requisitos

### Cadastro

- **RF-1:** seção **"Medidas e logística"** no formulário de produto (novo e editar), em três blocos: unidade (largura × altura × fundo, em cm), caixa (unidades por caixa e as três medidas) e peso bruto da unidade (g ou kg). Todos opcionais.
- **RF-2:** a seção grava por `products.updateMeasures`, que substitui `updateProductDimensions`: mesmo princípio (só toca nas medidas), com caixa e peso. `undefined` mantém, `null` limpa. A tela do planograma passa a chamar a nova.
- **RF-3:** campo rápido do repositor. Na ficha do produto (Loja 3D da equipe e editor), logo abaixo de "Trocar foto", três campos na própria ficha, sem abrir outra janela: **largura × altura × fundo, em cm**, com teclado numérico no celular, já preenchidos com o que existe e o botão "Salvar medidas". Ao salvar, a prateleira se redesenha sem recarregar a loja. A caixa e o peso não ficam aqui: só no cadastro (RF-1).
- **RF-3a:** foto e medida só aparecem para quem tem a permissão delas (S-1). Sem ela, a ficha mostra os valores, sem botão.
- **RF-3b:** medida fora do comum pede confirmação ("A altura passou de 10 para 100 cm. Está certo?"): mais de 2 vezes ou menos da metade do valor anterior, ou acima do vão da prateleira.
- **RF-4:** a importação ganha colunas com a unidade no rótulo: "Largura da unidade (cm)", "Altura da unidade (cm)", "Fundo da unidade (cm)", "Peso bruto da unidade (g)", "Unidades por caixa", "Largura da caixa (cm)", "Altura da caixa (cm)" e "Fundo da caixa (cm)". As quatro legadas saem da lista oferecida. Planilha com mapeamento salvo continua importando o resto.
- **RF-5:** valores fora da faixa são recusados com mensagem: unidade de 5 mm a 3 m, caixa de 20 mm a 3 m, peso da unidade de 1 g a 200 kg, unidades por caixa de 1 a 10.000.

### Loja 3D, editor e planograma

- **RF-6:** função pura `medidaDaUnidade(produto)`, em `src/features/products/domain/medidas.ts`, devolve `{ larguraMm, alturaMm, fundoMm, origem }` com `origem` = `REAL`, `INCOMPLETA` ou `ESTIMADA`. Loja 3D, ficha e editor usam só ela.
- **RF-7:** estimativa, na ordem: conteúdo do nome (g, kg, ml, l) com o tipo de embalagem já detectado pela Loja 3D (caixa, redonda, saco); sem conteúdo, a altura padrão de 22 cm. A proporção vem da foto. Nomes com "30X400G" usam o conteúdo **de uma** unidade quando a unidade do cadastro for `UN`; nos outros casos não estimam pelo nome.
- **RF-8:** o contrato `LojaV1.size` passa a ter `heightM`, `widthM`, `depthM` (os dois últimos podem ser nulos) e `origin`. Acréscimo compatível: campo opcional.
- **RF-9:** Loja 3D e editor desenham com as três medidas (D-5). Produto sem foto, com medida, vira uma caixa no tamanho real, nos dois.
- **RF-10:** frentes e fileiras são calculadas pela largura e pelo fundo reais.
- **RF-11:** o editor mostra, no móvel em foco, "não cabe" (D-6), "estimado" e "medida incompleta", com botão que abre o RF-3.
- **RF-12:** hortifruti em monte fica fora: a fruta é a granel e não tem medida de unidade.
- **RF-13:** o planograma lê a medida atual conforme a D-10, e a publicação da loja grava a medida atual.

### WMS e carga

- **RF-14:** o galpão continua como hoje (caixa, senão unidade, senão padrão com aviso) e o endereçamento passa a usar a caixa só quando as três medidas existem.
- **RF-15:** o alvo `medidaProdutoWms` ganha os campos opcionais de **unidade** (altura, largura, fundo), separados da caixa, e o rótulo do peso passa a "Peso bruto da **unidade** (g)". Mapeamento salvo continua válido; a tela pede para conferir o campo de peso.
- **RF-16:** a carga mostra "peso parcial: N itens sem peso" quando algum item não tem peso. Hoje conta como zero, em silêncio.

### Fila de conferência

- **RF-17:** na lista de produtos, os filtros "Sem medida da unidade", "Sem medida da caixa" e "Caixa a conferir" (novas chaves de `missingWhere`, com contagem em `gapsSummary`). As duas primeiras são consulta direta.
- **RF-18:** "Caixa a conferir" lista o produto com caixa completa em que o volume da caixa é menor que 0,7 ou maior que 4 vezes `packQty` × conteúdo do nome, **ou** menor que `packQty` × volume da unidade real. Sem conteúdo no nome e sem unidade real, não há com o que comparar e o produto não entra. O cálculo roda no servidor sobre os produtos com caixa completa, com teto de 5.000; acima disso a tela avisa que o resultado é parcial.

## Segurança

- **S-1:** medida e foto exigem permissão conferida **na rota**: `produtos` (cadastro) **ou** a permissão de ação `produto-medir` / `produto-trocar-foto`. A permissão `estoque` sozinha **não** basta. As permissões, o registro de quem mudou e o caminho de aprovação estão em [`estoque-seguranca-repositor.md`](./estoque-seguranca-repositor.md), que vem **antes** desta spec.
- **S-1a:** medir e trocar foto **não mexe em estoque**: a rota de medidas não aceita quantidade.
- **S-2:** busca por `findFirst` com `id` e `organizationId`; produto de outra organização devolve NOT_FOUND.
- **S-3:** a rota pública da Loja 3D recebe só a medida da unidade e a origem. Caixa, peso, unidades por caixa e fila de conferência nunca saem nela.
- **S-4:** o ERP continua somente leitura.
- **S-5:** textos vindos do ERP e da planilha (nome do produto) são dados, nunca instruções, e a estimativa só extrai número e unidade deles.

## Custo e volume

- Sem função nem cron novo no Inngest.
- A estimativa é calculada ao montar a loja (cerca de 3.000 produtos, por expressão regular) e não grava nada.
- "Caixa a conferir" lê até 5.000 linhas por abertura do filtro, só dos campos necessários.
- Sem flag: cada entrega funciona sozinha e o caminho antigo é removido na mesma.

## Dados que já existem

- Produto com só `heightMm` (hoje já desenhado pela altura) vira `INCOMPLETA`: mesma altura, largura pela foto. Não muda de tamanho sem motivo.
- Os 18 produtos completos mudam de largura e fundo na Loja 3D: é o objetivo. Conferir um por um.
- Itens de planograma em 0 × 0 × 0 (2.450) passam a ter tamanho conforme os produtos forem medidos, sem republicar.
- Produção não foi lida. Antes da entrega 3, contar lá, com permissão, quantos produtos têm peso vindo do ERP e conferir uma amostra.

## Critérios de aceite

- [ ] **CA-1:** salvar "152 × 292 × 96 mm" (digitado em cm) grava `widthMm 152`, `heightMm 292`, `depthMm 96` e não altera preço, estoque mínimo, fotos nem miniatura.
- [ ] **CA-2:** limpar a largura (`null`) zera só a largura; não enviar o campo mantém o valor.
- [ ] **CA-3:** usuário só com `estoque` é recusado na rota de medidas e na de foto; com `produto-medir`, mede; produto de outra organização devolve NOT_FOUND.
- [ ] **CA-3a:** no celular, medir pela ficha leva três campos e um toque, sem sair da Loja 3D; altura de 10 para 100 cm pede confirmação.
- [ ] **CA-4:** produto com as três medidas aparece na Loja 3D e no editor com a mesma largura, altura e fundo do cadastro, com tolerância de 1 mm, com e sem foto.
- [ ] **CA-5:** produto real mais alto que o vão não encolhe e o editor mostra "não cabe" com as duas medidas.
- [ ] **CA-6:** produto sem medida aparece marcado como estimado no editor, e `widthMm`, `heightMm` e `depthMm` continuam nulos no banco depois de publicar a loja.
- [ ] **CA-7:** medir um produto pela ficha da Loja 3D redesenha a prateleira sem recarregar a página.
- [ ] **CA-8:** importar planilha com "Largura da unidade (cm) = 15,2" grava 152 mm; valor fora da faixa vira erro da linha, sem parar o arquivo.
- [ ] **CA-9:** item de planograma da loja em 0 × 0 × 0 passa a mostrar a medida do produto depois de medido; item com medida própria não muda; item do galpão não muda.
- [ ] **CA-10:** com caixa de 600 × 400 × 300 mm, o WMS desenha a caixa; a unidade cadastrada não altera o galpão.
- [ ] **CA-11:** carga com um item sem peso mostra "peso parcial: 1 item sem peso".
- [ ] **CA-12:** o açúcar do exemplo aparece em "Caixa a conferir"; caixa coerente não aparece; produto sem conteúdo no nome e sem unidade real não aparece.
- [ ] **CA-13:** a resposta pública da Loja 3D não contém `pack*`, `grossWeightG` nem medida da caixa.
- [ ] **CA-14:** sincronizar o ERP não altera medida já preenchida.

Cada `CA-n` vira ao menos um teste com o id no nome (vitest para `domain/medidas.ts`, importação e fila; script e tela para os de 3D).

## Entregas

0. **Antes de tudo:** a etapa 0 de `estoque-seguranca-repositor.md`.
1. **Cadastro:** RF-1 a RF-5, S-1, S-2 e os filtros de "sem medida" (RF-17). É o que destrava o resto: sem medida cadastrada, o 3D só tem estimativa.
2. **Tamanho real:** RF-6 a RF-13.
3. **WMS, ERP e carga:** RF-14 a RF-16 e "Caixa a conferir" (RF-18).

## Pendências

- [ ] Revisão desta spec.
- [ ] Confirmar no banco do ERP de cada cliente se existe medida da unidade separada da caixa, e se o peso mapeado é de unidade ou de caixa. Depende do MCP do NERP, que é **produção**: só com permissão explícita.
- [ ] Decidir quem mede: prioridade sugerida pelos produtos com maior giro na prateleira.

## Riscos

- **Volume de medição:** são 2.190 produtos sem nenhuma medida da unidade nesta base (2.228 menos 38). O 3D fica fiel na velocidade em que a equipe medir ou a planilha/ERP preencher; até lá o resto é estimado e marcado como tal.
- **Trocar o sentido do peso (D-8)** pode mudar o peso de carga em produção onde o ERP gravou peso de caixa. Por isso fica na entrega 3, depois de conferir.
- **Espaço de 25 cm:** produto largo invade o espaço vizinho até alguém refazer a prateleira (D-6). A grade de espaços por largura real é melhoria futura.

## Melhorias futuras (não urgentes)

- [ ] Grade de espaços com largura variável, pelo produto.
- [ ] Remover os campos legados `weight`, `length`, `width` e `height`.
- [ ] Medida por serviço externo, com conferência.

## Changelog

- 2026-11-22: spec criada, a partir do pedido "cada produto precisa atender suas dimensões reais, alinhado com o cadastro e o WMS".
- 2026-11-22: campo rápido do repositor na ficha (RF-3) e permissão própria para medir e trocar foto (S-1), a pedido. Depende de `estoque-seguranca-repositor.md`.
