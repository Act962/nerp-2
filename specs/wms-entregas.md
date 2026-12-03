# WMS — Entregas: docas, veículos, motoristas e carga

> O WMS do NERP controla o que sai pela expedição: qual caminhão está em qual doca, quem dirige (CLT ou terceiro) e quais pedidos vão na carga. O Órbita Station mostra o caminhão parado na doca do galpão 3D.
> Feature: `src/features/wms` + `src/app/router/wms` + `src/app/(main)/(rest)/wms`
> Criado em: 2026-11-03 · Atualizado em: 2026-11-04
> Status: ✅ Implementado (dev) · branch `feature/W-nerp-wms-galpao-20261103`
> Depende de: [`wms-galpao.md`](./wms-galpao.md)

---

## Situacao atual

O NERP não tem frota, motorista nem carga de entrega. Existem:
- `DeliveryMethod`: forma de entrega do catálogo (entrega em casa, retirada). É opção do pedido, não controle de caminhão.
- `Sale`: o pedido que o caminhão leva (`saleNumber`, `status`, `customerId`).
- `Collaborator`: pessoas da empresa (nome, função livre, foto), sem vínculo de trabalho nem telefone.
- `Supplier`: fornecedores (pessoa física ou jurídica, documento, telefone). Uma transportadora é um fornecedor.
- A planta do galpão (`FloorPlan` WMS + `MapObject`), com o tipo `EXIT` ("saída") e as áreas do processo como endereço.

A expedição de um distribuidor precisa saber, em cada doca, qual veículo está encostado, quem dirige, o que já foi carregado e quando saiu.

Arquivos principais:
- `prisma/schema.prisma`: `Collaborator`, `Supplier`, `Sale`, `MapObject`, e duas tabelas novas (`Vehicle`, `DeliveryLoad`)
- `src/app/router/wms/*`: rotas novas de veículo e carga
- `src/features/wms/components/*`: telas "Veículos" e "Entregas"

---

## O que reaproveita

- **Docas** = `MapObject` do tipo `EXIT` na planta do galpão, com o nome "Doca 1", "Doca 2"… Desenhadas em "Desenhar planta" como as demais áreas. Sem tabela.
- **Motorista** = `Collaborator` com a função "Motorista". Sem tabela de motorista.
- **Transportadora** = `Supplier`.
- **Pedidos da carga** = `Sale`, por uma coluna nele, sem tabela de ligação.
- **Leitura pelo Órbita** = `wms.getWarehouse`, que já é liberado para a chave do Órbita (escopo `stocks:rw`). Ganha a lista de cargas nas docas.

## Schema

**Colunas em tabelas que já existem:**

| Tabela | Coluna | Para quê |
| --- | --- | --- |
| `Collaborator` | `employment` (enum novo `EmploymentType { CLT, TERCEIRO }`, opcional) | Vínculo do motorista |
| `Collaborator` | `phone String?` | Contato do motorista |
| `Collaborator` | `carrierId String?` → `Supplier` (`onDelete: SetNull`) | Transportadora do terceiro |
| `Sale` | `deliveryLoadId String?` → `DeliveryLoad` (`onDelete: SetNull`), índice | Em que carga o pedido vai. Um pedido vai numa carga só. |

**Tabela nova `Vehicle` (veículo):** tem vida própria (cadastrado uma vez, usado em várias cargas) e é consultada sozinha (lista da frota).
- `organizationId`, `plate` (placa, única por organização), `model`, `kind` (enum `VehicleKind { VAN, BAU, TRUCK, CARRETA }`), `capacityKg Int?`, `isActive`;
- `carrierId String?` → `Supplier`: vazio = frota própria; preenchido = da transportadora.
- Índices: `(organizationId, plate)` único, `(organizationId, isActive)`.
- Apagar: só sem carga em aberto. Com histórico, vira inativo.

**Tabela nova `DeliveryLoad` (carga de entrega / romaneio):** cardinalidade N por dia, com ciclo de vida próprio.
- `organizationId`, `floorPlanId` (galpão), `dockId String?` → `MapObject` (`onDelete: SetNull`), `vehicleId` → `Vehicle`, `driverId String?` → `Collaborator`;
- `status` (enum `DeliveryLoadStatus { AT_DOCK, LOADING, LOADED, DISPATCHED, DELIVERED, CANCELLED }`);
- `arrivedAt`, `dispatchedAt`, `deliveredAt`, `notes`, `createdById`.
- Índices: `(organizationId, floorPlanId, status)`, `(dockId, status)`.
- Retenção: as cargas ficam como histórico de expedição; não são apagadas, só canceladas.

## Regras

- **Uma carga aberta por doca:** no máximo uma carga em `AT_DOCK`, `LOADING` ou `LOADED` por doca.
- **Pedido numa carga:** só entra com `status` `CONFIRMED` ou `PROCESSING`, e sem outra carga em aberto. Cancelar a carga solta os pedidos (`deliveryLoadId = null`).
- **Situações, nesta ordem:** chegou na doca → carregando → carregado → saiu (`dispatchedAt`; libera a doca) → entregue. Cancelar é possível até "saiu".
- **Motorista:** precisa ter a função "Motorista". Terceiro pode ter transportadora; CLT não.
- **Veículo:** um veículo não pode estar em duas cargas abertas.
- Todas as escritas numa transação só de banco (regra de transação do projeto); efeitos colaterais depois do commit.

## Telas (WMS do NERP)

- **Veículos:** lista, cadastro e edição (placa, modelo, tipo, capacidade, frota própria ou transportadora).
- **Frota** (`/wms/frota`, botão na tela do WMS): veículos e motoristas. O motorista é gravado como `Collaborator` com a função "Motorista", vínculo, telefone e transportadora; a tela de Colaboradores não mudou.
- **Entregas** (dentro do galpão):
  - uma coluna por doca, com a carga atual (veículo, motorista, pedidos, peso somado contra a capacidade do veículo, situação);
  - "Abrir carga na doca": escolher veículo e motorista;
  - "Adicionar pedidos": busca dos pedidos confirmados sem carga;
  - botões para avançar a situação.
  - Abaixo, as cargas que saíram hoje.

## Órbita Station (spec 0134 no repo do Órbita)

- As docas abrem a parede do galpão 3D, com vedação, porta de enrolar levantada, para-choques e nivelador.
- Enquanto a doca tem carga aberta, aparece um caminhão encostado de ré, no tipo do veículo. Ele mostra a placa, o primeiro nome do motorista, "terceiro" quando for o caso, e a situação.
- Ao clicar no caminhão: os pedidos da carga (número e cliente) e "Abrir no NERP".
- Sem carga, a doca fica vazia.

## Segurança de dados

- Tudo filtrado por `organizationId` da sessão ou da chave S2S. Veículo, motorista e pedido de outra organização são recusados no servidor.
- Telefone, vínculo e transportadora do motorista ficam só no NERP, para quem tem a permissão `estoque`.
- **O Órbita recebe** o primeiro nome do motorista, "terceiro" ou "CLT", a placa, o tipo do veículo, a situação, o número dos pedidos e o primeiro nome do cliente. Nada de telefone ou documento.
- A chave do Órbita continua só lendo (`wms.getWarehouse`). Nenhuma rota de escrita de carga é liberada para ela.

## Critérios de aceite

- [x] **CA-1:** abrir carga na Doca 2 com veículo e motorista → a doca mostra a carga, e o Órbita mostra o caminhão encostado na Doca 2.
- [x] **CA-2:** tentar abrir uma segunda carga na mesma doca, com a primeira aberta → recusado.
- [ ] **CA-3:** pedido já em carga aberta não aparece para outra carga.
- [x] **CA-4:** marcar "saiu" → a doca libera, o caminhão some do galpão 3D e os pedidos ficam com a carga registrada.
- [ ] **CA-5:** motorista terceiro com transportadora aparece como "terceiro" no Órbita, sem telefone nem transportadora.
- [ ] **CA-6:** pedido cancelado não entra em carga.

## Pendencias

### Funcional

- [x] Migration `20261103180000_wms_entregas` (aplicada no banco de dev em 2026-11-04).
- [x] Rotas: `wms.listVehicles`, `wms.saveVehicle`, `wms.listDrivers`, `wms.saveDriver`, `wms.listLoads`, `wms.openLoad`, `wms.searchLoadableSales`, `wms.addSalesToLoad`, `wms.removeSaleFromLoad`, `wms.advanceLoad`, `wms.cancelLoad`.
- [x] `wms.getWarehouse` devolve as cargas abertas nas docas (`toStationLoad`).
- [x] Telas Frota e Entregas.
- [x] Órbita: docas na parede e caminhão por carga (spec 0134).
- [ ] CA-3, CA-5 e CA-6 ainda sem teste manual. Peso da carga depende de `grossWeightG` do produto (sem ele, 0 kg).
- Dados de teste: `scripts/seed-wms-entregas.ts`.

## Decisoes tomadas

- **Motorista cadastrado na Frota, não em Colaboradores:** a tela de Colaboradores é de outro assunto; a Frota junta veículo e motorista, que é como a expedição pensa. O dado continua no `Collaborator`.

- **Motorista é Colaborador, não tabela nova:** CLT e terceiro no mesmo cadastro, diferenciados pelo vínculo. O terceiro recorrente é cadastrado uma vez.
- **Pedido na carga por coluna no `Sale`:** um pedido vai numa carga só. Tabela de ligação seria custo sem ganho.
- **Doca é objeto da planta:** é parte física do galpão, que já mora na planta.

## Melhorias futuras (nao urgentes)

- [ ] Rota e rastreio do caminhão na rua (GPS) e comprovante de entrega.
- [ ] Separação puxada pela carga: os pedidos da carga viram lista de separação (picking) por endereço.
- [ ] Origem Winthor: frota e carregamento (`PCCARREG`, `PCVEICUL`, `PCEMPR`) como alvo do mapeamento.
