# WMS — P2c: endereçamento variável ou misto (picking fixo + pulmão)

> Quinta entrega da auditoria do gêmeo digital. Par da spec 0139 do Órbita.
> Feature: `src/features/wms` (núcleo hexagonal do P2a) + `src/app/router/wms`
> Criado em: 2026-11-04 · Status: ✅ implementado (CA-7 e CA-8 sem teste)
> Depende de: [`wms-p2a-tarefas.md`](./wms-p2a-tarefas.md)

---

## Situação atual

- O endereçamento é só **variável e manual**:
  - "Endereçar" aceita qualquer endereço livre e confere apenas o saldo;
  - a separação tira pelo FEFO de onde o lote estiver.
- Não há endereço fixo por produto, nem diferença entre picking e pulmão, nem sugestão de endereço.
- Os tipos de tarefa `ARMAZENAGEM` e `REPOSICAO` existem, mas nada os cria.

## Os dois modos (cada galpão escolhe)

| Modo | Como funciona | Para quem |
| --- | --- | --- |
| **Variável** (padrão, como hoje) | Qualquer palete vai para qualquer vaga livre; o NERP guarda onde ficou | Galpão pequeno, muitos produtos de giro baixo |
| **Misto** | Níveis de baixo são **picking**: cada produto tem um endereço fixo, com mínimo e máximo. Níveis de cima são **pulmão** variável. Picking abaixo do mínimo gera **reposição** do pulmão | CD com separação diária e produtos de giro alto |

Exemplo do misto:
- O arroz tem picking fixo em 01-03-01-02, com mínimo de 20 fardos e máximo de 60.
- A separação tira 45 fardos e deixa 15 no picking.
- Nasce uma tarefa de reposição: descer o palete que vence primeiro do pulmão para o picking, até 60 fardos.

## Schema (colunas e enum; nenhuma tabela)

| Tabela | Coluna | Para quê |
| --- | --- | --- |
| `FloorPlan` | `addressingMode WmsAddressingMode @default(VARIAVEL)` | Modo do galpão: `VARIAVEL` ou `MISTO` |
| `FloorPlan` | `pickingMaxLevel Int @default(1)` | No misto, níveis 1..N são picking; acima, pulmão. Áreas de chão não entram |
| `PlanogramShelf` | `fixedProductId String?` (FK `Product`, `onDelete: SetNull`) | Produto fixo do endereço de picking |
| `PlanogramShelf` | `pickingMinQty Decimal?`, `pickingMaxQty Decimal?` | Quando repor e até quanto |

- **Índice:** `@@index([fixedProductId])`.
- **Um produto, um picking por galpão:** a regra é conferida no comando, porque o índice único no banco precisaria do galpão na vaga.
- **Migration:** só adiciona colunas, com default, e dados antigos ficam `VARIAVEL`. Aplicada com permissão do dev.

## Regras (domínio puro, `domain/enderecamento.ts`)

1. **Papel do endereço:**
   - no variável, todo endereço é variável;
   - no misto, nível ≤ `pickingMaxLevel` é picking e acima é pulmão;
   - vaga de área de chão (recebimento, expedição, avarias, vencidos) não tem papel.
2. **Picking fixo é só do produto dele.** "Endereçar" ou "Mover" outro produto para lá é recusado: "01-03-01-02 é o picking do Arroz".
3. **Sugestão de endereço** (botão "Sugerir" no endereçar; a pessoa pode escolher outro):
   - **misto:** o picking do produto até o máximo; o resto vai para o pulmão livre mais perto do picking (mesmo prédio, nível mais baixo primeiro; depois prédios vizinhos da mesma rua);
   - **variável:** a vaga livre mais perto de onde o produto já está (agrupar o mesmo produto); sem lote, a primeira livre pela ordem do endereço;
   - **picking sem produto fixo** não é sugerido para produto nenhum.
4. **Separação no misto:**
   - sai primeiro do picking do produto;
   - o que faltar sai do pulmão em FEFO, e a tarefa ganha o aviso "fora do picking".
5. **Reposição** (por evento, sem cron):
   - quando concluir uma separação deixa o picking abaixo do mínimo, nasce **uma** tarefa `REPOSICAO` do pulmão (FEFO) para o picking, com quantidade = máximo − saldo;
   - se já existe reposição aberta para esse picking, não cria outra;
   - concluir a reposição move o lote, com histórico de origem e destino.
6. **Mudar o modo:**
   - de variável para misto, nada se move: lote de outro produto num endereço de picking continua lá e aparece como "fora do lugar" até alguém mover;
   - de misto para variável, os produtos fixos ficam guardados, mas sem efeito.

## Telas (NERP)

- **Editar galpão:** "Modo de endereçamento" (Variável ou Misto) e, no misto, "Níveis de picking: até o nível N".
- **Endereço (diálogo da vaga), no misto e em nível de picking:**
  - "Produto fixo" com busca, mais mínimo e máximo;
  - mostra o saldo do picking e "abaixo do mínimo".
- **Endereçar:** botão "Sugerir endereço", que preenche o destino.
- **Tela do galpão:**
  - endereço de picking com o nome curto do produto e selo "picking";
  - filtro "Picking abaixo do mínimo";
  - fila de reposição em "Tarefas" (já existe).

## Galpão v1 (contrato do Órbita, só campos opcionais)

- **`warehouse`:** `addressingMode` e `pickingMaxLevel`.
- **`cells[]`:**
  - `role`: `PICKING`, `PULMAO` ou `null`;
  - `fixedProductId`;
  - `pickingMinQty` e `pickingMaxQty`.

Não muda a versão do contrato.

## Segurança de dados

- Produto fixo só da mesma empresa: o comando confere `organizationId` do produto e da vaga.
- Só quem tem permissão de estoque no WMS define picking e modo, como "Nova rua".
- O espelho do ERP fica só leitura: sem a capacidade `estrutura`, não define picking.

## Fora desta spec

- Curva ABC automática (sugerir quais produtos merecem picking pelo giro): fica para depois, com dado de venda.
- Picking em mais de um endereço por produto.
- Endereço de picking por fração (caixa aberta) e unidade de picking diferente da de estoque.

## Critérios de aceite

- [x] **CA-1:** galpão novo nasce `VARIAVEL`; tudo funciona como hoje.
- [x] **CA-2:** no misto, endereçar Feijão no picking do Arroz → recusado com o nome do produto fixo.
- [x] **CA-3:** "Sugerir" para Arroz com picking em 15/60 → sugere o picking com 45; o resto vai para o pulmão do mesmo prédio.
- [x] **CA-4:** separação de 45 com picking 50 → sai do picking; com picking 10 → 10 do picking + 35 do pulmão FEFO, com aviso.
- [x] **CA-5:** concluir a separação deixando o picking abaixo do mínimo → uma tarefa de reposição; concluir outra separação → continua uma só.
- [x] **CA-6:** concluir a reposição → lote movido para o picking, com histórico de origem e destino.
- [ ] **CA-7:** trocar de misto para variável → endereçar em qualquer lugar volta a valer; os produtos fixos continuam salvos.
- [ ] **CA-8:** produto de outra empresa no "Produto fixo" → recusado.

## Pendências

- [x] Revisão desta spec.
- [x] Migration `20261104210000_wms_picking_pulmao`, aplicada no dev com permissão.

## Changelog

- 2026-11-04: spec criada. Pedido: ter as duas opções, variável e misto.
- 2026-11-04: implementada. Sugestão no diálogo do endereço ("Endereçar lá"), não como tarefa de armazenagem. Testados no navegador: modo misto, picking com produto fixo, trava de outro produto, sugestão picking + pulmão. Reposição sem teste ponta a ponta.
- 2026-11-04: reposição testada ponta a ponta pelos comandos do NERP (separação → reposição única → conclusão move o lote, com histórico). Corrigido: o pulmão excluía porta-palete com objeto na planta, e a reposição não nascia. A observação da tarefa ("fora do picking") não é mais apagada ao concluir sem motivo.
