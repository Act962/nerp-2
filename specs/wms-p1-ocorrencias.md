# WMS — P1: ocorrências de estoque (avaria, vencido, bloqueio, quarentena, devolução)

> Segunda entrega da auditoria do gêmeo digital (`docs/orbita-station-auditoria-digital-twin.md` no repo do Órbita, §10 P1).
> Objetivo: mercadoria com problema tem registro próprio, com origem, responsável, motivo, situação e custo. Ela sai do disponível sem mexer no saldo físico, e só sai do saldo com aprovação.
> Feature: `src/features/wms` + `src/app/router/wms`
> Criado em: 2026-11-04 · Status: ✅ implementado (dev), parte dos critérios sem teste
> Depende de: [`wms-galpao.md`](./wms-galpao.md), [`wms-p0-fidelidade.md`](./wms-p0-fidelidade.md)

---

## Situacao atual

- **"Avarias" e "Vencidos" são só lugares:** são áreas da planta, endereços comuns. Mover um lote para lá não registra motivo, responsável, data, aprovação nem custo.
- **O botão "Mover para Vencidos"** do painel do endereço só troca o lote de lugar.
- **Perda é um ajuste manual `PERDA`** no modal de estoque, sem ligação com o lote, o endereço ou a aprovação de ninguém.
- **`DEVOLUCAO` existe no `MovementType`,** mas nenhum código grava esse tipo. Não há fluxo de devolução.
- **Não existe estoque bloqueado:** o "disponível" é o próprio saldo. Produto avariado continua contando como vendável.
- **O histórico (`StockMovement`) não diz de onde para onde:** o endereço vai em texto nas observações, e o lote não é registrado.

Exemplo do que acontece hoje: o conferente acha 12 caixas amassadas de Brilhante Sachê no recebimento e as leva para "Avarias". Para o sistema, as 12 seguem disponíveis; ninguém sabe quem achou, por quê, nem quanto isso custa. Se forem jogadas fora, alguém lança um `PERDA` solto, sem ligação com nada.

## O que reaproveita

- **Lugar:** áreas "Avarias" e "Vencidos" da planta (`wms.setupFloorArea`), vagas `AVA-…` e de vencidos. A ocorrência registra o problema; a área continua sendo onde a mercadoria fica.
- **Lote no endereço:** `PlanogramItem` (quantidade, lote, validade). A ocorrência aponta para o lote.
- **Livro-razão:** `StockMovement` com `PERDA` (descarte aprovado) e `DEVOLUCAO` (devolução de cliente). Nenhum tipo novo de movimento.
- **Custo:** `Product.costPrice`, guardado na ocorrência no momento do registro (o custo do produto muda com o tempo).
- **Permissão:**
  - `estoque` para registrar;
  - permissão de ação nova `estoque-aprovar-perda` em `ACTION_PERMISSIONS` (`src/lib/permissions.ts`), no mesmo padrão de `estoque-entrada-processar` e `autorizar-cancelamento`.
- **Leitura pelo Órbita:** `wms.getWarehouse` e `wms.getWarehouseVersion`, que já existem.
- **Lote de loja (`ProductBatch`/`BatchStatus`):** é da loja, não do galpão. Não é reaproveitado nem alterado.

## Tabela nova: `StockOccurrence` (checklist do schema)

1. **Já existe algo parecido?** Procurei no schema: `ProductBatch` é validade de loja, `ReminderOccurrence` é agenda, `InventoryCount` é contagem. Nenhum guarda "problema com mercadoria".
2. **Por que não coluna?** A ocorrência tem ciclo de vida próprio (registrada → aguardando aprovação → descartada ou recuperada), quem decide e quando. Pode haver várias por lote e por produto, e ela é consultada sozinha (lista de ocorrências, total de perdas do mês). Uma coluna de situação no `PlanogramItem` perderia o histórico quando o lote é descartado ou movido.
3. **Organização:** `organizationId` obrigatório; toda consulta filtra por ele.
4. **Índices:** `(organizationId, status)`, `(organizationId, productId, status)` e `(floorPlanId, status)` para o galpão e o Órbita; `(organizationId, decidedAt)` para o total de perdas do mês.
5. **Quem apaga e quando:** ninguém. É registro de perda, com valor fiscal e de auditoria. Fica como histórico e só é cancelada (situação `CANCELADA`). Volume esperado: dezenas por dia numa distribuidora, perto de 10 mil linhas por ano por empresa. Some com a organização (`onDelete: Cascade`, como o resto).
6. **Não é temporária:** é o registro oficial da perda.

**Campos:**

| Campo | Tipo | Para quê |
| --- | --- | --- |
| `organizationId` | String | Empresa |
| `floorPlanId` | String? → `FloorPlan` (SetNull) | Galpão |
| `productId` | String → `Product` | Produto |
| `planogramItemId` | String? → `PlanogramItem` (SetNull) | Lote no endereço; fica nulo quando o lote é descartado |
| `address`, `lot`, `expiresAt` | String?, String?, DateTime? | Cópia do endereço, lote e validade no registro (o lote pode sumir) |
| `type` | enum `OccurrenceType { AVARIA, VENCIDO, BLOQUEIO, QUARENTENA, DEVOLUCAO }` | O que é |
| `origin` | enum `OccurrenceOrigin { RECEBIMENTO, ARMAZENAGEM, SEPARACAO, TRANSPORTE, CLIENTE, INVENTARIO }` | Onde foi achado |
| `quantity` | Decimal(14,3) | Quanto |
| `reason` | String | Motivo escrito por quem registrou (obrigatório) |
| `unitCost` | Decimal(10,2) | `costPrice` no momento do registro |
| `status` | enum `OccurrenceStatus { BLOQUEADA, AGUARDANDO_APROVACAO, DESCARTADA, RECUPERADA, CANCELADA }` | Situação |
| `reportedById`, `reportedAt` | String, DateTime | Quem registrou e quando |
| `decidedById`, `decidedAt`, `decisionNote` | String?, DateTime?, String? | Quem aprovou ou recuperou, quando e por quê |
| `saleId` | String? → `Sale` | Venda da devolução |
| `deliveryLoadId` | String? → `DeliveryLoad` | Carga, quando a avaria foi no transporte |

**Colunas novas em `StockMovement`** (só colunas): `fromAddress String?`, `toAddress String?`, `lot String?`, `occurrenceId String?` → `StockOccurrence` (SetNull). A ligação fica só no movimento: uma ocorrência tem vários movimentos (mudança de lugar no registro, `PERDA` no descarte, `DEVOLUCAO` na devolução). Endereçar, mover e as ocorrências passam a gravar endereço e lote nessas colunas, em vez de só no texto das observações. Os movimentos antigos ficam como estão.

## Regras

**Saldo físico × disponível**
- **Bloqueado** = soma das ocorrências `BLOQUEADA` e `AGUARDANDO_APROVACAO` do produto.
- **Disponível** = saldo − bloqueado. O saldo físico (`currentStock`) **não muda** enquanto a ocorrência está aberta: a mercadoria continua no galpão.
- **Neste P1, o disponível é informativo.** Aparece no WMS, no painel do produto e no Órbita, mas a venda ainda não é barrada por ele. Barrar a venda depende da reserva de estoque, que é P2 e mexe no fluxo de venda.

**Fluxo da ocorrência**
1. **Registrar** (permissão `estoque`): escolhe o lote no endereço, o tipo, a origem, a quantidade (até a do lote) e o motivo. A situação começa em `BLOQUEADA`. Pode mover o lote para a área "Avarias" ou "Vencidos" no mesmo passo, como o botão de hoje.
2. **Pedir descarte:** `BLOQUEADA` → `AGUARDANDO_APROVACAO`.
3. **Aprovar descarte** (permissão `estoque-aprovar-perda`):
   - `AGUARDANDO_APROVACAO` → `DESCARTADA`;
   - numa transação só de banco: grava `PERDA` com endereço, lote, `occurrenceId` e custo, baixa `currentStock` e reduz ou remove o lote do endereço.
4. **Recuperar** (mesma permissão de aprovar):
   - `BLOQUEADA` ou `AGUARDANDO_APROVACAO` → `RECUPERADA`;
   - volta ao disponível, sem movimento de saldo; pode mover o lote de volta para um endereço de armazenagem.
5. **Cancelar** (quem registrou ou quem aprova): ocorrência registrada por engano → `CANCELADA`.

**Quem aprova e para que serve a decisão**
- Quem registrou não aprova a própria perda, exceto dono ou administrador da empresa (`hasFullAccess`). Uma pessoa sozinha não some com mercadoria.
- Toda decisão grava quem decidiu, quando e o motivo (`decisionNote`, obrigatório no descarte).

**Casos de cada tipo**
- **Vencido:** "Mover para Vencidos" passa a criar a ocorrência `VENCIDO` (origem `ARMAZENAGEM`) junto com a mudança de lugar. Não há rotina automática (cron) varrendo validade: as cores de validade do galpão já mostram o que está vencendo, e a ocorrência nasce quando alguém age.
- **Devolução de cliente:**
  - registra a ocorrência `DEVOLUCAO` (origem `CLIENTE`, venda opcional);
  - grava `DEVOLUCAO` no livro-razão, porque a mercadoria **volta** ao saldo físico;
  - a mercadoria entra bloqueada e endereçada na área "Avarias";
  - inspecionada, é recuperada (volta a vender) ou descartada (aprovação).
- **Avaria no transporte:** a origem `TRANSPORTE` pode apontar a carga (`deliveryLoadId`).

**Concorrência e repetição**
- Mudança de situação só acontece se a situação ainda é a esperada (`updateMany` com o status atual), como o "Terminar carga". Dois cliques não descartam duas vezes.
- O descarte checa, dentro da transação, que o lote ainda tem a quantidade.

**Transação**
- Só escritas de banco dentro de `$transaction` (regra 18 do NERP).

## Telas (NERP)

- **Painel do endereço:**
  - botão "Registrar ocorrência" em cada lote;
  - lote com ocorrência aberta mostra o selo do tipo, a quantidade bloqueada, quem registrou e quando.
- **Página "Ocorrências" do galpão** (`/wms/[id]/ocorrencias`):
  - lista com filtro por situação e tipo;
  - ações: pedir descarte, aprovar, recuperar, cancelar;
  - no topo: bloqueado agora (unidades e custo) e perdas aprovadas no mês (custo).
- **Indicadores da tela do galpão:** "Bloqueado" e "Perdas no mês (R$)", ao lado dos que já existem.
- **Devolução:** botão "Registrar devolução" na página de ocorrências: produto, quantidade, venda (opcional), motivo, endereço na área de avarias.

## Órbita Station (spec nova 01xx no repo do Órbita, depois desta)

**`wms.getWarehouse` passa a mandar as ocorrências abertas do galpão:**
- tipo, origem, quantidade, endereço, lote;
- data de registro e primeiro nome de quem registrou;
- custo;
- situação.

**No 3D:**
- o lote com ocorrência aberta pisca na cor do tipo: avaria vermelho-escuro, vencido preto, bloqueio cinza, quarentena roxo, devolução azul;
- não muda a quantidade de caixas, porque o saldo físico não mudou.

**Na sala NERP:**
- filtros por tipo de ocorrência;
- o painel do endereço mostra a ocorrência;
- o indicador mostra o custo bloqueado.

**Só leitura:** registrar, aprovar e recuperar ficam no NERP. O painel tem "Abrir no NERP".

## Segurança de dados

- Tudo filtrado pela `organizationId` da sessão ou da chave S2S; produto, lote, carga e venda de outra empresa são recusados.
- **Aprovação separada de quem registrou** (ver Regras). A permissão nova começa desligada para todos, exceto dono e administrador.
- **Custo da mercadoria é dado sensível de negócio.** No NERP aparece para quem tem `estoque`. No Órbita, só para quem pode ver a estação e a sala; o custo vai somado por ocorrência, sem margem nem preço de venda.
- **O Órbita recebe** o primeiro nome de quem registrou, sem e-mail ou telefone.
- A chave do Órbita continua só lendo. Nenhuma rota de escrita de ocorrência é liberada para ela.

## Fora deste P1 (decidido)

- **Proteção contra reenvio de requisição na chave S2S** (estava no P1 da auditoria) vira spec própria de segurança. Motivos:
  - para lembrar quais requisições já chegaram, ela precisa de um armazenamento compartilhado entre as instâncias, tabela ou Redis, e não de memória do processo;
  - mexe nos dois sistemas;
  - o risco hoje é baixo: a chave do Órbita só lê o WMS.
- **Barrar venda pelo disponível:** fica para a reserva de estoque (P2).
- **Devolução ao fornecedor com nota:** fica para depois. Hoje vira descarte aprovado com o motivo escrito.
- **Lançamento financeiro da perda** (`PaymentEntry`): não entra. Perda não é conta a pagar nem a receber; o custo aparece nos indicadores e na lista. A contabilização da perda pede uma conversa com a aba Contábil.

## Critérios de aceite

- [x] **CA-1:** registrar avaria de 12 un. num lote de 120 → disponível cai 12, saldo físico igual, lote com selo "Avaria · 12".
- [ ] **CA-2:** (não testado: o usuário de teste é dono, que pode aprovar a própria; precisa de um usuário com `estoque` e `estoque-aprovar-perda` sem acesso total) quem registrou não consegue aprovar o próprio descarte (exceto dono ou administrador).
- [x] **CA-3:** aprovar descarte → `PERDA` de 12 com endereço, lote e ocorrência; saldo físico −12; lote com 108; custo nas perdas do mês.
- [x] **CA-4:** recuperar → disponível volta, nenhum movimento de saldo.
- [x] **CA-5:** dois cliques simultâneos em "Aprovar" → um descarte só.
- [x] **CA-6:** "Mover para Vencidos" cria a ocorrência `VENCIDO` além de mover.
- [x] **CA-7:** devolução de 3 un. → `DEVOLUCAO` +3 no saldo físico, 3 bloqueadas na área de avarias.
- [x] **CA-8:** endereçar e mover gravam `fromAddress`, `toAddress` e `lot` no histórico.
- [x] **CA-9:** (produto de outra empresa e ids desconhecidos recusados com 404; o banco de dev não tem lote nem ocorrência de outra empresa para testar esse caso) usuário de outra empresa não lê nem decide ocorrência passando o id.

## Pendencias

- [x] Revisão desta spec (aprovada em 2026-11-04).
- [x] Migration `20261104150000_wms_ocorrencias` aplicada no banco de dev.
- [ ] Testar CA-2 com um usuário sem acesso total.
- [x] Spec do Órbita: `specs/orbita-station/0136-orbita-station-ocorrencias-no-galpao.md`.

## Changelog

- 2026-11-04: spec criada a partir do P1 da auditoria do gêmeo digital.
- 2026-11-04: implementada. Mudança da spec: a ocorrência não guarda `stockMovementId`; o movimento guarda `occurrenceId`. Rotas em `src/app/router/wms/occurrences.ts`; mover lote extraído para `features/wms/server/move-planogram-item.ts`; tela em `/wms/[id]/ocorrencias`.
