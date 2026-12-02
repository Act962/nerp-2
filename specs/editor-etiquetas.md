# Editor de etiquetas — gôndola, produto e preço por forma de pagamento

> Desenhar e imprimir etiquetas de produto a partir do cadastro e das tabelas de
> preço do NERP, no mesmo molde do editor de cupom.
> Feature: `src/features/label-designer` + `src/app/router/label-template` + `src/app/(main)/(rest)/estoque/etiquetas`
> Criado em: 2026-12-02 · Atualizado em: 2026-12-02
> Status: 📋 Planejado

---

## Situacao atual

O NERP não imprime etiqueta de produto. Existem três coisas parecidas, nenhuma
resolve:

- **Editor de cupom** (`features/receipt-designer`, `ReceiptTemplate`) — lista de
  blocos em JSON, um renderizador só para prévia e impressão, papel 80/58 mm e
  A4. É o molde certo, mas só conhece dados de VENDA.
- **"Montar etiqueta" do Catálogo Promocional** — monta a etiqueta de preço que
  vai na ARTE do encarte (Konva, De/Por, validade). Não imprime em bobina.
- **Etiqueta de endereço do WMS** (`/wms/<galpão>/etiquetas`, branch WMS) —
  layout fixo 20 × 8 cm com Code128 + QR. O Code128 caseiro está em
  `features/wms/lib/code128.ts`, ainda fora da main.

Primeiro cliente: **AKI CARNES**. Açougue com três preços por produto (a prazo,
PIX/débito, espécie — ver `pdv-preco-por-pagamento.md`), que quer a tabela de
preços na gôndola e no balcão. A etiqueta de PESAGEM continua na balança Toledo
Prix 5 Plus (desenhada no MGV): não é escopo deste editor.

Arquivos que servem de base:
- `src/features/receipt-designer/` — editor de blocos, `receipt-render.tsx`, `receipt-print.tsx`
- `src/app/router/receipt-template/index.ts` — CRUD de template com `isDefault`
- `src/features/precos/server/resolve-price.ts` — `resolveManyPrices` (preço vigente por tabela)
- `prisma/schema.prisma` — `ReceiptTemplate`, `PriceList`, `ProductPrice`

---

## Pendencias

### Critico

- [ ] **Modelo `LabelTemplate`** (`prisma/schema.prisma`) — `organizationId`,
  `name`, `kind` (`GONDOLA` | `PRODUTO` | `ENDERECO` | `VOLUME`), `widthMm`,
  `heightMm`, `perSheet` (colunas × linhas quando o papel é A4/carta),
  `blocks Json`, `isDefault` por `kind`, `version Int`. Um modelo só para todas
  as etiquetas do sistema — o WMS (R11.1 de
  `wms-coletor-inteligente-diagnostico.md`) usa a mesma tabela em vez de criar
  outra. O cupom (`ReceiptTemplate`) fica separado.
- [ ] **Gerador único de código de barras** (`src/utils/barcode/`) — EAN-13,
  Code128 e QR num lugar só. Promove o `code128.ts` do WMS em vez de duplicar;
  QR segue no `qrcode.react`. Aceite: lido por leitor real no PDV.
- [ ] **Preço vindo do PDV** — a etiqueta lê o preço por `resolveManyPrices`,
  nunca do `salePrice` cru: promoção vigente e tabela da forma de pagamento
  têm que sair iguais ao que o caixa cobra. Aceite: preço da gôndola = preço do
  PDV para a mesma tabela.

### Funcional

- [ ] **Blocos** (`features/label-designer/lib/types.ts`) — `text` com
  variáveis, `price` (uma tabela de preço escolhida no bloco, com rótulo:
  "A prazo", "PIX/Débito", "Espécie"), `barcode` (EAN do produto, código da
  balança ou SKU), `qr` (loja online, página do produto ou valor livre),
  `logo`, `image` (foto do produto), `divider`, `box` (fundo/contorno). Campo
  novo entra opcional ou com default, como no cupom.
- [ ] **Variáveis** — `{{nome}}`, `{{codigo}}` (código da balança),
  `{{sku}}`, `{{ean}}`, `{{unidade}}` ("/kg", "/un"), `{{categoria}}`,
  `{{preco:<tabela>}}`, `{{validade}}`, `{{data}}`, `{{loja}}`.
- [ ] **Tela de impressão** (`/estoque/etiquetas`) — escolher modelo + produtos
  (busca, categoria, "todos com preço alterado desde…"), quantidade por
  produto, prévia da folha. Imprime pelo navegador (`@page` com o tamanho do
  modelo), como o cupom.
- [ ] **Fila de reimpressão por mudança de preço** — ao mudar `salePrice` ou um
  `ProductPrice`, o produto entra em "etiquetas desatualizadas". A tela mostra
  a fila e imprime de uma vez. Sem isso a gôndola diverge do caixa na primeira
  troca de preço.
- [ ] **Registro de impressão** (`PrintJob`) — modelo e versão usados, produtos,
  quem imprimiu, quando. Reimpressão aponta a original. Base para a fila acima e
  para a auditoria do WMS (R11.1).
- [ ] **Presets** — "Gôndola 3 preços" (nome, código, A prazo / PIX-Débito /
  Espécie, QR da loja online), "Gôndola simples" (nome + preço + EAN),
  "Produto embalado" (nome, peso, validade, EAN). Tamanhos de partida:
  100 × 30 mm, 60 × 40 mm, 40 × 25 mm e folha A4 com N por página.

### UX

- [ ] **Editor sem rolagem** — mesmo padrão dos editores em dialog
  (`.agents/skills/no-scroll-editor-dialog`): blocos à esquerda, prévia em
  escala real ao centro, propriedades à direita.
- [ ] **Prévia com produto real** — escolher um produto da org para ver a
  etiqueta preenchida (nome longo, preço com centavos, sem EAN).
- [ ] **Página na lista de permissões** — chave `etiquetas` em
  `PAGE_PERMISSIONS`, item no menu Estoque.

### Qualidade de codigo

- [ ] **Renderizador único** — prévia e impressão saem do mesmo componente,
  como `receipt-render.tsx`; nada de segundo layout para o PDF.
- [ ] **Testes** — unit da substituição de variáveis e do gerador de código
  (dígito do EAN-13, Code128 conhecido); integração da listagem de preços por
  tabela com duas orgs (isolamento).

---

## Decisoes tomadas

- **Um `LabelTemplate` para o sistema todo** — gôndola, produto, endereço e
  volume do WMS. Criar uma tabela por tipo repetiria editor e fila de
  impressão.
- **Cupom continua no `ReceiptTemplate`** — dado de venda, ciclo de vida
  diferente; juntar os dois só complica os dois.
- **Preço sempre por `resolveManyPrices`** — a etiqueta não pode ter regra de
  preço própria; ela mostra o que o PDV cobra.
- **Impressão pelo navegador primeiro** — PDF/HTML com `@page`. ZPL/TSPL e
  agente local no `apps/desktop` só depois de medir a impressora real do
  cliente (D7 do diagnóstico do WMS).
- **Etiqueta da balança fica na balança** — a Prix 5 Plus imprime no ato da
  pesagem com peso real. O NERP entrega código + preço para o MGV (ver
  "Melhorias futuras"), não desenha essa etiqueta.

---

## Proximos passos

1. `LabelTemplate` + `PrintJob` + migration (bump do `SCHEMA_VERSION`).
2. Gerador único de código em `src/utils/barcode/` (trazendo o Code128 do WMS).
3. Editor de blocos copiando a estrutura do `receipt-designer`.
4. Tela `/estoque/etiquetas` com seleção de produtos e impressão.
5. Preset "Gôndola 3 preços" validado com a AKI CARNES numa impressora real.
6. Fila de reimpressão por mudança de preço.

---

## Melhorias futuras (nao urgentes)

- [ ] Exportar o arquivo de itens do MGV (Toledo) com código e preço a prazo,
  para a balança ficar igual ao NERP sem digitar.
- [ ] ZPL/TSPL direto para Zebra/Argox/Elgin via `apps/desktop`.
- [ ] Cartaz A4/A3 da tabela de preços (mesmo editor, papel grande) para a
  comunicação interna da loja.
- [ ] Etiqueta de oferta com validade puxando a promoção do produto.
