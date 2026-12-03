# WMS — Galpão, porta-paletes e endereçamento

> Seção WMS do NERP: o galpão de cada empresa com as medidas dela, porta-paletes endereçados, produto por endereço com lote e validade, e a leitura disso pelo Órbita Station (sala NERP em 3D).
> Feature: `src/features/wms` + `src/app/router/planogram` + `src/app/router/floor-plan` + `src/app/(main)/(rest)/wms`
> Criado em: 2026-11-03 · Atualizado em: 2026-11-03
> Status: 🟡 Em andamento · branch `feature/W-nerp-wms-galpao-20261103`

---

## Situacao atual

O NERP tem produto com as medidas da caixa (`packWidthMm`, `packHeightMm`, `packDepthMm`, `packQty`), `minStock` e saldo por filial (`ProductBranchStock`). Não tem endereço de estoque: não dá para dizer em que porta-palete, nível e apartamento um produto está, nem o lote e a validade de cada palete.

O planograma (gôndola → módulo → prateleira → item com medida) e o mapa de loja (`FloorPlan` + `MapObject`) já têm a estrutura de um galpão. Esta spec reaproveita os dois em vez de criar tabelas.

Arquivos principais:
- `prisma/schema.prisma`: `Planogram`, `PlanogramFixture`, `PlanogramModule`, `PlanogramShelf`, `PlanogramItem`, `FloorPlan`, `MapObject`
- `src/app/router/planogram/*`, `src/app/router/floor-plan/*`: rotas que o WMS e o Órbita reaproveitam
- `src/lib/s2s-scopes.ts`: o que a chave do Órbita pode chamar

---

## Como o planograma vira WMS

| Planograma | WMS |
| --- | --- |
| `FloorPlan` (`purpose = WMS`) | **Galpão**: largura × comprimento, pé-direito, filial do ERP e máscara de endereço |
| `MapObject` tipo `PALLET_RACK` | Lugar e giro do porta-palete na planta |
| `Planogram` (`purpose = WMS`, `floorPlanId`) | **Rua**: o `code` é o número da rua |
| `PlanogramFixture` tipo `PORTA_PALETE` | **Prédio**: o `order` é o número do prédio |
| `PlanogramModule` | **Apartamento** (vão) |
| `PlanogramShelf` | **Nível**, com a altura em `yMm` |
| `PlanogramItem` + `quantity`/`lot`/`expiresAt` | **Produto no endereço** |

O endereço é calculado e não é gravado: a máscara padrão `RUA-PREDIO-NIVEL-APTO` dá `01-03-02-01`. A empresa pode trocar a ordem e o separador, por exemplo `PREDIO-RUA-NIVEL-APTO`.

## Schema (só colunas e enums, nenhuma tabela)

- Enum novo `SpacePurpose { LOJA WMS }`.
- `FloorPlan`: `purpose` (padrão `LOJA`), `branchCode`, `ceilingHeightM`, `addressMask`.
- `Planogram`: `purpose` (padrão `LOJA`), `floorPlanId` (relação opcional com `FloorPlan`, `onDelete: SetNull`).
- `PlanogramItem`: `quantity Decimal?`, `lot String?`, `expiresAt DateTime?`, com índice `(organizationId, expiresAt)`.
- `FixtureKind` ganha `PORTA_PALETE`; `MapObjectType` ganha `PALLET_RACK`.

Planograma e mapa de loja continuam como estão: o padrão é `LOJA`, e as listas de planograma e de mapa filtram por `LOJA`.

## Regras

- **Saldo endereçado não mexe no saldo da filial.** O endereço só diz **onde** está o que a filial já tem. O "não endereçado" é o saldo da filial menos a soma endereçada.
- **Mover entre endereços** grava um `StockMovement` do tipo `TRANSFERENCIA`, com o endereço de origem e o de destino no motivo.
- **Validade:** vencido ou até 15 dias = crítico (vermelho), até 30 = médio (laranja), até 60 = atenção (amarelo).
- **Estoque baixo:** saldo da filial ≤ `minStock`.
- **Caixas:** quantidade ÷ `packQty`, com o tamanho de `pack*Mm`. Produto sem medida aparece na lista "sem medida".

## Segurança de dados

- Todas as rotas filtram por `organizationId` da sessão, ou da chave S2S.
- A chave do Órbita só lê: `wms.listWarehouses` e `wms.getWarehouse` entram em `s2s-scopes.ts` com `stocks:rw`, o escopo que a integração já recebe. Nenhuma rota de escrita do WMS é liberada para a chave. As rotas do planograma de loja (`getFull`, `bulkSave`, `update`, `createVersion`) recusam rua do WMS, para o editor de gôndola não apagar lote e validade.
- As telas do WMS exigem a permissão `estoque`.

## O que reaproveita

- Editor de planta de Lojas e Mapas para desenhar o galpão (corredores, docas, áreas).
- Estrutura e rotas do planograma (`getFull`, `bulkSave`, `searchProducts`, `updateProductDimensions`, modelos de gôndola).
- `StockMovement` para o histórico de mudanças de endereço.
- Integração S2S com o Órbita (`nasa-s2s-verify.ts`), sem rota nova.

---

## Pendencias

### Funcional

- [x] **Schema e migration** (`20261103120000_wms_galpao`) — aplicada no Neon de desenvolvimento em 2026-11-03.
- [x] **Filtro `purpose`** na lista e nas contagens de planograma (trade, billing) e nas rotas de edição do planograma de loja.
- [x] **Rotas WMS** (`src/app/router/wms`): `listWarehouses`, `getWarehouse`, `saveWarehouse`, `addStreet`, `deleteStreet`, `putAway`, `moveItem` (mover, dividir e retirar).
- [x] **Leitura do galpão numa chamada só** (`wms.getWarehouse`, `features/wms/server/load-warehouse.ts`): ruas, prédios, endereços, itens com lote e validade, produtos com `packQty`, `minStock` e saldo da filial, e o não endereçado. Substitui chamar `planogram.getFull` rua por rua.
- [x] **Escopos S2S** de leitura para o Órbita.
- [ ] **Telas** `/wms` (painel), `/wms/galpoes/[id]` (ruas, prédios e endereços) e menu "WMS".
- [ ] **Dados de teste**: script em `scripts/` com 2 ruas de porta-paletes e lotes nas 4 faixas de validade.

### Porta-paletes dimensionados pela pessoa (2026-11-03)

- **Quantos quiser:** a pessoa acrescenta porta-paletes numa rua (`wms.addRacks`), cada lote com as próprias medidas, e apaga um porta-palete vazio (`wms.deleteRack`). A numeração continua do último prédio. Na planta, o novo entra encostado à direita do último, e a pessoa ajusta em "Desenhar planta".
- **Modelos prontos** (preenchem os campos, que continuam editáveis):
  - porta-palete leve: vão de 1,80 × 0,80 × 2,00 m, 3 níveis, 500 kg/nível;
  - PBR: 2 vãos de 1,35 × 1,10 × 6,30 m, 1.000 kg/nível.
- **Altura e carga:** a altura do porta-palete é um campo próprio. A carga por nível vai para `PlanogramShelf.maxWeightKg` e aparece no painel do endereço (NERP e Órbita).
- **Código compartilhado:** a criação de porta-paletes fica em `features/wms/server/create-racks.ts`, usada pela rua nova e pelo acréscimo.

### Áreas do processo (2026-11-03)

As áreas do galpão são desenhadas em "Desenhar planta" (Lojas e Mapas), com os tipos que já existem:
- `ENTRANCE` = recebimento;
- `SECTOR` = separação;
- `EXIT` = expedição;
- `DEPOSIT` = armazenagem;
- `AISLE` = corredor;
- `RESTRICTED_AREA` = área restrita.

O Órbita Station pinta essas áreas no piso, com o nome e as setas do fluxo até a expedição.

**Áreas como endereço.** "Criar vagas" (`wms.setupFloorArea`, quadro "Áreas do processo") liga a área da planta ao WMS:
- **Estrutura:** a área vira uma rua de um prédio só, com um nível no piso e vagas de palete de 1,30 × 1,20 m em grade (`features/wms/lib/floor-areas.ts`, até 60).
- **Endereço:** usa a máscara do galpão, com o começo do nome da área (`REC-01-01-03`, `EXP-…`, `AVA-…`, `VEN-…`).
- **Fluxo:** o produto entra e sai das áreas pelo "Mover" de sempre (recebimento → porta-palete → separação → expedição; dano → avarias).
- **Lote vencido:** ganha o botão "Mover para Vencidos" (primeira vaga vazia da área "Vencidos").
- **Leitura:** a área vem em `floorArea`.
- **Apagar rua ou prédio:** leva só o desenho de porta-palete da planta, nunca o da área.
- **Schema:** sem tabela e sem migration.

### Etiqueta de endereço (aprovada em 2026-11-03)

- **Formato:** 20 × 8 cm, fundo branco. Leva o código do endereço grande, o código de barras Code 128 com os dígitos do endereço (`01-03-02-01` → `01030201`), o QR, a marca ÓRBITA HUB e a seta ▲ (o endereço é o nível em cima da longarina).
- **QR:** abre `/wms/<galpão>?endereco=<endereço>`, que já abre o endereço para pôr, mover ou retirar. Sem login, vai para `/login?redirectTo=` e volta ao endereço. Para isso o middleware anota o caminho pedido (`lib/request-path.ts`), e `requireAuth`/`requirePermission` passam a devolver a pessoa à página que ela abriu, em qualquer página logada do NERP. O QR só carrega o endereço, nenhum dado de estoque.
- **Impressão:** `/wms/<galpão>/etiquetas`, com filtro por rua, prédio e nível, uma etiqueta por página de 20 × 8 cm.
- **Código de barras:** `features/wms/lib/code128.ts`, escrito no projeto, sem lib nova. O QR usa `qrcode.react`, que já estava instalado.
- **No 3D:** o Órbita Station cola a mesma etiqueta na frente de cada longarina (spec 0134 no repo do Órbita).

---

## Proximos passos

1. Schema, migration e rotas.
2. Telas do WMS.
3. Sala NERP no Órbita Station (spec própria no repo do Órbita).

---

## Melhorias futuras (nao urgentes)

- [ ] Origem Winthor: `PCENDERECO`/`PCLOTE` como alvo do mapeamento do banco, caindo nas mesmas colunas.
- [ ] Sugestão de endereço no recebimento (curva ABC perto da expedição, pesado embaixo).
