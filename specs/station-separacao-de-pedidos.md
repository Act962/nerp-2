# STATION — separação de pedidos online na loja

> Do pagamento ao pedido pronto: fila para a equipe da loja, rota dentro da loja, falta e substituição, conferência, etiqueta de cuidado, acompanhamento e avaliação do cliente.
> Feature: `src/features/wms` + `src/features/storefront` + `src/features/store-map` + `src/app/router/wms` + `src/app/router/catalog`
> Criado em: 2026-11-22 · Atualizado em: 2026-11-22
> Status: 🚧 Etapa 1 codada em 2026-11-22, sem commit e sem teste em navegador. Etapas 2 e 3 aguardam ok da migration.
> Visão: [`station-visao.md`](./station-visao.md)

---

## 1. Problema

O pedido online chega e a loja separa no improviso.

- O cliente não sabe o que está acontecendo com o pedido.
- Produto faltando vira surpresa na entrega.
- Ninguém sabe quanto tempo a separação leva nem quem errou.

**Quem sente:** o cliente (a cada pedido), a equipe da loja (não sabe a ordem nem o caminho) e o gestor (não tem número nenhum).

## 2. Situação atual (conferida no código em 22/11/2026)

**O que existe:**
- **Tarefa de separação:** `WarehouseTask` do tipo `SEPARACAO`, já ligada à venda (`saleId`, `saleItemId`), com responsável (`assigneeId`), início e fim (`startedAt`, `completedAt`) e quantidade feita (`doneQuantity`).
- **Tarefa de conferência:** tipo `CONFERENCIA`, mesma tabela.
- **Permissão por pessoa nas tarefas:** `requireTaskPermission` em `src/app/router/wms/tasks.ts`.
- **Localização do produto:** `PlanogramItem` → `PlanogramFixture.mapObjectId` → `MapObject` (usado em `tradegram-public/locate-product.ts`).
- **Caminho desviando das gôndolas:** calculado numa grade dentro de `features/store-3d/engine/store-engine.ts`.
- **Página do pedido do cliente:** `/pedido/[saleId]` (`features/storefront/components/acompanhar-pedido.tsx`). Hoje conhece "recebido" e "pago".
- **Ocorrências:** `StockOccurrence` (avaria, vencido, bloqueio, quarentena, devolução), com origem `SEPARACAO`.
- **Etiquetas:** de endereço do WMS (`/wms/[id]/etiquetas`) e do pedido da cozinha (`features/pedidos/utils/kitchen-order-label.ts`).

**O que falta:**
- **O pedido online não vira tarefa sozinho.** `gerarSeparacao` (`features/wms/adapters/nativo/tarefas-comandos.ts`) só gera a partir de uma **carga** num **galpão**. Um pedido do catálogo, numa loja, não entra na fila.
- **Substituição de item:** não existe.
- **Avaliação do cliente:** não existe.
- **Produto gelado ou frágil:** o cadastro não tem esse dado.
- **Etapas para o cliente:** a página não mostra separação, conferência nem saída.

## 3. O que reaproveita e o que cria

| Necessidade | Solução | Cria tabela? |
| --- | --- | --- |
| Fila de separação | `WarehouseTask` na planta da loja (`FloorPlan` de `purpose: LOJA`), sem carga | Não |
| Falta de item | `doneQuantity` menor que `quantity` na tarefa | Não |
| Tempo de separação | `startedAt` e `completedAt` da tarefa | Não |
| Quem separou | `assigneeId` da tarefa | Não |
| Etapas do cliente | Calculadas das tarefas e da carga, sem status novo | Não |
| Substituição | Colunas novas em `SaleItem` (D-2) | Não, **colunas** |
| Avaliação | Colunas novas em `Sale` (D-3) | Não, **colunas** |
| Cuidado (gelado, frágil) | Coluna nova em `Category`, com exceção por `Product` (D-4) | Não, **colunas** |

**Nenhuma tabela nova.** As colunas pedem migration, que só roda com o seu ok.

## 4. Requisitos

### Etapa 1 — fila, falta, conferência e acompanhamento (plano Essencial)

- **RF-1. Pedido pago vira tarefas.** Ao confirmar o pagamento de um pedido do catálogo, o sistema cria uma tarefa de separação por item, na planta da loja que atende o pedido (D-1).
  - Repetir a confirmação não duplica tarefas.
  - Loja sem planta cadastrada: o pedido segue como hoje, sem fila (o Essencial exige a planta).
- **RF-2. Fila do separador.** A tela de tarefas do WMS, no celular, lista os pedidos a separar da loja, do mais antigo para o mais novo. O separador "pega" o pedido inteiro, não item por item.
- **RF-3. Separar.** Para cada item, o separador confirma a quantidade pega. Ler o código de barras confirma o produto certo.
- **RF-4. Falta.** Quantidade pega menor que a pedida exige motivo (sem estoque, avariado, vencido). O motivo fica na tarefa. **Ainda não abre ocorrência:** a ocorrência de hoje exige lote e endereço de galpão, e a tela dela é por galpão; numa loja ela ficaria gravada sem ninguém ver (ver seção 12).
- **RF-5. Conferência.** Pedido separado vira tarefa de conferência. **Quem separou não confere o próprio pedido.** O dono da empresa pode, com motivo registrado (mesma regra da contagem de estoque).
- **RF-6. Etapas para o cliente.** A página do pedido mostra: recebido → em separação → conferido → saiu para entrega (ou pronto para retirada) → entregue. Cada etapa com a hora.
- **RF-7. Falta avisada.** Item faltando aparece na página do pedido assim que é registrado, com o valor a devolver.
- **RF-8. Indicadores básicos.** Por loja e por período: pedidos separados, tempo médio do pagamento ao pronto, pedidos com falta. Lidos das tarefas, sem tabela.

### Etapa 2 — rota, substituição e avaliação (plano Experience)

- **RF-9. Rota dentro da loja.** A lista do pedido vem na melhor ordem de coleta, com o caminho desenhado no mapa da loja.
  - Sai da entrada e termina no ponto de conferência.
  - Itens gelados e congelados ficam por último.
  - Item sem lugar no planograma vai para o fim da lista, marcado "sem localização".
  - Loja sem planograma: a lista aparece sem rota.
- **RF-10. Rota para o cliente na loja.** O cliente monta a lista no catálogo e vê a mesma rota no mapa público da loja. Só leitura, sem login.
- **RF-11. Substituição.** Na falta, o separador pode propor outro produto.
  - O cliente aceita ou recusa na página do pedido.
  - Sem resposta em 10 minutos, o item fica como falta e a separação segue.
  - **A troca nunca custa mais ao cliente** sem ele aceitar o novo valor (D-5).
- **RF-12. Avaliação.** Depois da entrega, o cliente dá de 1 a 5 e um comentário opcional, uma vez por pedido.
- **RF-13. Quem preparou.** A página do pedido mostra o primeiro nome de quem separou.

### Etapa 3 — etiqueta de cuidado e entrega

- **RF-14. Cuidado do produto.** Cada categoria diz o cuidado: normal, gelado, congelado ou frágil. O produto pode ter exceção.
- **RF-15. Etiqueta de cuidado.** Uma por volume, com cor por tipo, primeiro nome do cliente em letra grande e código da compra. Sem telefone e sem endereço na etiqueta.
- **RF-16. Entrega.** Só o que já existe: retirada na loja e entrega da própria loja. Uber e iFood ficam para a spec de entrega integrada.

## 5. Decisões

Decididas por você em 22/11/2026:

- **A equipe da loja separa.** Sem coletadores de fora nesta spec.
- **Sem frete compartilhado e sem frota** nesta spec.

Aprovadas por você em 22/11/2026, conforme a recomendação de cada uma:

- **D-1. Qual loja atende o pedido.** O catálogo é da empresa, não de uma loja. **Recomendo:** a loja escolhida em `CatalogSettings.store3dStoreId` quando existir; se não, uma loja padrão de separação escolhida na configuração do catálogo (uma coluna). Várias lojas atendendo o mesmo catálogo ficam para o Enterprise.
- **D-2. Substituição em colunas de `SaleItem`.** Produto proposto, quantidade, preço, situação (proposta, aceita, recusada, expirada), quem propôs e quando foi decidido. **Recomendo coluna e não tabela:** é uma proposta por item. O custo: se o separador propuser uma segunda troca, a primeira é sobrescrita e só fica no log de atividade.
- **D-3. Avaliação em colunas de `Sale`.** Nota, comentário e data. Uma avaliação por pedido.
- **D-4. Cuidado em `Category`, com exceção em `Product`.** Evita cadastrar produto por produto.
- **D-5. Dinheiro na falta e na troca.** O pedido já está pago. **Recomendo para o piloto:**
  - falta: a loja devolve a diferença pelo meio que ela já usa, e a página mostra o valor a devolver;
  - troca: só por produto de preço igual ou menor;
  - devolução automática pelo Asaas fica para depois do piloto, com spec própria, porque mexe com dinheiro.
- **D-6. Qual é a "área de etiquetas personalizadas".** Achei três: etiquetas do WMS, etiqueta do pedido da cozinha e o editor de cupom (`features/receipt-designer`). **Ainda aberta:** a aprovação não disse em qual das três a etiqueta de cuidado nasce. Só trava a etapa 3.
- **D-7. Tela do separador.** **Recomendo** a tela de tarefas do WMS no celular, que já existe, e não uma tela nova. A Loja 3D da equipe mostra a mesma fila depois.

## 6. Segurança de dados

- **S-1. Tudo com empresa conferida.** Toda rota nova filtra pela empresa da sessão; id de outra empresa responde "não encontrado".
- **S-2. Permissão.** Separar e conferir usam a permissão de tarefas que já existe. Ver avaliação individual exige permissão de gestor.
- **S-3. O separador não vê** telefone, e-mail, endereço nem sobrenome do cliente. Vê o primeiro nome e o código da compra.
- **S-4. O endereço** só aparece para quem tem a entrega daquela carga.
- **S-5. O cliente vê** só o primeiro nome do funcionário. Nunca sobrenome, foto ou contato.
- **S-6. Página do pedido.** Aceitar troca e avaliar exigem a sessão do cliente dono do pedido (a sessão corrigida em 22/11). Pedido de convidado: só quem tem o link, e o link não pode ser adivinhado.
- **S-7. Rota pública (RF-10).** Só leitura, só produto visível no catálogo, sem estoque exato nem custo.
- **S-8. Etiqueta.** Sem telefone e sem endereço.
- **S-9. Avaliação.** Comentário é texto de cliente: mostrado como texto puro, com limite de tamanho. O funcionário não vê quem deu a nota baixa; o gestor vê.

## 7. Produção e volume

- **Volume:** um pedido de supermercado com 40 itens gera 40 tarefas. Com 100 pedidos por dia, são 4.000 linhas por dia por loja. A tabela já tem índice por empresa, planta e situação. **Retenção:** hoje não há; proponho decidir na spec de indicadores, antes de ter muitas lojas.
- **Repetição:** confirmação de pagamento chega duas vezes. RF-1 confere se as tarefas do pedido já existem, dentro da mesma transação.
- **Dois separadores no mesmo pedido:** "pegar" é uma atualização condicional (só pega se ninguém pegou).
- **Pedidos antigos:** pedido pago antes da implantação não ganha tarefa retroativa.
- **Transação:** só escrita de banco dentro; aviso ao cliente e ao Órbita depois do commit.
- **Sem cron novo.** O prazo de 10 minutos da troca é conferido quando alguém abre o pedido ou o separador avança, não por rotina de tempo.

## 8. Critérios de aceite

- **CA-1.** Pedido do catálogo pago cria uma tarefa de separação por item na planta da loja. Confirmar de novo não cria outra.
- **CA-2.** Pedido de loja sem planta não cria tarefa e não dá erro.
- **CA-3.** Dois separadores pegando o mesmo pedido: só um consegue.
- **CA-4.** Quantidade menor que a pedida sem motivo é recusada.
- **CA-5.** Quem separou não consegue conferir o próprio pedido; o dono consegue, com motivo.
- **CA-6.** A página do pedido mostra cada etapa com a hora certa.
- **CA-7.** Item em falta aparece na página do pedido com o valor a devolver.
- **CA-8.** A rota coloca gelados por último e itens sem localização no fim.
- **CA-9.** Loja sem planograma mostra a lista sem rota, sem erro.
- **CA-10.** Troca por produto mais caro é recusada pelo servidor.
- **CA-11.** Troca sem resposta em 10 minutos vira falta.
- **CA-12.** Aceitar troca ou avaliar pedido de outro cliente é recusado.
- **CA-13.** A resposta ao separador não traz telefone, e-mail, endereço nem sobrenome do cliente.
- **CA-14.** A página do pedido não traz sobrenome nem contato do funcionário.
- **CA-15.** Rota nova com id de outra empresa responde "não encontrado".
- **CA-16.** Avaliar duas vezes o mesmo pedido é recusado.
- **CA-17.** A etiqueta de cuidado sai com a cor do tipo e sem telefone nem endereço.

Cada CA vira ao menos um teste que cita o id no nome.

## 9. Riscos

- **Cadastro ruim derruba a rota.** Sem planograma atualizado, a rota manda para a gôndola errada. O diagnóstico da implantação precisa medir isso antes.
- **Tela a mais para a equipe.** Se separar pelo sistema for mais lento que no papel, a equipe abandona. O piloto mede o tempo antes e depois.
- **Devolução manual (D-5).** A loja pode esquecer de devolver. O gestor precisa de uma lista de "devoluções pendentes"; entra no RF-8.
- **Tempo de espera da troca.** Dez minutos é chute; o piloto ajusta.
- **Erro de separação é da loja,** não do STATION. Precisa estar no contrato de implantação.

## 10. Fora desta spec

- Coletadores parceiros, frete compartilhado, frota.
- Uber e iFood.
- Devolução automática de dinheiro.
- "Separador favorito".
- Trava de função por plano.
- Indicadores avançados e várias unidades.

## 11. Próximos passos

1. ~~Você responde D-1 a D-7~~ — aprovadas em 22/11. Faltam: a loja piloto e a área de etiquetas (D-6).
2. Ok para a migration das colunas (D-2, D-3, D-4 e, se for o caso, D-1).
3. Etapa 1, numa PR.
4. Piloto mede; etapas 2 e 3 em seguida.

## 12. Etapa 1 como foi feita (2026-11-22)

**Onde está:**
- Regras puras e testes: `features/wms/domain/pedido-da-loja.ts` (+ `.test.ts`).
- Fila, pegar, separar, conferir, entregar e indicadores: `features/wms/server/pedidos-da-loja.ts`.
- Rotas: `app/router/wms/store-orders.ts`.
- Tela da equipe: `features/wms/components/store-orders.tsx`, em "Minhas tarefas" (`/wms/tarefas`).
- Página do cliente: `checkout/order-tracking.ts` e `storefront/components/acompanhar-pedido.tsx`.
- Pontos que geram a fila: webhook do Asaas, webhook do Stripe e a confirmação vinda do Órbita.

**Diferenças em relação ao texto acima:**
- **Piloto por variável de ambiente.** A fila só nasce para as empresas listadas em `STATION_PICKING_ORG_IDS` (ids separados por vírgula, ou `all`). Sem ela, nada muda para ninguém. Motivo: sem isso, toda empresa com Loja 3D ligada passaria a receber tarefas sem ter pedido. **Sai quando** a configuração do catálogo ganhar a opção "separar pedidos nesta loja" (a coluna da D-1, que pede migration).
- **D-1 só pela Loja 3D.** A loja que atende é `CatalogSettings.store3dStoreId`. A "loja padrão de separação" fica para a migration.
- **RF-4 sem ocorrência.** Avariado e vencido ficam só como motivo na tarefa.
- **"Entregue".** Não existia nada que marcasse pedido do catálogo como entregue. Entrou o botão "Entregue ao cliente" para pedido conferido e sem carga (a venda vira concluída). Com carga, quem fecha é a carga.
- **"Saiu para entrega"** só aparece para pedido que está numa carga. Sem carga, a etapa é "Conferido e pronto".
- **Fila do galpão.** "Minhas tarefas" sem galpão não lista mais tarefa de planta de loja (elas têm a seção própria). E a separação da carga passa a contar o que a loja já separou do mesmo pedido, para não separar duas vezes.
- **Valores a devolver.** O gestor vê os 30 pedidos mais recentes com falta e o valor. Não há marcação de "já devolvi" (seria coluna).

**Critérios com teste:** CA-4, CA-5, CA-6, CA-7 e a regra do piloto (CA-2), nas regras puras.
**Rodados no banco de desenvolvimento (2026-11-23):** `apps/web/scripts/tmp/station-fluxo-teste.ts` cria dois pedidos de teste na empresa Armazém Carvalho da cópia de desenvolvimento, percorre o fluxo pelas funções reais e apaga tudo no fim. 31 de 31 conferências passaram, entre elas CA-1 (três confirmações juntas, uma tarefa por item), CA-3 (dois pegam juntos, um leva), CA-5 (dono com motivo gravado), CA-6, CA-7 (valor a devolver pela conferência) e CA-15 (outra empresa recebe "não encontrado"). Não é teste automático: roda à mão.
**Ainda sem execução:** CA-13 (o pedido de teste não tinha cliente), a permissão `estoque-entregar` nas rotas, os três pontos que geram a fila (webhooks e confirmação do Órbita) e as telas no navegador.

## Changelog

- **2026-11-22** — Criada, em revisão.
- **2026-11-22** — D-1 a D-7 aprovadas pelo Weydson, conforme as recomendações. D-6 segue aberta quanto a qual área de etiquetas usar.
- **2026-11-22** — Etapa 1 codada (RF-1 a RF-8). Registradas as diferenças na seção 12. Sem migration.
- **2026-11-23** — Fluxo da etapa 1 rodado no banco de desenvolvimento por script (31 conferências). Seção 12 atualizada com o que foi e o que não foi executado.
