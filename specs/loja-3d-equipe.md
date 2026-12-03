# Loja 3D — entrega 2: equipe (estoquista e repositor)

- **Status:** em implementação (2026-11-10)
- **Peso:** leve
- **Base:** [`loja-3d.md`](./loja-3d.md) (motor, planta e contrato `LojaV1`).

## Problema

O repositor precisa ver na loja onde está faltando produto e agir ali: ver os dados do produto, movimentar o estoque e pedir reposição, sem trocar de tela.

## Decisões

- **D-1:** rota com login, `/loja-3d/[storeId]`, em tela cheia, com a permissão `estoque`. O cliente nunca chega nela.
- **D-2:** estoque da loja = `StoreProduct.currentStock` (o mesmo da tela "Reposição" da loja); sem esse registro, vale o estoque geral do produto. Mínimo idem.
- **D-3:** **ruptura** = estoque da loja ≤ 0 (vermelho); **perto da ruptura** = abaixo do mínimo (âmbar).
- **D-4:** "Solicitar reposição" cria a tarefa `REPOSICAO` do WMS (`WarehouseTask`), no WMS da loja; sem WMS, na planta da loja. O **preço ajustado é só sugestão** (vai nas observações da tarefa): nada muda de preço sozinho.
- **D-5:** a equipe vê todos os produtos ativos nas prateleiras (com ou sem foto), não só os do catálogo.

## Requisitos

- **RF-1:** prateleira com ruptura em vermelho e perto da ruptura em âmbar.
- **RF-2:** botão de alertas com a lista de rupturas e de quase rupturas; tocar leva até a prateleira.
- **RF-3:** tocar no produto mostra nome, preço, unidade, código de barras, localização, SKU, validade, estoque da loja e mínimo, "Adicionar foto", "Histórico de movimentações" e "Movimentar produto" (abre a "Nova movimentação" com o produto já escolhido).
- **RF-4:** "Solicitar reposição" com quantidade e preço sugerido.

## Segurança

- Procedures com sessão e `organizationId`; a loja tem de ser da organização. Dados de estoque e código só nesta rota (o contrato público continua sem eles).

## Critérios de aceite

- **CA-1:** produto com estoque da loja 0 fica vermelho; abaixo do mínimo, âmbar.
- **CA-2:** "Solicitar reposição" cria uma tarefa `REPOSICAO` com a quantidade e a observação do preço sugerido.
- **CA-3:** loja de outra organização devolve NOT_FOUND.

## Changelog

- 2026-11-10: spec criada.
- 2026-11-10: implementada e conferida (alertas, painel do produto, pedido de reposição criando a tarefa `REPOSICAO`). Risco: a tarefa de loja sem WMS tem endereço "Loja · Gôndola…", que não tem QR no WMS.
