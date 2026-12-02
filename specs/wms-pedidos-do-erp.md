# WMS: pedidos do ERP andando pelas áreas do galpão espelhado

> Par da spec 0145 do Órbita Station (pedido andando pelas salas e áreas). Feature: `src/features/wms` (adapter `espelho-erp`) e `src/features/mapeamento-banco`.
> Criado em: 2026-11-05 · Status: 📋 em revisão · Peso: completa

## 1. Problema

No galpão espelhado do Armazém Carvalho (Winthor + SWMS), o pedido é feito, separado, conferido e faturado no Winthor. Hoje o espelho do NERP traz só estoque, endereços e validade. Resultado: o Station mostra as áreas vazias, e ninguém vê quais pedidos estão em separação, quais estão esperando a conferência e quais já estão prontos para sair.

## 2. O que reaproveita

- **Mapeamento do banco** (`mapeamento-banco`): ALVOS, conversões, guarda de SQL só de leitura e leitura por janela em tabela grande. Entra o alvo novo `pedidoEmAndamento`.
- **Adapter `espelho-erp`** e o contrato Galpão v1, que já levam `loads`, `tasks` e `occurrences`.
- **Áreas do processo** (spec `wms-areas-padrao`), que agora todo galpão tem.
- **`ExternalSeller`**: liga o vendedor do Winthor (`CODUSUR`) ao membro, para mostrar o nome dele.

Nada é gravado no Oracle. Nenhuma tabela nova no NERP: o pedido do ERP é **lido na hora** (com cache curto), não copiado.

## 3. Requisitos

| ID | Requisito |
| --- | --- |
| RF-1 | **Pedidos em andamento.** O espelho lê do ERP os pedidos da filial do galpão que ainda não saíram, com: número, cliente, vendedor, situação, data de entrega prevista, itens com quantidade, peso bruto, separador e conferente (quando o ERP tiver), e carregamento/veículo/motorista (quando já montado). |
| RF-2 | **Etapa.** Cada pedido cai numa etapa pela situação do ERP: **Separação** (liberado, em separação), **Conferência / Expedição** (separado, montado, aguardando conferência ou carregamento), **Transporte** (faturado e no carregamento) e **Avaria** (pedido com ocorrência). A tabela de situações fica no mapeamento, não no código, porque cada ERP usa letras diferentes. |
| RF-3 | **Onde está a mercadoria.** Quando o ERP informa o endereço de destino da separação (vaga de expedição ou box), o pedido aparece nessa vaga. Quando não informa, aparece na área da etapa, como uma pilha por pedido (um pedido pode ocupar várias vagas, pelo peso ou volume). |
| RF-4 | **Vencimento e avaria.** Lotes vencidos ou a vencer, que o espelho já calcula, aparecem como indicador na área Vencidos. Avarias que o ERP registra (se houver tabela) aparecem na área Avarias. |
| RF-5 | **Só leitura e barato.** Leitura com janela por data (últimos 7 dias de pedidos não finalizados) e por filial, cache de 60 s por galpão e só quando alguém está na sala. Pedido do ERP nunca vira `Sale` no NERP nesta spec. |
| RF-6 | **Contrato.** O Galpão v1 ganha `orders[]` (versão compatível: campo novo e opcional), com o cartão do pedido. O cliente vai com o nome completo e o resto só para quem tem permissão do app de vendas no Órbita; os outros veem o primeiro nome e o número. |

## 4. Descoberta no banco (antes do código, só leitura)

A confirmar com o mapeamento no banco do Carvalho (`perfilar_coluna` e `amostrar_tabela`):

- `PCPEDC.POSICAO`: os valores e o que cada um significa ali (padrão do Winthor: L liberado, M montado, F faturado, B bloqueado, P pendente, C cancelado).
- `PCPEDC`: `NUMPED`, `CODCLI`, `CODUSUR`, `CODFILIAL`, `DATA`, `DTENTREGA`, `NUMCAR`, `TOTPESO`.
- `PCPEDI`: itens (`CODPROD`, `QT`).
- `PCCARREG`: carregamento, veículo e motorista.
- **SWMS:** tabelas de ordem de separação e conferência (quem separou, quem conferiu, endereço de destino). Esse é o ponto mais incerto: se não existirem no banco que lemos, RF-3 fica só com "pilha na área".

## 5. Segurança de dados

- Só leitura no Oracle, pela guarda de SQL que já existe. Sem `UPDATE`, sem procedure.
- No contrato vai só o necessário para o cartão. Telefone, documento e endereço do cliente não vão.
- O cliente com o nome completo vai só para quem tem permissão (RF-6).

## 6. Critérios de aceite

- [ ] **CA-1:** pedido liberado no Winthor aparece na área Separação do Station em até 1 min.
- [ ] **CA-2:** pedido montado sai da Separação e aparece em Conferência/Expedição.
- [ ] **CA-3:** pedido faturado no carregamento aparece no caminhão da doca, se o carregamento estiver na doca.
- [ ] **CA-4:** nenhum comando de escrita chega ao Oracle (a guarda de SQL recusa).
- [ ] **CA-5:** com o ERP fora do ar, o galpão continua com os pedidos da última leitura, marcados como desatualizados.

## 7. Fora desta spec

- Pontos por etapa feita no Winthor: só com o vínculo das pessoas do ERP (spec `wms-pessoas-vinculadas`).
- Copiar o pedido do ERP para `Sale`: seriam duas verdades.

## Changelog

- 2026-11-05: spec criada.
