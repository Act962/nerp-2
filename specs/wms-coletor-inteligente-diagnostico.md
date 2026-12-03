# NERP WMS + Coletor Inteligente — Diagnóstico (Fase 0)

> Resposta à `NERP_WMS_Especificacao_Claude_Code_v2.md` (§1–§20). **Somente diagnóstico**: nenhum código,
> migration ou banco foi alterado. Aguardando aprovação para iniciar.
>
> Data: 2026-12-02 · Base auditada: `feat/forca-vendas-mvp` (= `origin/main` `4f74577` − 1 PR de vitrine, sem
> impacto aqui) **+** worktree `~/nerp-2-wms` (`feature/W-nerp-wms-galpao-20261103`, **~175 arquivos não
> commitados**) **+** branches remotas não mescladas (`claude/nota-fiscal-analysis-28b079`,
> `feat/catalogo-gerador-oferta-astro`).
>
> Legenda de status: ✅ existente · 🟡 parcial · ❌ ausente · ❔ não verificável.
> Local: **[main]** mesclado · **[WT]** só no worktree WMS, sem commit · **[BR]** branch remota não mesclada.
> "Testado" = há teste no código; integração **não roda** neste time (sem Docker), então nenhum fluxo abaixo
> está validado ponta a ponta, salvo indicação.
> Caminhos relativos a `apps/web/`.

---

## 0. Resumo executivo

1. **O NERP já tem metade do caminho, espalhada.** Existe coletor de estoque (`/estoque/coletor`), leitor de
   código no celular (zxing), identificação de produto por foto (Gemini, no Shopper), OCR por visão (encartes),
   upload R2 seguro, Inngest com idempotência, cobrança de IA em ★, entrada de nota manual testada, tabelas de
   preço, inventário com contagem cega e — no worktree — um WMS inteiro (galpão endereçado, tarefas,
   separação, conferência, carga, entregas, ocorrências, reposição min/max, etiquetas Code128 de endereço).
2. **O que falta é a fundação de dados:** não há variação (cor), embalagem com fator, composição de caixa,
   aliases de código, LPN, saldo por endereço/lote/condição com reservado/bloqueado, reserva, nem ordem de
   separação versionada. Sem isso o exemplo obrigatório (10 CX sortidas → 8/6/4/6) é impossível.
3. **A fonte de verdade do saldo está fragmentada:** `Product.currentStock` + 3 saldos paralelos
   (`ProductBranchStock`, `StoreProduct`, `ProductBatch`) + um 4º no WT (`PlanogramItem.quantity`). Há
   *lost update* na venda e nos movimentos manuais, saldo negativo aceito, Winthor sobrescreve sem ledger,
   cancelamento não estorna e o marketplace não baixa estoque.
4. **Riscos de segurança na main, confirmados por leitura** (precisam vir antes de qualquer feature):
   - `router/sales/get.ts:62` — `findUnique({ id })` **sem `organizationId`** (IDOR entre tenants) e
     `throw new Error`. A correção só existe na branch fiscal não mesclada.
   - `router/members/update-permissions.ts` — **qualquer membro** concede qualquer permissão a qualquer
     membro, inclusive a si mesmo (não checa owner/admin).
   - `router/stock/*` e `router/inventory/*` — exigem só login, nenhuma permissão.
   - `router/inventory/count-item.ts:72` — contagem **cega** devolve `systemQuantity` ao cliente.
   - A correção de 3 desses itens já existe no WT (`requireMemberPermission`, `sanitizePermissions`,
     `estoque-*`), mas **não está commitada**.
5. **Trabalho em risco:** o WT está 19 commits atrás da main, com 10 arquivos em conflito
   (`schema.prisma`, `db.ts`, `permissions.ts`, `middleware.ts`, `router/index.ts`, sidebar…),
   `SCHEMA_VERSION` divergente (`v121` × `v112`) e 10 migrations **já aplicadas no Neon de dev**. Se o WT se
   perder, o banco de dev fica com tabelas órfãs. **Consolidar isso é a primeira etapa.**
6. **Recomendação de arquitetura de reconhecimento:** cascata determinística → código exato → OCR estruturado
   + busca trigram (extensões `pg_trgm`/`unaccent` **já instaladas**, quase não usadas) → similaridade visual
   com `pgvector` sobre **imagens aprovadas** → rerank pelo modelo de visão **restrito a IDs candidatos**
   (`z.enum(ids) | "NENHUM"`). A IA nunca cria nem confirma; o operador confirma, e a confirmação alimenta a
   galeria → job Inngest idempotente → índice. Reaproveita `identify-product-vision.ts`, AI SDK (Google/OpenAI),
   `ScanEvent`, Stars e Inngest — sem fornecedor novo.

---

## 1. Fonte de verdade do estoque — todos os pontos que alteram saldo (§1, §4)

| Origem | Onde | Problema |
|---|---|---|
| PDV web | `router/sales/create.ts:87` (lê fora da tx) → `:252` `applySaleStockOut` (`features/sales/server/stock-out.ts:34,46`) | grava **valor absoluto** de leitura antiga (lost update); baixa para **qualquer status** vindo do cliente, inclusive `DRAFT`/`PENDING_APPROVAL`; aceita negativo |
| PDV desktop/offline | `router/sales/create-from-device.ts:90,174,188` | idempotente por `clientOperationId` ✔, mas **lógica duplicada** da baixa |
| Catálogo / Órbita | `router/catalog-order/update-status.ts:79-191` | baixa em `PENDING_APPROVAL→CONFIRMED` com `updateMany` condicional ✔ |
| Catálogo marketplace (Stripe/Asaas) | `api/stripe/webhooks/route.ts`, `api/assas/webhooks/route.ts:107` | **nunca baixa** |
| Força de vendas | `features/forca-vendas/server/pedidos.ts:728,766-771` | baixa no faturamento, com corte por item |
| Entrada de nota | `router/purchase/process.ts:142,165` | `increment` atômico + CAS de status ✔ (melhor exemplo do repo) |
| Entrada/saída manual | `router/stock/register-entry.ts`, `register-output.ts` | **sem transação**, valor absoluto |
| Ajuste | `router/stock/register-adjustment.ts` | sem motivo obrigatório/aprovação; aceita negativo |
| Inventário | `router/inventory/apply.ts:59,75` | status conferido fora da tx → pode aplicar 2× (corrigido no WT) |
| Cadastro/importação planilha | `features/products/server/create-product.ts:146`, `import-runner.ts:136` | estoque inicial |
| Winthor | `features/erp-sync/server/sync-product-stock.ts:108-133` | **sobrescreve `currentStock` por SQL cru, sem movimento**; apaga/reinsere espelho |
| Importação MCP | `features/mapeamento-banco/adapters/prisma/destino-no-nerp.ts:262-295` | mesmo padrão do Winthor |
| [WT] Ocorrências | `features/wms/adapters/nativo/ocorrencias-comandos.ts:236,398` | leitura→gravação absoluta |
| [WT] Carga / endereçamento / mover lote | `wms/adapters/nativo/{cargas,enderecamento,mover-lote}.ts` | movimento de auditoria (saldo total neutro) ✔ |
| [WT] helper | `features/stock/server/register-movement.ts` | **lock otimista** — embrião do serviço único |
| Cancelamento/devolução de venda | — | **não existe na main**; `DEVOLUCAO` nunca usado. [BR] fiscal traz `features/sales/server/cancel-sale.ts` |

Saldos hoje: `Product.currentStock` (oficial, escalar por org) · `ProductBranchStock` (espelho Winthor por filial,
não recebe baixa) · `StoreProduct.currentStock` (loja de trade, ninguém grava) · `ProductBatch` (lote/validade
por loja de trade) · [WT] `PlanogramItem.quantity/lot/expiresAt` (saldo endereçado do galpão, desconectado do
oficial).

---

## 2. Matriz de cobertura por requisito

Colunas: **Status** · **Evidência** · **Problemas/lacunas** · **Alteração (reaproveitando)** · **Dep.** · **Prio.** · **Aceite**

### §3 Cadastro, variações, embalagens

| ID | Funcionalidade | Status | Evidência | Problemas/lacunas | Alteração | Dep. | Prio. | Aceite |
|---|---|---|---|---|---|---|---|---|
| R3.1 | Produto principal | 🟡 [main] | `model Product` `schema.prisma:888`; marca, categoria em árvore, `unit ProductUnit` (enum), `images String[]`, `thumbnail`, fiscal solto (`ncm`,`cest`,`cfop`,`cst*`) `:941` | sem referência industrial (`erpCode` é CODPROD Winthor); sem perfil fiscal reutilizável; unidade é enum fixo | `manufacturerRef` opcional; perfil fiscal só após avaliar `packages/fiscal` da [BR] | — | P0 | produto existente continua editável e vendável sem mudança de tela |
| R3.2 | Variação/SKU (cor textual) | ❌ | `sku`/`barcode` ficam no Product | produto = unidade vendável | `ProductVariant` (sku, `colorName` texto, size, pattern, `isDefault`); **backfill 1 variante padrão por produto** → produto sem variação não pede cor | — | P0 | todo produto tem 1 variante padrão; PDV/catálogo sem regressão |
| R3.3 | Embalagem com fator exato, versionada | 🟡 frágil | `packQty Int?`, `pack*Mm` `:933`; usado só p/ exibição (`storefront/lib/caixa.ts`, `forca-vendas/server/produtos.ts:45`); `specs/entrada-de-nota.md:81` decidiu "qtd na unidade do produto" | 1 caixa só, sem GTIN/preço/peso; **transações sem fator** | `ProductPackaging` (UN/PCT/FD/CX/PLT, `factor Decimal`, gtin, preço, dim., peso); `packagingId` + `factorSnapshot` + `baseQuantity` em `PurchaseItem`, `SaleItem`, `StockMovement`; migrar `packQty`→CX | R3.2 | P0 | mudar fator no cadastro não altera histórico |
| R3.4 | Composição homogênea / sortida conhecida / desconhecida | ❌ | — | — | `PackagingComposition(packagingId, variantId, qty)` + `assortment` HOMOGENEA/SORTIDA_CONHECIDA/SORTIDA_DESCONHECIDA; desconhecida sem linhas, **sem cor fictícia** | R3.3 | P0 | §15 caso 1 |
| R3.5 | GTIN × código interno × embalagem × LPN; GTIN compartilhado | ❌ | `barcode` com `@@unique([organizationId, barcode])` `:1004`; `products.findByCode` e `purchase.findProductsByCodes` devolvem 1 produto | unique é chave do `ON CONFLICT` da importação em massa (`:997-1003`); PDV, planograma e match EAN do catálogo dependem dele | `ProductCode(code, kind GTIN/INTERNAL/PACKAGING/SUPPLIER/ALIAS, productId, variantId?, packagingId?, supplierId?)` sem unique global; resolver devolve **lista** → ambíguo pede escolha; `Product.barcode` mantido como espelho até migrar consumidores | R3.2–3.3 | P0 | §15 "GTIN compartilhado não atribui cor" |
| R3.6 | Preço por unidade comercial/variação/tabela/cliente/filial | 🟡 [main] | `PriceList`+`ProductPrice` (faixas) `:1059/1088`, `Customer.priceListId`, `features/precos/server/resolve-price.ts:123` (testado em `discount-rules.test.ts`) | sem preço por embalagem/variação/filial | `packagingId?`, `variantId?`, `branchCode?` opcionais em `ProductPrice` estendendo o unique — **sem tabela nova** | R3.3 | P0 | preço CX ≠ 24× UN quando cadastrado; linhas antigas intactas |

### §4 Modelo de estoque e invariantes

| ID | Funcionalidade | Status | Evidência | Problemas/lacunas | Alteração | Dep. | Prio. | Aceite |
|---|---|---|---|---|---|---|---|---|
| R4.1 | Fonte de verdade única | 🟡 | ver §1 | 4–5 saldos; escritores divergentes | **serviço único de movimento** (evoluir `register-movement.ts` [WT]) por onde passam todos os escritores da tabela §1 | Etapa 0 | P0 | grep não encontra `currentStock:` gravado fora do serviço |
| R4.2 | Saldo por filial/depósito/endereço/variação/lote/condição; físico/reservado/disponível/bloqueado/trânsito | ❌/🟡 | só `currentStock`; [WT] bloqueado via `StockOccurrence`, "disponível é informativo" (`specs/wms-p1-ocorrencias.md:70`) | sem reserva, sem trânsito | `StockBalance(org, filial/galpão, locationId, variantId\|composição desconhecida, lot, condition, qtyOnHand, qtyReserved, qtyBlocked)`; `Product.currentStock` vira **agregado derivado** (mantido p/ compatibilidade) | R3.x, R5 | P0 | soma de `StockBalance` = `currentStock` em reconciliação |
| R4.3 | LPN / palete > caixa | ❌ | `specs/wms-p2b-carga.md:132` exclui palete | — | `HandlingUnit(code, parentId, packagingId, state FECHADA/ABERTA/MONTADA, lot, expiresAt, locationId)`; saldo conta **pai ou filhos**, nunca ambos | R3.3, R4.2 | P0 | §15 "caixa montada não aparece como lacrada" |
| R4.4 | Ledger imutável com custo | 🟡 | `StockMovement` `schema:1270` (8 tipos, previous/new, `unitCost` só em compra); [WT] `fromAddress/toAddress/lot/occurrenceId` | `onDelete: Cascade` de Product apaga histórico; faltam tipos ABERTURA, CLASSIFICACAO, RESERVA/LIBERACAO, BLOQUEIO, ESTORNO; custo não gravado em venda/ajuste; endereço é **string** | novos tipos; `Restrict` no FK; `unitCost` sempre; `locationId` FK; `correlationId`/`idempotencyKey` | R4.1 | P0 | abertura 8/6/4/6 conserva 240 UN e valor |
| R4.5 | Atomicidade, concorrência, idempotência, não-negativo, tenant, outbox | 🟡 | `purchase/process.ts` (increment+CAS) ✔; PDV offline idempotente ✔; [WT] lock otimista; `SyncOutbox` `schema:2155` só user/org | lost update na venda/manual; negativo aceito; apply 2× | `UPDATE … SET qty = qty - n WHERE qty >= n` (decrement condicional); `idempotencyKey @unique` por operação | — | P0 | §15 "dois pedidos concorrentes", "reprocessamento não duplica" |

### §5 Endereçamento e layout

| ID | Funcionalidade | Status | Evidência | Problemas/lacunas | Alteração | Dep. | Prio. | Aceite |
|---|---|---|---|---|---|---|---|---|
| R5.1 | Hierarquia e código estável | 🟡 [WT] | galpão=`FloorPlan(purpose WMS, addressMask)`, rua=`Planogram`, prédio=`PlanogramFixture PORTA_PALETE`, nível=`PlanogramShelf`, apto=`PlanogramItem`; máscara `RUA-PREDIO-NIVEL-APTO` (`features/wms/lib/address.ts`, testado) | sem "depósito"/"zona" explícitos; spec pede D01-R03-M05-N01-P02-C04 | manter a geometria no planograma (já reaproveita store-map — **não criar sistema paralelo**) e criar `Location` leve (FK para shelf/item, `code @unique por galpão`, tipo, status, capacidade) | merge WT | P0 | código impresso nunca muda após mover produto |
| R5.2 | Tipos (recebimento, picking caixa/fracionado, reserva, quarentena, expedição, trânsito, área de vendas) | 🟡 [WT] | áreas-padrão Recebimento/Separação/Expedição/Doca/Avarias/Vencidos (`domain/areas-padrao.ts`, testado) — são `MapObject`, não saldo | área não guarda saldo tipado | `Location.type` enum; áreas viram `Location` com saldo | R5.1 | P0 | mercadoria em quarentena não aparece como disponível |
| R5.3 | Picking fixo + min/max, múltiplos endereços, compartimento por cor | 🟡 [WT] | `PlanogramShelf.fixedProductId/pickingMinQty/pickingMaxQty` | fixo por produto, não por variante | `fixedVariantId` | R3.2 | P0 | — |
| R5.4 | Bloqueio, capacidade, compatibilidade | ❌ | — | — | `Location.status/capacity*`; serviço de movimento recusa destino bloqueado | R5.1 | P0 | mover para endereço bloqueado é recusado |
| R5.5 | Mapa, busca e ocupação | 🟡 [WT] | `ler-galpao.ts`, Station 3D, mapa 2D Konva | — | ocupação lendo `StockBalance` | R4.2 | P1 | — |

### §6 Compras e recebimento

| ID | Funcionalidade | Status | Evidência | Problemas/lacunas | Alteração | Dep. | Prio. | Aceite |
|---|---|---|---|---|---|---|---|---|
| R6.1 | Entrada de nota (manual) | ✅ [main] | `Purchase/PurchaseItem` `schema:1903/1950`; `router/purchase/*`; `/estoque/entradas`; `tests/integration/purchase-entry.test.ts` (tenant, custo, bonificação, reprocesso, parcelas) | — | base a estender | — | — | — |
| R6.2 | Importar XML NF-e | ❌ | nenhum parser (`nfeProc/infNFe` sem resultado); planejado em `entrada-de-nota.md:103` | — | `features/purchases/server/parse-nfe-xml.ts` (puro, testado) | — | P0 | XML real de homologação gera a entrada |
| R6.3 | Evitar NF duplicada | ❌ | `invoiceNumber` texto livre, sem unique | mesma NF lançável 2× | `Purchase.accessKey` + `@@unique([organizationId, accessKey])`; emitente → `Supplier` por CNPJ | R6.2 | P0 | 2º import da mesma chave é recusado |
| R6.4 | Código do fornecedor → produto/embalagem | ❌ | — | — | `ProductCode kind=SUPPLIER` (de-para aprendido na 1ª conferência) | R3.5 | P0 | 2ª nota do mesmo fornecedor casa sozinha |
| R6.5 | Conferência, lote/validade, divergência e bloqueio | 🟡 [WT] | `StockOccurrence` origem RECEBIMENTO; `wms.putAway` com lot/`expiresAt` | `PurchaseItem` sem lote/validade/qtd recebida; `process` processa tudo | status `CONFERINDO/DIVERGENTE`; `receivedQty`, `lot`, `expiresAt`, `divergence`; item divergente não entra no disponível | R4.2 | P0 | caixa sortida entra como 240 UN desconhecidas |
| R6.6 | Etiqueta logística + tarefa de armazenagem | 🟡 [WT] | `WarehouseTask ARMAZENAGEM` existe; `purchase/process.ts` só chama `avisarEtapaAoOrbita` | tarefa não nasce da compra | `process` cria tarefa com `purchaseItemId` + LPN | R4.3, R11 | P0 | ler origem e destino confirma armazenagem |

### §7 Fracionamento e classificação

| ID | Funcionalidade | Status | Evidência | Alteração | Dep. | Prio. | Aceite |
|---|---|---|---|---|---|---|---|
| R7.1 | Tarefa de abertura (reserva caixa origem, FEFO/FIFO, leitura endereço+LPN) | ❌ | — | `WarehouseTask type=ABERTURA` (reaproveita tarefas [WT]) | R4.3, R4.4 | P0 | §15 caso 2 |
| R7.2 | Contagem por cor, soma ≠ esperado → ocorrência/bloqueio | ❌ / 🟡 ocorrência [WT] | — | movimento ABERTURA (consome HU fechada) + CLASSIFICACAO (produz saldos por variante); divergência → `StockOccurrence` | R7.1 | P0 | §15 "contagem 23 em 24" |
| R7.3 | Variante nova só com autorização; desconhecidos em classificação pendente | ❌ | — | permissão `produto-cadastro-assistido`; condição `PENDENTE_CLASSIFICACAO` | R3.2 | P0 | — |
| R7.4 | Reposição min/max | 🟡 [WT] | `adapters/nativo/reposicao.ts`, `tarefas-comandos.ts:416-458` (evento ao concluir separação; CA-7/8 sem teste) | considerar reservas e tarefas abertas; limitar caixas abertas por SKU/lote | R4.2 | P1 | — |

### §8 Vendas, PDV, catálogo, pedidos

| ID | Funcionalidade | Status | Evidência | Alteração | Dep. | Prio. | Aceite |
|---|---|---|---|---|---|---|---|
| R8.1 | Venda por modalidade (caixa sortida/homogênea, cor específica, qualquer cor c/ consentimento) | ❌ | `SaleItem` `schema:1596` sem variante/modalidade/fator | `SaleItem.variantId`, `packagingId`, `conversionFactor`, `baseQuantity`, `modality`, `substitutionConsent` | R3.x | P0 | saldo por modalidade não soma disponibilidades exclusivas |
| R8.2 | Reserva atômica com expiração | ❌ | disponibilidade = `currentStock >= 1` (`checkout/purchase.ts:55`, `pedidos-checkout.ts:74`, `storefront/server/create-pending-sale.ts:135`) | `StockReservation` + `qtyReserved` em `StockBalance`; job Inngest de expiração | R4.2 | P0 | pedido de 10 azuis com 6 conhecidas reserva 6 e abre tarefa |
| R8.3 | Backorder / parcial | 🟡 | só "corte" no faturamento da força de vendas (`requestedQuantity`) | política explícita por canal | R8.2 | P1 | — |
| R8.4 | Todos os canais | 🟡 | PDV, desktop, catálogo (3 modos), força de vendas, pedidos — baixa em eventos diferentes (§1) | **evento único de baixa** (ver decisão D3) | R8.2 | P0 | nenhum canal baixa 2× nem 0× |
| R8.5 | Preço/conversão contratados na linha | 🟡 | `SaleItem.unitPrice/tableUnitPrice`, `Sale.priceListId`, preço recalculado no servidor (`sales/create.ts:48`) | + `factorSnapshot` | R3.3 | P0 | — |

### §9 Separação, conferência, expedição

| ID | Funcionalidade | Status | Evidência | Alteração | Dep. | Prio. | Aceite |
|---|---|---|---|---|---|---|---|
| R9.1 | Pedido × ordem de separação × documento fiscal | 🟡 | `FiscalDocument.saleId @unique` (1:1); [WT] `WarehouseTask` aponta direto a `saleId/saleItemId` | `PickingOrder(version, printedAt, status)` agrupando tarefas; nota 1:N (já previsto na [BR]) | merge WT | P0 | — |
| R9.2 | Estados aprovado→reservado→…→saída | 🟡 | `SaleStatus` (6 valores) `:1483`; [WT] `DeliveryLoad` AT_DOCK→…→DELIVERED | estados na `PickingOrder`, não na venda (fiscal/financeiro independentes) | R9.1 | P0 | — |
| R9.3 | Ordem impressa e digital versionada | ❌ | — | template de impressão + `version`; reimpressão sinalizada | R11 | P0 | impressa e digital mostram a mesma versão |
| R9.4 | Coletor de picking (endereço, produto/LPN, qtd, falta, avaria) | 🟡 [WT] | `router/wms/{tasks,picking}.ts`, `scannedAddress`, `doneQuantity`; leitura do endereço não obrigatória na reposição (F-7) | exigir leitura; código compartilhado pede cor | R10 coletor | P0 | leitura errada bloqueia |
| R9.5 | Conferência independente | 🟡 [WT] | pedido da loja: "outra pessoa confere" (`domain/pedido-da-loja.test.ts:88`); galpão/carga ❔ | estender regra a todo fluxo | — | P0 | conferência impede expedição divergente |
| R9.6 | Baixa única; cancelamento antes/depois da saída | ❌ | baixa hoje **antes** da separação; sem cancelamento de venda concluída na main | trazer `cancel-sale.ts` da [BR]; decisão D3 | R8.2 | P0 | cancelamento devolve ao endereço correto |
| R9.7 | Carga, volumes, entregas | 🟡 [WT] | `DeliveryLoad`, `Vehicle`, `Sale.deliveryLoadId`, `wms-entregas.md` implementado (dev); P2b em revisão | etiqueta de volume X/Y | R11 | P1 | — |

### §10 Fiscal

| ID | Funcionalidade | Status | Evidência | Alteração | Dep. | Prio. | Aceite |
|---|---|---|---|---|---|---|---|
| R10.1 | Configuração fiscal | ✅ [main] | `FiscalConfig` `:5291` (homolog./produção, A1 cifrado em R2, Focus, CSC, contingência) | — | — | — | — |
| R10.2 | Emissão NFC-e, cancelamento, inutilização, DANFE | 🟡 [BR] | `claude/nota-fiscal-analysis-28b079` (138 arquivos, testes de integração `fiscal-*`, `sales-cancel`); main **nunca escreve** `FiscalDocument` | **mesclar a branch** (decisão do dev) antes de mexer em unidade/variação | — | P0 | XML de homologação aceito |
| R10.3 | uCom/qCom × uTrib/qTrib | ❌ | `[BR] features/fiscal/server/infra/focus/mapeador.ts` faz `unidade_tributavel = unidade_comercial` | 1 CX vendida com tributação em UN sai errada | `uTrib` + fator tributável no produto/embalagem; mapeador usa `baseQuantity` | R3.3, R10.2 | P0 | XML CX/UN com conversão correta |
| R10.4 | cEAN/cEANTrib válido, sem fabricar GTIN | 🟡 | `gtin ?? "SEM GTIN"` | validar dígito (padrão `weighed-barcode.ts`); GTIN da embalagem p/ cEAN e da unidade p/ cEANTrib | R3.5 | P0 | — |
| R10.5 | NF-e 55, contingência | ❌ / plano | `specs/fiscal-nfce.md` (Fase 5/6) | fora do piloto | — | P1 | — |
| R10.6 | Emissão não baixa estoque | ✅ [BR] | `emissao.ts` não toca saldo | manter | — | — | sem dupla baixa |

### §11 Etiquetas e impressão

| ID | Funcionalidade | Status | Evidência | Alteração | Dep. | Prio. | Aceite |
|---|---|---|---|---|---|---|---|
| R11.1 | Templates versionados, fila, status, reimpressão auditada | 🟡 | `ReceiptTemplate` `:5243` (cupom, blocos JSON, **sem versão**), `features/receipt-designer`, impressão pelo navegador | `LabelTemplate` versionado + `PrintJob(tipo, templateVersion, payload, status ENVIADO≠IMPRESSO, reprintOf, printedById)` | — | P0 | reimpressão registra quem e por quê; não cria estoque |
| R11.2 | Código de barras real (Code128/QR/EAN) | 🟡 | `qrcode.react` [main]; Code128 caseiro só [WT] `features/wms/lib/code128.ts` | promover p/ `src/utils/barcode/` (ou `bwip-js`) — um gerador só | — | P0 | escaneável em impressora real |
| R11.3 | Etiqueta de endereço | ✅ [WT] | `address-label.tsx`, `address-labels-print.tsx` (`/wms/[id]/etiquetas`), Code128 + QR | ajustar 100×50 | merge WT | P0 | — |
| R11.4 | Picking, LPN, fracionado, volume | ❌ | — | templates sobre o gerador único | R4.3 | P0 | — |
| R11.5 | Gôndola com preço vigente do PDV | 🟡 | catálogo promocional (`etiqueta-padrao.ts`, `card-template.ts`), `qr-preco`; gerador de oferta só em [BR] | ler `resolveManyPrices`; fila de reimpressão após mudança de preço | R3.6 | P1 | preço gôndola = PDV |
| R11.6 | ZPL/TSPL / impressão local | ❌ | desktop Tauri não imprime | agente local no `apps/desktop` (só após medir hardware) | D7 | P1 | — |

### §12 Inventário, devoluções, auditoria

| ID | Funcionalidade | Status | Evidência | Alteração | Dep. | Prio. | Aceite |
|---|---|---|---|---|---|---|---|
| R12.1 | Contagem cega | 🟡 [main] | `InventoryCount.blind` `:1167` | **vaza `systemQuantity`** (`count-item.ts:72`) | Etapa 0 | P0 | cliente nunca recebe saldo esperado em contagem cega |
| R12.2 | Recontagem, aprovação com motivo | 🟡 [WT] | [WT]: quem contou não aplica; `estoque-ajustar` | recontagem independente (hoje sobrescreve linha); motivo obrigatório | — | P0 | 2 pessoas não duplicam saldo |
| R12.3 | Por endereço/condição, caixas desconhecidas como caixas | ❌ | `InventoryCount` sem galpão/rua/endereço | `scope(floorPlanId, rua/zona)` + itens por `locationId`/HU | R4.2–4.3 | P0 | — |
| R12.4 | Bloqueio de movimento durante contagem; rotativo | ❌ | — | flag no `Location`; rotativo por giro | R5.4 | P1 | — |
| R12.5 | Devolução em quarentena | 🟡 [WT] | `OccurrenceType` DEVOLUCAO/QUARENTENA | ligar ao cancelamento | R9.6 | P0 | — |
| R12.6 | Trilha de auditoria | 🟡 | `StockMovement`, `createdById` | `correlationId`, antes/depois, motivo | R4.4 | P0 | — |

### §13 Interfaces, permissões, indicadores

| ID | Funcionalidade | Status | Evidência | Alteração | Dep. | Prio. | Aceite |
|---|---|---|---|---|---|---|---|
| R13.1 | Permissões por função | 🟡 | `src/lib/permissions.ts` (`PAGE_PERMISSIONS`, `ACTION_PERMISSIONS`, `memberCan`); [WT] `estoque-movimentar/-contar/-ajustar/-repor/-entregar/-aprovar-perda`, `useCan` | **auto-concessão aberta** e estoque sem permissão na main | modelar função como **chaves de ação** (padrão existente, sem enum de papel): `coletor-identificar`, `produto-foto-enviar`, `produto-foto-aprovar`, `produto-cadastro-assistido`, `conferir`, `etiqueta-reimprimir`, `fiscal`, `expedicao`; presets por função no convite | P0 (críticos) | estoquista não aprova o próprio ajuste |
| R13.2 | Indicadores | 🟡 | `SalesFactDaily`, `router/dashboard`, `dashboard-widgets`, [WT] `store-order-indicators.tsx` | acuracidade, pendências de classificação, caixas abertas fora do picking, fila de impressão, taxa top-1/top-K | R18 | P1 | sem métrica fictícia |

### §18 Identificação multimodal e inventário inteligente

| ID | Funcionalidade | Status | Evidência | Problemas/lacunas | Alteração | Dep. | Prio. | Aceite |
|---|---|---|---|---|---|---|---|---|
| R18.2a | Coletor único (lar) | 🟡 [main] | `features/stock/components/coletor.tsx`, rota `/estoque/coletor` (ENTRADA/SAIDA/INVENTARIO, câmera, histórico) | só entrada/saída/inventário | **promover este coletor** a ponto de entrada único (recebimento, inventário, classificação, picking, conferência, devolução, etiquetagem), layout mobile, compartilhado com `/wms` [WT]. Não usar desktop (sem câmera) nem apps de campo comercial | merge WT | P0 | um único fluxo de identificação em todos os modos |
| R18.2b | Leitura de código | 🟡 [main] | `features/shopper/components/barcode-scanner.tsx` (`BarcodeDetector` + ponyfill zxing wasm); formatos EAN-13/8, UPC-A/E, Code128 | **sem QR, DataMatrix, GS1-128 (AIs 01/10/17)** | adicionar formatos; `parseScannedCode()` puro e testado → PRODUTO / EMBALAGEM / LPN / ENDERECO / GS1{gtin,lote,validade}; ambíguo pede escolha | R3.5 | P0 | etiqueta de endereço [WT] e LPN reconhecidas pelo tipo |
| R18.2c | Busca textual/natural | 🟡 | `pg_trgm` + GIN em `products.name` (migr. `20260720222713`), `unaccent` (`20260804160000`); código usa `contains`/`ILIKE` (`products/search-pdv.ts:145`) — **nenhum `similarity()`** | extensões instaladas e ociosas | busca `similarity(unaccent(lower(name)))` + filtros marca/categoria | — | P0 | "tinta 18l branca" acha o produto com typo |
| R18.2d | Captura guiada, recorte, multi-objeto, sem saldo em contagem cega | ❌ | `lib/compress-image.ts` (canvas) | — | UI de captura com recorte; nunca mostra saldo no modo cego | — | P0 | §19 "foto de vários produtos" |
| R18.3a | Visão já existente | 🟡 [main] | `features/shopper/server/identify-product-vision.ts` (Gemini Flash REST → `{brand,name,searchTerms,confident}`), consumido por `router/tradegram-public/identify-product.ts` com casamento `name contains term` (~57-76) e log em `ScanEvent`; `promotional-catalog/server/extract-offers-vision.ts` (OCR por visão) | casamento frágil, sem ranking; sem schema Zod/AI SDK; rate-limit em memória (TODO); **sem cobrança** | generalizar para `features/recognition/server/` com AI SDK `generateObject` + Zod `{gtin?, marca, nome, volume, lote?, validade?, textos[]}` | — | P0 | IA indisponível → fluxo manual segue |
| R18.3b | Embeddings / índice vetorial | ❌ | nenhum `vector`/`embedding` no schema/migrations | — | `CREATE EXTENSION vector` em migration manual (como trgm/unaccent); `embedding vector(n)` **só em imagens aprovadas**, kNN filtrado por `organizationId` | D1, D2 | P0 piloto | foto rejeitada não entra no índice |
| R18.3c | Rerank restrito a IDs reais | ❌ | — | — | modelo de visão recebe foto + top-K candidatos; saída `z.enum(candidateIds) \| "NENHUM"`; IDs revalidados (ativos, do tenant); texto da foto é dado, nunca instrução | R18.3a | P0 | IA não consegue devolver ID inexistente |
| R18.3d | Estados conclusivo/ambíguo/sem candidato, top-K, evidências; confirmação humana | ❌ | `ScanEvent` já registra tentativas | — | `IdentificationAttempt` = evoluir `ScanEvent` (não criar tabela paralela) + candidatos e feedback | — | P0 | §19 "5 L × 10 L, cores próximas: não confirma sozinho" |
| R18.4a | Galeria por produto/variante com status, hash, origem | 🟡 | `Product.images String[]` + `thumbnail` `:914-918`; `set-images`, `set-thumbnail*`, `remove-background`, `search-images` (Cosmos/Google CSE); sha256 só em `books/server/crop-photo.ts` | sem status/hash/autor/ângulo | `ProductImage(productId, variantId?, key, sha256, pHash, source CAPTURA/WEB/COSMOS/IA, status PENDENTE/APROVADA/REJEITADA, angle, capturedById, modelVersion)`; `@@unique([organizationId, sha256])`; `thumbnail` = capa aprovada; `images[]` espelhado até deprecar | — | P0 | foto duplicada não é gravada 2× |
| R18.4b | Cadastro assistido / provisório | 🟡 mínimo | duplicidade só por SKU (`create-product.ts:93`) e barcode | sem status de cadastro, sem merge | `Product.status DRAFT/PENDING/ACTIVE` (default ACTIVE); provisório **não vendável**; duplicidade por GTIN/ref/atributos/imagem; merge auditado com `ProductMergeLog` | R3.x | P0 | §19 "produto inexistente" |
| R18.4c | Indexação assíncrona | 🟡 infra | Inngest: `idempotency: "event.data.payload.id"` (`lib/inngest/functions.ts:74`), `concurrency` por org (`:434`) | — | função `product-image-index` (idempotente por `imageId`), status de indexação na UI | R18.3b | P0 | reindexar 2× não duplica |
| R18.5 | Saneamento por sessão rua/zona, triagem, classificação | ❌ / 🟡 [WT] | `InventoryCount` sem escopo; classificação parcial via `OccurrenceType` [WT] | sem área de triagem com saldo, sem "íntegro" | sessão = `InventoryCount` com escopo + `InventoryObservation` (observação ≠ ajuste); `Location type=TRIAGEM`; classificação íntegro/avariado/vencido/validade desconhecida/sem identificação/divergente → ocorrência [WT]; "sem giro" por histórico de movimentos (janela configurável) | R4.2, R5 | P0 | §19 "mercadoria no chão já no ERP: sem nova entrada" |
| R18.6 | Conferência assistida (foto aprovada na ordem) | ❌ | — | — | mostrar capa aprovada da variante na tarefa | R18.4a, R9 | P1 | — |
| R18.7a | Upload seguro | ✅/🟡 [main] | `app/api/s3/upload/route.ts` (MIME fechado sem SVG, 15 MB, chave com prefixo da org, cota diária testada, URL 6 min), `lib/s3-object-guard.ts` | **bucket público** (`/api/s3/image` sem sessão); EXIF/GPS não removido no servidor | prefixo `coletor/` servido por rota autenticada; `sharp().rotate()` no job remove EXIF | D4 | P0 | foto de estoque não baixa sem sessão |
| R18.7b | Offline / rede instável | ❌ web / ✅ desktop | web sem IndexedDB/SW; desktop com SQLite+outbox+uuid v7 (`specs/desktop-offline.md` §3.4) | — | fila IndexedDB de rascunhos/fotos com `clientOpId` (mesma filosofia do desktop); nada confirmado antes do servidor | D6 | P1 | desconectar/retomar não duplica |
| R18.7c | Custo e métricas de IA | 🟡 | Stars: `StarTransaction`, `StarRule`, `MemberStarBudget`, `features/stars/server/debitar.ts`, `astro/server/cobranca.ts`, `teto-diario.ts` | visão do Shopper/encarte não cobra nem loga | `actionKey "coletor_visao"`; log de tokens/latência/top-1/top-K | D5 | P1 | custo por identificação visível |

---

## 3. Impacto nos módulos existentes

| Módulo | Impacto | Cuidado |
|---|---|---|
| **Compras** | ganha XML, chave única, de-para fornecedor, conferência, lote, LPN, tarefa de armazenagem | `purchase-entry.test.ts` é o contrato; estender, não reescrever |
| **Estoque** | serviço único de movimento; `StockBalance`; `currentStock` vira derivado | Winthor e MCP precisam gerar movimento (ou ficar marcados como "espelho" sem ledger) — decisão D8 |
| **Vendas/PDV** | `SaleItem` com variante/embalagem/fator; reserva; baixa no evento único | `applySaleStockOut` e `create-from-device` convergem para o serviço; regressão do PDV offline |
| **Catálogo/storefront** | disponibilidade por modalidade; marketplace passa a reservar/baixar | match de EAN do catálogo promocional depende do unique de `barcode` |
| **Força de vendas** | corte vira reserva parcial/backorder | baixa hoje no faturamento |
| **Fiscal** | uTrib/qTrib, cEAN/cEANTrib por embalagem; nota 1:N | só depois do merge da [BR] |
| **Pedidos de separação** | `PickingOrder` versionada sobre `WarehouseTask` [WT] | não criar tarefa paralela |
| **Etiquetas** | gerador único de código, `LabelTemplate`, `PrintJob` | cupom (`ReceiptTemplate`) permanece separado |
| **Conferência / expedição** | regra "outra pessoa confere" estendida; volume X/Y | P2b ainda em revisão |
| **Trade marketing (planograma/store-map)** | WMS já reusa a geometria; saldo sai do `PlanogramItem` para `StockBalance` | `PlanogramItem` hoje tem duas semânticas por `purpose` |
| **Astro** | tool somente-leitura `identificarProduto`; nunca ajusta | ações seguem o registro com aprovação |

---

## 4. Arquitetura proposta (sem sistema paralelo)

```
Celular (/estoque/coletor, layout mobile, mesmo app web)
   │ BarcodeScanner (+QR/DataMatrix/GS1) ── parseScannedCode() ── tipo do código
   │ câmera → compressão/recorte → upload presigned (prefixo org/coletor/)
   ▼
oRPC  router/collector/*  (auth + org + chaves de ação; idempotencyKey)
   ├─ identify ─► features/recognition/server
   │               1. código exato (ProductCode)            ─┐
   │               2. OCR estruturado (AI SDK + Zod)          │ fusão RRF
   │                  + similarity(unaccent(name)) trigram    │ top-K do tenant
   │               3. kNN pgvector em ProductImage APROVADA  ─┘
   │               4. rerank visão: z.enum(ids) | "NENHUM"
   │               → IdentificationAttempt (= ScanEvent evoluído)
   ├─ confirm   ─► operador confirma → ProductImage PENDENTE (ou APROVADA, por permissão)
   ├─ observe   ─► InventoryObservation (não mexe em saldo)
   ├─ move/adjust ► features/stock/server/movement.ts  ← ÚNICO escritor de saldo
   └─ print     ─► PrintJob → LabelTemplate (Code128/QR/EAN)
Inngest: product-image-index (idempotente por imageId; sharp rotate/strip EXIF; embedding)
         reservation-expire
Stars: actionKey coletor_visao
```

Princípios: a IA só **sugere entre IDs reais**; toda mutação passa pelo serviço único de movimento; nenhuma foto de
ocorrência vira referência sem aprovação; IA fora do ar → código/texto/manual continuam.

---

## 5. Plano de implementação por etapas

Convenção do repo: **1 spec = 1 branch = 1 PR**, a partir de `origin/main` atualizado. Cada etapa só começa com
aprovação. Feature flag por organização (padrão de módulo/plano existente) para tudo que muda comportamento.

| Etapa | Entrega | Base/reuso | Saída verificável |
|---|---|---|---|
| **0a — Consolidar o WMS** | commitar o WT, rebasear em `origin/main`, resolver 10 conflitos, novo `SCHEMA_VERSION`, revisar ordem das migrations | WT inteiro | `/wms` funcionando sobre a main; specs P0/P1/P2a/P2c revalidadas |
| **0b — Segurança (urgente)** | IDOR `sales.get`; auto-concessão de permissão; permissões em `stock/*` e `inventory/*`; contagem cega sem `systemQuantity`; apply idempotente | `specs/estoque-seguranca-repositor.md` etapa 0 (já codada no WT) | testes de tenant/permissão por procedure (padrão `supplier-list.test.ts`) |
| **0c — Decisão fiscal** | mesclar ou não `claude/nota-fiscal-analysis-28b079` (traz `cancel-sale.ts` e a correção do IDOR) | [BR] | decisão do dev |
| **1 — Núcleo de saldo** | serviço único de movimento (decrement condicional, não-negativo, idempotência, custo); estorno de venda; PDV web/desktop/catálogo/força de vendas/marketplace passando por ele; Winthor com política D8; `Location` + `StockBalance` (físico/reservado/bloqueado) com `currentStock` derivado e relatório de reconciliação | `register-movement.ts` [WT], `purchase/process.ts` | §15 "reprocessamento não duplica", "concorrência"; reconciliação 100% por produto |
| **2 — Cadastro** | `ProductVariant` (backfill padrão), `ProductPackaging` + composição, `ProductCode` (aliases, GTIN compartilhado), `Product.status` DRAFT/ACTIVE, `manufacturerRef`, preço por embalagem/variante | `ProductPrice`, `resolve-price.ts` | nenhum consumidor de `barcode` quebra (importação, PDV, planograma, catálogo) |
| **3 — Coletor v1 (sem IA)** | coletor único; QR/DataMatrix/GS1 + `parseScannedCode`; busca trigram; sessão de inventário por rua/zona; triagem; observação ≠ ajuste; recontagem e aprovação; captura de foto → `ProductImage` PENDENTE; etiqueta provisória; aprovação de galeria | `coletor.tsx`, `BarcodeScanner`, `InventoryCount`, ocorrências [WT], upload R2 | §19 "mercadoria no chão", "duas pessoas não duplicam"; **saneamento do depósito já pode começar aqui** |
| **4 — Reconhecimento visual + cadastro assistido** | `features/recognition`; OCR estruturado; pgvector; job de indexação; rerank por IDs; estados conclusivo/ambíguo; cadastro provisório e merge; Stars; métricas; **piloto com amostra rotulada** (avaliação separada das referências) | `identify-product-vision.ts`, AI SDK, `ScanEvent`, Inngest, Stars | metas de top-1/top-K, tempo e custo aprovadas antes de expandir |
| **5 — Recebimento e fracionamento** | XML NF-e, chave única, de-para fornecedor, conferência com lote/validade, LPN/HandlingUnit, armazenagem, abertura e classificação por cor, etiquetas LPN/picking | `Purchase`, `WarehouseTask` [WT] | §15 casos 1, 2 e "23 em 24" |
| **6 — Vendas e separação** | modalidade na venda, reserva com expiração, backorder, `PickingOrder` versionada, conferência independente, evento único de baixa, cancelamento antes/depois da saída | `WarehouseTask`, `DeliveryLoad` [WT], `cancel-sale.ts` [BR] | §15 "pedido de 10 azuis", "dois pedidos pela mesma caixa" |
| **7 — Fiscal e impressão** | uTrib/qTrib e cEAN por embalagem; `LabelTemplate`/`PrintJob`; gerador único de código; gôndola com preço vigente; volume de expedição; ZPL via desktop se o hardware pedir | [BR] fiscal, `code128.ts` [WT] | XML homologação CX/UN; etiquetas lidas em impressora real |
| **8 — Expansão** | inventário rotativo, indicadores, offline web (IndexedDB), conferência assistida por foto | dashboards existentes | — |

Etapas 0a/0b/0c são pré-requisito de todas. Depois: 1 → 2 → 3 (saneamento começa sem IA, como pede §20) → 4 e 5
podem correr em paralelo → 6 → 7. A auditoria fiscal (0c) acontece já na Fase 0, como pede a spec.

---

## 6. Decisões pendentes (do dev / distribuidora)

| # | Decisão | Recomendação |
|---|---|---|
| D1 | Modelo de embedding (multimodal Google × legenda+texto) e dimensão | começar com o provedor Google já integrado; comparar com conjunto rotulado no piloto |
| D2 | `pgvector` no Postgres de **produção** (Coolify 187.77.241.166) | confirmar antes da Etapa 4; Neon (dev) suporta |
| D3 | Evento único de baixa | reserva na confirmação; baixa física na saída (DISPATCHED/faturamento), um só para todos os canais |
| D4 | Fotos de estoque no bucket público | rota autenticada/prefixo privado |
| D5 | Cobrança em ★ do coletor | nascer ligada com custo 0 configurável (`StarRule`) para medir |
| D6 | Offline web | IndexedDB simples com `clientOpId`, só na Etapa 8 |
| D7 | Impressoras/etiquetas reais (modelo, DPI, tamanho) | medir no galpão antes de ZPL/TSPL; PDF primeiro |
| D8 | Winthor × saldo NERP para quem tem `erpCode` | quem é dono do saldo por organização; hoje o sync apaga o trabalho local |
| D9 | Formato de LPN e uso de GS1-128 (lote/validade) | Code128 interno com prefixo de tipo |
| D10 | Merge da branch fiscal e do gerador de oferta | decidir na Etapa 0c |
| D11 | Questões §17 para a distribuidora | dimensões, quais SKUs têm cor e GTIN compartilhado, caixa montada, como a indústria informa composição, lote/validade, momento atual de reserva/baixa/faturamento |

---

## 7. Riscos

1. **Dupla baixa** se o WMS passar a baixar na expedição antes de PDV/força de vendas/Órbita deixarem de baixar na venda (D3).
2. **Unique de `barcode`** é carga estrutural (importação em massa, PDV, planograma, catálogo); a Etapa 2 precisa de transição com dupla escrita.
3. **Perda do WT** e conflito de migrations no Neon compartilhado (ver memória "Migration com drift").
4. **Winthor sobrescrevendo saldo** anula inventário e endereçamento feitos no NERP para produtos com `erpCode`.
5. **Integração não roda localmente** (sem Docker): "testado" = teste escrito; validação real só no sandbox/dev.
6. **Expectativa de IA:** reconhecimento visual sem referência aprovada não é confiável; o piloto define as metas, não o contrário.
