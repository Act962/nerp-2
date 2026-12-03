# Station do NERP: galpão, pátio e pontos

> A sala do galpão do Station do NERP, com tudo que o Órbita Station já fazia, lendo e gravando direto no NERP.
> Feature: `src/features/station` (camadas do galpão) + `src/features/wms` (dados e comandos)
> Criado em: 2026-11-07 · Atualizado em: 2026-11-07
> Status: 📋 Em revisão · Peso: completa · Depende de: [`station.md`](./station.md)

---

## 1. Por que

O galpão 3D foi construído no Órbita Station, nas specs 0134 a 0145 do Órbita, e lê o NERP pela ponte. Aqui ele passa a ler `comporGalpao` direto, sem S2S, sem a versão consultada a cada 30 s pela rede e sem o contrato atravessar dois repositórios.

O contrato `GalpaoV1` continua sendo o formato que o 3D desenha: a mesma leitura serve ao galpão nativo e ao espelho do ERP.

## 2. O que vem do Órbita (nada fica para trás)

| Spec do Órbita | O que faz | Arquivos de origem |
| --- | --- | --- |
| 0134 Sala NERP | Porta-paletes, ruas, prédios, níveis, endereços, estoque por endereço | `engine/nerp-warehouse.ts`, `warehouse-signs.ts`, `address-label-texture.ts`, `lib/code128.ts`, `lib/nerp-box.ts` |
| 0135 Estado do dado | Leitura só quando muda (versão) e aviso de "desatualizado" | hook `useOrbitaNerpWarehouse` → `useStationWarehouse` |
| 0136 Ocorrências | Vencidos, avarias e perdas no endereço | `lib/nerp-occurrences.ts`, `lib/nerp-expiry.ts` |
| 0137 Fonte do galpão | Port e adapter, operador real nas tarefas | `engine/task-operators.ts`; a porta vira chamada local |
| 0138 Editar áreas | Editor de áreas e pista, "Áreas que faltam" | `engine/area-editor.ts`, `lib/plan-rect.ts`, `components/nerp-plan-editor.tsx` |
| 0139 Picking e pulmão | Picking, pulmão e reposição no 3D | `nerp-warehouse.ts`, overlay |
| 0140 Docas | Fosso, caminhões, encostar e liberar | `engine/dock-trucks.ts`, `real-truck.ts`, `truck-cabs.ts`, `lib/truck-dimensions.ts`, `components/nerp-dock-panel.tsx` |
| 0141 e 0142 | Visão do avatar, pessoas de roupa comum | ficam na base ([`station.md`](./station.md)) |
| 0143 Pontos e meta | Pontos por etapa, meta do dia, moedas e confete | `lib/warehouse-points.ts`, `components/station-points-burst.tsx`, `station-stats-bar.tsx` |
| 0144 Pessoas vinculadas | Colaborador ligado ao login | coluna `Collaborator.userId` (spec [`station.md`](./station.md)) |
| 0145 Pedidos pelas áreas | Pedido andando pelas áreas | continua em revisão; quando aprovada, entra aqui |
| — | Porta-palete fiel à foto: montante em C com furos a cada 5 cm, longarina com degrau, chapa de encaixe | `engine/pallet-rack-parts.ts` |
| — | Equipe do galpão nos móveis (operador, estoquista) | `engine/warehouse-crew.ts`, usando membro **ou** colaborador |
| — | Eficiência e indicadores do galpão | `lib/warehouse-efficiency.ts`, overlay |

## 3. Requisitos

| ID | Requisito |
| --- | --- |
| RF-1 | **Leitura local.** O galpão vem de `comporGalpao` pela procedure `wms.getWarehouse` chamada da própria sessão (permissão `estoque` ou `station`). Ele lê a versão (`wms.getWarehouseVersion`) a cada 30 s só com a pessoa na sala, e de novo só quando a versão muda. |
| RF-2 | **Sala por galpão.** A sala do galpão aponta para um `FloorPlan` WMS da empresa (`rooms[].warehouseId`). O tamanho da sala segue `widthM`/`lengthM`, e as docas vêm das áreas "Doca N". O servidor confere que o galpão é da empresa. |
| RF-3 | **Escrita local.** Áreas (`saveAreas`), "Áreas que faltam" (`createMissingAreas`), docas (`dockBoard`, `dockVehicle`, `releaseDock`) e tarefas chamam as procedures `wms.*` com o usuário da sessão. O `actorUserId` e o `actorEmail` usados pela ponte não existem nesse caminho. |
| RF-4 | **Espelho do ERP.** O galpão espelhado (o primeiro é o do Armazém Carvalho) usa a mesma leitura (`leituraDoEspelho`), que lê o espelho no banco do NERP; o 3D nunca lê o Oracle. A escrita fica limitada às capacidades do espelho (`patio` e `areas`). |
| RF-5 | **Pessoas no galpão.** Quem tem tarefa em andamento aparece no endereço da tarefa, com a aparência do `Member`. Os colaboradores dos móveis com função de operador ou estoquista aparecem no posto, com crachá de nome. |
| RF-6 | **Meta do dia.** `taskGoalPerDay` fica na sala do galpão (`Station.rooms`). O aviso de etapa (`avisar-etapa-ao-orbita.ts`) envia a meta, e o Órbita usa a meta recebida em vez de procurar a sala no próprio banco. |
| RF-7 | **Efeitos.** O aviso devolve os pontos ganhos. O Station toca moedas e confete na conclusão e publica o brilho (`spark`) aos colegas. O ranking do mês vem do Órbita por uma rota assinada só de leitura. |
| RF-8 | **Medidas genéricas.** Vão, altura dos níveis e largura do apartamento vêm do cadastro do prédio (`PlanogramFixture`, `modules`, `shelves`) de cada empresa. Não há medida fixa no código, além das peças do aço (montante, longarina, conector). |

## 4. Segurança de dados

- Leitura e escrita sempre pela empresa da sessão. Um `warehouseId` de outra empresa responde NOT_FOUND.
- O nome do cliente nos pedidos segue a 0145: completo só com permissão de vendas.
- O Oracle continua só leitura e fora do caminho do 3D.

## 5. Critérios de aceite

- [ ] **CA-1:** o galpão nativo abre no Station com os porta-paletes, as áreas e as docas do NERP, sem nenhuma chamada S2S.
- [ ] **CA-2:** o espelho do Armazém Carvalho abre com 1 vão de 180 cm por prédio e níveis de 1 m, as medidas cadastradas.
- [ ] **CA-3:** salvar uma área no editor grava no NERP e aparece para o colega na sala sem recarregar.
- [ ] **CA-4:** concluir uma tarefa dá ponto no Órbita, com a meta vinda do NERP, e toca as moedas.
- [ ] **CA-5:** um usuário de outra empresa que passa o `warehouseId` daqui recebe NOT_FOUND.

## 6. Depois de aprovado o visual

- Remover do Órbita a sala `nerp`, a ponte e as procedures `orbitaStation.nerp.*` (spec 0146 do Órbita).
- Remover de `s2s-scopes.ts` as procedures que só o Station do Órbita usava. As specs [`wms-planta-pelo-orbita.md`](./wms-planta-pelo-orbita.md) e [`wms-patio-pelo-orbita.md`](./wms-patio-pelo-orbita.md) passam a "substituídas por esta".

## 7. Visual do baú por veículo (2026-11-09)

**Problema:** todo caminhão aparece com o baú branco e sem marca. A empresa quer reconhecer a própria frota no galpão, e cada caminhão pode ser diferente (frota própria, transportadora, terceiro).

**Decisão:** cores e logo ficam **no veículo** (`Vehicle.cabColor`, `Vehicle.bodyColor` e `Vehicle.bodyLogoKey`), não na estação, porque cada veículo tem as suas. A alternativa sem migration, um padrão único por galpão, foi descartada a pedido: pintaria os caminhões de transportadora com a marca da empresa.

- **RF-8:** na tela da Frota (`/wms/frota`), cada veículo tem "Visual no 3D", com a cor da cabine, a cor do baú e a logo em PNG (pelo envio de imagem que já existe). Sem escolha, a cabine fica com a cor original do modelo e o baú, branco e sem logo.
- **RF-9:** o visual também vale para veículo do ERP, que segue só leitura no resto. A cor e a logo são do NERP; o ERP não tem esses campos.
- **RF-10:** o galpão 3D pinta a lataria da cabine e o baú e põe a logo nas duas laterais do baú, sem distorcer a imagem. Vidro, pneu e farol da cabine não mudam.
- **Segurança:** `wms.saveVehicleLook` filtra o veículo por `organizationId`. A logo só é aceita com o prefixo da empresa no R2. O `bodyLogoKey` entra na lista de posse (`features/uploads/server/posse.ts`).
- **Contrato:** `GalpaoV1Load.vehicle` ganha `bodyColor` e `bodyLogoUrl`, opcionais. Campo novo opcional não muda a versão.
- **Custo:** 3 colunas de texto, sem índice, porque não há consulta por elas. Uma procedure e uma janela na Frota. Nenhuma tabela nova e nenhuma função do Inngest.
- **CA-6:** um veículo com cor e logo aparece assim na doca. Sem nada, aparece branco, como antes.
- **CA-7:** passar o id de um veículo de outra empresa em `saveVehicleLook` devolve NOT_FOUND. Uma logo com o prefixo de outra empresa é recusada.

## Changelog

- 2026-11-07: spec criada a partir das specs 0134 a 0145 do Órbita Station.
- 2026-11-07: leitura e escrita locais implementadas.
  - As procedures `station.galpao.*` resolvem o galpão pela sala gravada e chamam `comporGalpao`, `quadroDasDocas`, `encostarNaDoca` e `liberarDoca`.
  - Correção de segurança nas procedures `wms.saveAreas`, `wms.createMissingAreas`, `wms.dockVehicle` e `wms.releaseDock`. Pela sessão do NERP, o autor da ação agora é sempre o usuário logado (`autorDaAcao`). Antes, o `actorUserId` do input valia também na sessão, e um membro podia gravar em nome de outro. O `actorUserId` passou a ser opcional e só vale pela chave S2S do Órbita.
  - Ainda faltam: meta no aviso, efeitos e ranking (RF-7).
- 2026-11-07: pontos ligados (RF-6 e RF-7).
  - O aviso de etapa manda a meta da sala do galpão (`taskGoalPerDay`; `null` = sem meta). O campo só vai quando a empresa tem Station no NERP.
  - Rota nova `station.getPoints`, que lê do Órbita nível, pontos, ranking do mês, atividades de hoje e se a meta foi batida, pela rota assinada `/api/integrations/nerp/station-points`. Com mais de uma empresa do Órbita ligada, vale a que tem os pontos da pessoa.
  - Na tela, a leitura dos pontos se repete a cada 30 s, e de novo logo depois que o galpão mostra uma tarefa a mais feita. A subida dos pontos toca as moedas; a meta batida, o confete. O brilho também vai para os colegas.
  - Testado no banco de desenvolvimento: etapa avisada → +10, meta 1 vinda do NERP → bônus de 50, leitura com 90 pontos e 1º lugar.
- 2026-11-09: seção 7, cor e logo do baú por veículo. Caminhões e motoristas aparecem na doca: o motorista fica de pé na frente da cabine.
- 2026-11-09: cor da cabine (`Vehicle.cabColor`), e a logo passa a ser só PNG.
