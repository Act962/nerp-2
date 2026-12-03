# Painel de TV — pedidos da loja online

> Uma tela de TV na loja que mostra os pedidos do Catálogo Online chegando,
> com som, para a equipe separar sem ficar olhando o computador.
> Feature: `src/features/pedidos` + `src/app/router/pedidos/catalog-orders` + `src/app/(pedidos-display)/pedidos/tv`
> Criado em: 2026-12-02 · Atualizado em: 2026-12-03
> Status: 🟢 Pronto para teste

---

## Situacao atual

Existem duas telas de pedido e nenhuma serve para a TV da loja:

- **`/painel/<org>`** — TV pública, mas só mostra pedido **da cozinha** pronto
  (mesa + prato), feita para restaurante. Pedido da loja online não aparece.
- **`/pedidos` → aba "Catálogo online"** — mostra os pedidos online em três
  colunas, atualiza sozinha, mas é tela de computador: precisa do menu, letra
  pequena, sem som.

Primeiro cliente: **AKI CARNES**, que vai pôr uma TV na loja para a equipe ver
os pedidos novos do catálogo.

Arquivos que servem de base:
- `src/features/pedidos/components/tv-display.tsx` — a TV da cozinha (visual)
- `src/app/router/pedidos/catalog-orders/list.ts` — lista dos pedidos online
- `src/features/pedidos/utils/catalog-order-status.ts` — grupos de status

---

## O que foi feito

- [x] **Tela `/pedidos/tv`** — tela cheia, fundo escuro, letra grande, no
  layout do painel da cozinha. Duas colunas: **Novos** (aguardando
  confirmação, do mais antigo para o mais novo — é a fila) e **Confirmados**
  (das últimas 12 horas).
- [x] **Cartão do pedido** — número, **só o primeiro nome** do cliente,
  há quanto tempo chegou e os itens com quantidade na unidade ("1,5 kg
  Picanha"). Sem telefone, endereço ou valor: a TV fica à vista de quem está
  na loja.
- [x] **Som de pedido novo** — um aviso curto quando entra um pedido que a
  tela ainda não tinha visto. O navegador só deixa tocar som depois de um
  toque na página, então a tela abre com o botão "Ativar som e tela cheia".
  Pedido que já estava na tela quando ela abriu não toca.
- [x] **Atualiza sozinha** a cada 10 s (poll, como o resto do /pedidos).
- [x] **Botão "Abrir na TV"** na aba "Catálogo online" do /pedidos.
- [x] **Procedure `kitchen.catalogOrders.tv`** — autenticada e escopada na
  org, só os campos que a TV mostra.
- [x] **TV alinhada com o Órbita** — a atendente trabalha no Chat/funil do
  Órbita; cada etapa do card depois do pagamento (Separado, Em rota, Entregue)
  chega aqui por `catalogOrder.updateStage` (S2S, escopo `sales:rw`) e vira
  `Sale.fulfillmentStage` + status (PROCESSING / COMPLETED). A TV mostra o selo
  da etapa em **Confirmados** (Pago → Separado ou Pronto p/ retirar → Em rota)
  e tira o pedido entregue. O acompanhamento do cliente já é o portal do
  Órbita, que mostra as mesmas etapas. Lado Órbita: branch
  `feature/W-catalogo-etapas-para-nerp-20261203` (evento
  `nerp/catalog-order.stage-changed`).

## Decisoes tomadas

- **A TV fica logada** (mesma permissão `pedidos`), em vez de link público
  como o `/painel/<org>` da cozinha. O slug da org é fácil de adivinhar
  (`akicarnes`), e a lista de pedidos online tem nome e o que cada cliente
  comprou — link público por slug exporia isso para qualquer um. Logar a TV
  uma vez com um usuário da loja resolve sem token, sem migration. A sessão do
  Better Auth se renova com o uso, e a TV fica fazendo poll o dia inteiro.
- **Rota `/pedidos/tv` no grupo `(pedidos-display)`** — fica sob `/pedidos`
  (já liberado no `middleware.ts`) sem herdar o menu lateral do ERP.
- **Som gerado pelo navegador** (Web Audio), sem arquivo de áudio.

## Rejeitado

- **Link público com token por org** — exigiria campo novo, tela para gerar e
  revogar o token. Fica para quando alguém precisar de TV sem login.
- **Juntar com a TV da cozinha** — públicos e dados diferentes (mesa/prato vs.
  cliente/itens). A cozinha continua em `/painel/<org>`.

---

## Criterios de aceite

- **CA-1** — Com a TV aberta em `/pedidos/tv` e o som ativado, um pedido feito
  na loja online aparece em **Novos** em até 10 s, com som.
- **CA-2** — Confirmar o pedido em /pedidos (ou aprovar no PDV) tira o pedido
  de **Novos**; confirmado, ele passa para **Confirmados**.
- **CA-3** — O cartão mostra só o primeiro nome; não aparece telefone,
  endereço nem valor.
- **CA-4** — Usuário sem a permissão `pedidos` não abre a tela; outra org não
  aparece (a procedure filtra por `context.org.id`).

---

## Proximos passos

- [ ] **Entrega ou retirada no cartão antes da separação** — a venda não guarda o
  modo escolhido no checkout; hoje ele só aparece quando o Órbita manda a etapa
  ("Pronto p/ retirar" é retirada).
- [ ] Botão "Separado" na própria TV (tela touch) para marcar o pedido.
- [ ] Link público com token, se alguma loja precisar de TV sem login.
