# WMS — P2b: carga de verdade (medidas do baú, cubagem, paletes e sequência de entrega)

> Quarta entrega da auditoria do gêmeo digital (`docs/orbita-station-auditoria-digital-twin.md` no repo do Órbita, §10 P2).
> Objetivo: saber, antes de carregar, se a entrega cabe no veículo por peso, volume e posições de palete; e ver no Órbita o caminhão no tamanho real, com os paletes dentro do baú.
> Feature: `src/features/wms` (núcleo hexagonal do P2a) + `src/app/router/wms`
> Criado em: 2026-11-04 · Status: 📋 aguardando revisão (código depois do ok)
> Depende de: [`wms-entregas.md`](./wms-entregas.md), [`wms-p2a-tarefas.md`](./wms-p2a-tarefas.md)

---

## Situacao atual

**O que a carga tem hoje**
- Veículo com placa, tipo (`VAN`, `BAU`, `TRUCK`, `CARRETA`) e capacidade em kg.
- Peso somado dos itens (`grossWeightG`).

**O que falta**
- Não há medida do baú, então não dá para saber se o volume cabe.
- Não há contagem de paletes nem ordem de carregamento.
- Os tipos não cobrem a frota brasileira comum: VUC, 3/4, toco, bitruck.
- **No Órbita, os caminhões são modelos de jogo esticados até a largura certa.** O comprimento e o baú não batem com veículo nenhum, e não servem para cubagem.

Exemplo: uma carga de 3 pedidos dá 2.800 kg num 3/4 de 4.000 kg. Pelo peso cabe, mas os produtos ocupam 9 m³ e o baú tem 27 m³; com paletes, são 6 posições num baú que comporta 8. Hoje ninguém vê o volume nem os paletes; só o peso aparece.

## O que reaproveita

- **Carga e pedidos:**
  - `DeliveryLoad` e `Sale.deliveryLoadId` (entregas);
  - itens de `SaleItem`.
- **Medida e peso do produto:**
  - caixa (`packWidthMm`/`packHeightMm`/`packDepthMm`, `packQty`);
  - unidade (`widthMm`/`heightMm`/`depthMm`) quando não há caixa;
  - `grossWeightG`;
  - o mesmo critério que o galpão 3D já usa (`productVolume`).
- **Conferência item a item:** já existe (tarefa `CONFERENCIA` do P2a). Este P2b não cria outra.
- **Origem do dado:** `Vehicle.source`/`externalId` (P2a). O espelho do ERP grava as medidas do veículo quando houver.
- **Leitura pelo Órbita:** `wms.getWarehouse` (Galpão v1). Campos novos entram como opcionais, sem mudar a versão do contrato.

## Schema (só colunas e valores de enum; nenhuma tabela)

| Tabela | Coluna | Para quê |
| --- | --- | --- |
| `Vehicle` | `bodyLengthMm Int?`, `bodyWidthMm Int?`, `bodyHeightMm Int?` | Medida interna do baú (ou da carroceria). Vazio = padrão do tipo (tabela abaixo) |
| `Vehicle` | `palletPositions Int?` | Posições de palete informadas pela empresa. Vazio = calculado pela medida do baú |
| `VehicleKind` | valores novos `VUC`, `TRES_QUARTOS`, `TOCO`, `BITRUCK` | Frota comum no Brasil |
| `Sale` | `deliveryStop Int?` | Ordem de entrega do pedido na carga (1 = primeira parada). O carregamento é o inverso: a última parada entra primeiro |

**Padrão por tipo** (medida interna típica; a empresa troca pela do veículo dela):

| Tipo | Baú interno (C × L × A) | Capacidade típica | Paletes PBR (1,2 × 1,0 m) |
| --- | --- | --- | --- |
| Van | 3,3 × 1,7 × 1,8 m | 1.500 kg | 2 |
| VUC | 4,3 × 2,1 × 2,1 m | 3.000 kg | 6 |
| 3/4 | 5,2 × 2,3 × 2,3 m | 4.000 kg | 8 |
| Baú (genérico, já existe) | 6,0 × 2,4 × 2,4 m | 6.000 kg | 10 |
| Toco | 7,0 × 2,45 × 2,6 m | 7.000 kg | 12 |
| Truck | 8,5 × 2,45 × 2,6 m | 12.000 kg | 14 |
| Bitruck | 10,0 × 2,48 × 2,7 m | 17.000 kg | 18 |
| Carreta | 14,6 × 2,48 × 2,7 m | 27.000 kg | 28 |

O padrão fica numa tabela pura em `domain/veiculos.ts`. Não é tabela no banco, porque não é dado da empresa.

## Regras (domínio puro, `domain/cubagem.ts`)

**Posições de palete no baú**
- Se a empresa informou, vale o informado.
- Senão, o maior entre as duas arrumações: `⌊C ÷ 1,2⌋ × ⌊L ÷ 1,0⌋` e `⌊C ÷ 1,0⌋ × ⌊L ÷ 1,2⌋`.

**Volume da carga**
- Soma, item a item: quantidade × volume da caixa ÷ unidades por caixa.
- Sem medida de caixa, usa a da unidade.
- Sem nenhuma medida, o item entra em **"sem medida"** e a cubagem avisa: "N itens sem medida: o volume está subestimado". Nada é inventado.

**Paletes da carga** (estimativa honesta, com o nome de estimativa)
- `⌈volume ÷ (1,2 × 1,0 × altura útil)⌉`, com altura útil = mín(altura do baú − 0,15 m, 1,6 m) e 85% de aproveitamento.
- Mostrada como "≈ 6 paletes (estimado)".
- Quando a separação da carga (P2a) tiver levado os itens a vagas de expedição, vale a **contagem real**: as vagas de expedição ocupadas pelos lotes da carga.

**Ocupação**
- Três números: peso ÷ capacidade, volume ÷ volume do baú, paletes ÷ posições.
- **Cor de cada um:** verde até 85%; amarelo de 85% a 100%; vermelho acima de 100%.
- **A ocupação da carga** é a do pior dos três (o que estoura primeiro).

**Ao montar a carga**
- Adicionar pedido que leva a ocupação acima de 100% **não é bloqueado**: o encarregado pode ter informação que o sistema não tem.
- A tela avisa em vermelho e pede confirmação: "Passa da capacidade: 112% do volume".

**Sequência de entrega**
- Na tela da carga, o encarregado arrasta os pedidos na ordem de entrega.
- A ordem de carregamento é a inversa e aparece na conferência: "carregar primeiro: pedido #36 (última parada)".

## Telas (NERP)

- **Frota:**
  - o veículo ganha os campos de medida do baú e de paletes, já preenchidos com o padrão do tipo ao escolher o tipo;
  - os tipos novos entram na lista.
- **Entregas:**
  - cada carga mostra as três barras de ocupação (peso, volume, paletes) com a cor e o aviso de "sem medida";
  - os pedidos ficam em ordem de entrega, que dá para arrastar.
- **Conferência (P2a):** mostra a ordem de carregamento.

## Órbita Station (spec nova no repo do Órbita, depois desta)

**Caminhão no tamanho real** (cabine de modelo livre, baú desenhado no código)
- **Montagem:** cabine baixada (Quaternius para van, VUC e 3/4; J-Toastie para os pesados e o cavalo da carreta), baú com nervuras, rodas nos eixos do tipo (VUC e 3/4 com 2 eixos, toco 2, truck 3, bitruck 4, carreta com cavalo e semirreboque de 3 eixos).
- **Medidas:** as do baú do veículo; sem medida, o padrão do tipo.
- **Estilo:** o low-poly das imagens de referência.
- **Substitui** os modelos do Car Kit nas docas. A Produção continua com os carros dela.

**Na doca**
- Encostado de ré, com as portas traseiras abertas para o lado do galpão.

**Paletes dentro do baú**
- Na quantidade real (vagas de expedição da carga) ou estimada, em 1,2 × 1,0 m.
- Arrumados a partir da frente do baú.
- A altura da carga é proporcional ao volume.
- Palete estimado aparece em tom mais claro, com o selo "estimado".

**Painel da carga**
- As três ocupações com a cor.
- O aviso de itens sem medida.
- A ordem de entrega.

## Segurança de dados

- Nada novo: as medidas do veículo e as ocupações são dados da empresa e passam pela mesma permissão de estoque.
- O Órbita recebe as medidas, as ocupações e os números dos pedidos (como hoje), sem preço nem cliente.

## Fora do P2b (decidido)

- **Rota, GPS, previsão de chegada e comprovante de entrega:** P3.
- **Montagem de palete por produto** (qual caixa vai em qual palete, empilhamento máximo por produto, carga mista com restrições de peso por camada): fica de fora. A estimativa por volume é honesta e suficiente para decidir se cabe.
- **Bloquear pedido por capacidade:** só avisar (ver Regras).

## Critérios de aceite

- [ ] **CA-1:** veículo 3/4 sem medida → ocupação calculada com o padrão 5,2 × 2,3 × 2,3 m e 8 paletes.
- [ ] **CA-2:** carga com um item sem medida → aviso "1 item sem medida: o volume está subestimado".
- [ ] **CA-3:** adicionar pedido que passa de 100% → aviso vermelho e confirmação; confirmado, entra.
- [ ] **CA-4:** depois da separação, a contagem de paletes passa de "estimado" para a das vagas de expedição ocupadas.
- [ ] **CA-5:** sequência 1, 2, 3 → conferência mostra "carregar primeiro: parada 3".
- [ ] **CA-6:** no Órbita, uma carreta e um VUC na doca têm o comprimento e a largura do baú cadastrado (conferido pela medida no 3D) e as portas traseiras abertas para o galpão.
- [ ] **CA-7:** paletes dentro do baú na quantidade da carga; os estimados em tom mais claro.

## Pendencias

- [ ] Revisão desta spec.
- [ ] Migration (colunas em `vehicles` e `sales`, valores de `VehicleKind`), aplicada com permissão do dev.
- [ ] Spec do Órbita para o caminhão real e os paletes no baú.

## Changelog

- 2026-11-04: spec criada. Origem: pedido de caminhões realistas para cubagem. Os modelos 3D baixados (CGTrader) foram descartados por licença (marca, uso editorial), formato e tamanho fixo; o caminhão desenhado no código usa a medida do veículo.
- 2026-11-04: a cabine passa a vir de dois modelos livres do poly.pizza (CC0 e CC-BY, créditos no Órbita); o baú segue desenhado na medida. No Órbita já entrou com a medida padrão do tipo; a medida por veículo continua dependendo desta spec.
