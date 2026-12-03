# WMS — P0 de fidelidade: endereço × saldo, carga confirmada e versão do galpão

> Primeira entrega da auditoria do gêmeo digital (`docs/orbita-station-auditoria-digital-twin.md` no repo do Órbita).
> Objetivo: o que o WMS mostra (e o Órbita Station desenha) é verdade ou aparece marcado como divergente.
> Feature: `src/features/wms` + `src/app/router/wms`
> Criado em: 2026-11-04 · Status: ✅ implementado (dev) · branch `feature/W-nerp-wms-galpao-20261103`
> Depende de: [`wms-galpao.md`](./wms-galpao.md), [`wms-entregas.md`](./wms-entregas.md)

---

## Situacao atual

- **Endereçar não confere o saldo:** dá para pôr 500 unidades num endereço com 100 de saldo.
- **Venda e compra não mexem nos endereços:** depois de vender, o galpão continua com as caixas que já saíram. É a decisão da spec `wms-galpao` (endereço não é saldo), mas hoje essa divergência não aparece em lugar nenhum.
- **"Carregado" é um clique, sem confirmação:** a carga não guarda quem passou cada etapa nem quando, exceto a saída e a entrega.
- **O Órbita relê o galpão inteiro a cada 60 s,** mesmo sem nenhuma mudança.

## O que reaproveita

- **Saldo de referência do galpão:** o mesmo de `loadWarehouse`. Com filial, o saldo da filial (`ProductBranchStock`); sem filial, `Product.currentStock`.
- **Livro-razão:** `StockMovement`. Todo endereçamento, venda e compra já grava nele, e a versão do galpão usa a data do último movimento.
- **Escopo `stocks:rw`:** a chave do Órbita já tem esse escopo, então ninguém precisa reconectar.

## Mudanças

**1. Endereço × saldo**
- `wms.putAway` recusa quando *soma já endereçada no galpão + quantidade nova > saldo de referência*. A mensagem diz quanto ainda cabe. Mover e retirar não mudam a soma e seguem como estão.
- `loadWarehouse` devolve, por produto, `overAddressedQuantity`: quanto a soma dos endereços passa do saldo, ou 0. Devolve também o total `divergence { productCount, quantity }`.
- **Telas:**
  - o WMS do NERP mostra o indicador "Endereço acima do saldo";
  - o painel do endereço avisa: "os endereços somam X, o saldo é Y: confira (venda ou ajuste sem baixa no endereço)";
  - nada é ajustado sozinho.

**2. Carga com quem e quando**
- **Colunas novas em `DeliveryLoad`, todas opcionais:**
  - `loadingStartedAt`, `loadingStartedById`;
  - `loadedAt`, `loadedById`;
  - `dispatchedById`, `deliveredById`.
- **`wms.advanceLoad` grava a data e o usuário de cada etapa.**
- **"Terminar carga" (LOADING → LOADED) pede confirmação:** "Confirmo que os N pedidos foram conferidos e estão no veículo". Sem o `confirmed: true` na entrada, o servidor recusa.
- **Para o Órbita, `toStationLoad` passa a mandar:**
  - `isLoadConfirmed`;
  - `loadedAt`;
  - o primeiro nome de quem confirmou.

**3. Versão do galpão**
- **Rota nova `wms.getWarehouseVersion({ warehouseId })`,** liberada para o escopo `stocks:rw`.
- **Devolve `{ version, checkedAt }`.** A `version` é um texto montado com:
  - o último `StockMovement` da organização;
  - o último `updatedAt` das cargas, das ruas e dos objetos da planta do galpão;
  - o `updatedAt` do próprio galpão;
  - a quantidade de itens, prédios e cargas abertas;
  - a quantidade de pedidos nelas;
  - o último `syncedAt` do saldo da filial.
- **É aproximada de propósito.** Uma mudança fora dessa lista só aparece na leitura completa seguinte, que o Órbita faz pelo menos a cada 10 minutos.

## Segurança de dados

- Tudo filtrado pela `organizationId` da sessão ou da chave S2S.
- **A rota de versão não devolve dado de negócio:** só datas e contagens.
- **O Órbita continua só lendo.** Nenhuma rota de escrita fica liberada para a chave dele.
- **Primeiro nome de quem confirmou a carga** é o mesmo nível de dado que o motorista já tem hoje.

## Critérios de aceite

- [x] **CA-1:** endereçar mais que o saldo livre → recusado, com a mensagem de quanto cabe.
- [x] **CA-2:** (conferido com a divergência que já existia nos dados de teste: 9 produtos; a venda nova não foi feita) vender um produto já endereçado (saldo cai abaixo da soma dos endereços) → o WMS e o Órbita mostram a divergência; o endereço não muda sozinho.
- [x] **CA-3:** "Terminar carga" sem confirmar → não avança; confirmando → grava `loadedAt` e `loadedById`.
- [x] **CA-4:** sem nenhuma mudança, duas chamadas a `getWarehouseVersion` devolvem a mesma versão; depois de endereçar, a versão muda.

## Pendencias

- [x] Migration `20261104120000_wms_carga_confirmada` aplicada no banco de dev (2026-11-04). Inclui o índice `(organizationId, createdAt)` em `stock_movements`: em produção, criar o índice trava escrita na tabela por alguns segundos.
- [ ] As docas ("Doca 1"…) aparecem em "Áreas do processo" com "Criar 2 vagas": excluir as docas dessa lista (tarefa separada).

## Changelog

- 2026-11-04: spec criada a partir da auditoria do gêmeo digital (P0).
