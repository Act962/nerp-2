# WMS — P2a: gêmeo operacional com modelo genérico, ports e adapters, e tarefas de armazém

> Terceira entrega da auditoria do gêmeo digital (`docs/orbita-station-auditoria-digital-twin.md` no repo do Órbita, §9 e §10 P2).
> Objetivo:
> 1. **Um Órbita Station para todos os clientes.** O Station lê um contrato genérico do galpão; o NERP é a ponte que entrega esse contrato, venha o dado do WMS do próprio NERP ou do ERP/WMS do cliente (Winthor, outros).
> 2. **Trabalho do galpão vira tarefa:** responsável, fila, início, fim e atraso. A separação nasce da carga e tira a mercadoria do endereço.
> 3. **O Órbita mostra o operador onde ele comprovadamente está.**
>
> Feature: `src/features/wms` (núcleo hexagonal) + `src/app/router/wms` + `src/app/(main)/(rest)/wms`
> Criado em: 2026-11-04 · Atualizado em: 2026-11-04 · Status: ✅ implementado (dev), testado no navegador
> Depende de: [`wms-entregas.md`](./wms-entregas.md), [`wms-p0-fidelidade.md`](./wms-p0-fidelidade.md), [`wms-p1-ocorrencias.md`](./wms-p1-ocorrencias.md)

---

## Situacao atual

**O WMS está amarrado ao NERP**
- As rotas `wms.*` leem e gravam direto nas tabelas do NERP com Prisma.
- O Órbita valida exatamente o formato do NERP (`src/http/nerp/wms/schemas.ts`): campos com nome do NERP e `planogramItemId`.
- Uma empresa que usa o Winthor como WMS não teria galpão no Station sem reescrever esse caminho, o que levaria a "um Station por cliente".

**O trabalho do galpão não é registrado**
- Ninguém sabe quem separou o quê, de qual endereço, nem quanto tempo levou.
- A venda baixa o saldo, mas não o endereço. É a divergência "Endereço acima do saldo" do P0.
- No Órbita, operadores e estoquistas ficam parados em posição ilustrativa.

**O padrão já existe no NERP**
- `features/mapeamento-banco` já é hexagonal: `domain/`, `ports/` (`banco.ts`, `destino.ts`), `adapters/` (`oracle/`, `prisma/`, `winthor/`) e `server/compor.ts` como único lugar que escolhe o adapter.
- O banco do cliente só é lido ("só verbos de leitura, de propósito").
- Esta spec aplica o mesmo formato ao WMS.

## Decisões

1. **O NERP é a ponte; o Station fala um contrato genérico.**
   - O contrato é o "Galpão v1": galpão, endereços, lotes, produtos, ocorrências, cargas, tarefas e versão, com nomes do negócio, não das tabelas.
   - O NERP entrega esse contrato para qualquer origem.
   - No Órbita, a leitura passa por um port, e a ponte NERP é só um adapter. Uma ponte futura vira outro adapter, sem mexer no Station.
2. **Modelo genérico nas tabelas, não tabelas por cliente.**
   - Uma tabela por conceito (lote no endereço, carga, ocorrência, tarefa), com duas colunas novas em cada uma: `source` (de onde veio: NERP ou ERP) e `externalId` (id no sistema de origem).
   - Com isso, o espelho do Winthor grava nas mesmas tabelas que o WMS nativo, com `upsert` por `(organizationId, source, externalId)`. Ler de novo não duplica.
   - **Não é tabela genérica de "entidades" com tudo em `Json`.** Cada conceito tem colunas tipadas, porque são filtradas, somadas e ordenadas (gatilho S3). `Json` só para o resto opaco do ERP (`sourcePayload`), que nada filtra.
3. **Ports e adapters no núcleo do WMS:**
   - entram no núcleo hexagonal porque o WMS tem invariantes de negócio (saldo, disponível, aprovação de perda), mexe em dinheiro (custo de perda) e tem mais de um adapter de verdade (nativo e espelho do ERP);
   - cumpre 3 dos critérios do "hexagonal seletivo".
4. **Espelho, não leitura ao vivo do ERP do cliente.**
   - A origem ERP é sincronizada para as tabelas do NERP pelo `erp-sync`, que já roda a cada 15 min das 6h às 22h.
   - O Station lê o NERP, nunca o Oracle do cliente.
   - Ler o Oracle a cada 30 s por pessoa na sala pesaria no banco de produção do cliente e cairia junto com ele.
   - Custo: o galpão espelhado fica até 15 min atrás do real, e o Station mostra isso ("dados do Winthor de HH:MM").
5. **Quem manda em cada galpão é a sua origem.**
   - Galpão nativo: o NERP escreve (endereçar, mover, ocorrência, tarefa).
   - Galpão espelhado: só leitura. As ações ficam desligadas, porque o NERP nunca escreve no ERP do cliente.
   - Cada adapter declara o que sabe fazer (`capabilities`), e a tela mostra só as ações disponíveis.

## Arquitetura

**NERP — `src/features/wms/`**

```
domain/           tipos do Galpão v1 e regras puras: disponível do lote, FEFO, atraso,
                  faixa de validade, divergência. Zero import de Prisma, Zod, Next ou React.
ports/
  galpao-leitura.ts    ler o galpão, a versão, as tarefas e as cargas de um galpão
  galpao-comandos.ts   endereçar, mover, ocorrência, gerar e concluir tarefa
  capacidades.ts       o que a origem do galpão permite (cada comando é uma capacidade)
adapters/
  nativo/         Prisma nas tabelas do NERP: o código de hoje (load-warehouse, put-away,
                  move-planogram-item, occurrences, delivery-loads) muda para cá, sem mudar o
                  comportamento
  espelho-erp/    leitura das mesmas tabelas com source = ERP; comandos: nenhum.
                  A gravação do espelho é do sync, não deste adapter.
application/      casos de uso: gerar separação da carga, pegar, ler QR, concluir, conferir.
                  Só falam com ports.
server/compor.ts  único lugar que escolhe o adapter pela origem do galpão (FloorPlan.source)
```

- As procedures `wms.*` ficam como adapter primário: validam a entrada, chamam o caso de uso e devolvem o resultado.
- `wms.getWarehouse` passa a devolver o Galpão v1 com `contractVersion: 1`, `source` e `capabilities`.

**Sync do espelho — `src/features/erp-sync/`**, com o que já existe:
- novos alvos no mapeamento (`TIPOS_DO_NERP`): `endereco`, `lote_endereco`, `carga`, `veiculo` e `motorista`;
- o `erp-sync` grava esses alvos com `source = ERP`.
- **Fica para uma spec própria** depois desta, porque cada Winthor é configurado de um jeito e o mapeamento precisa ser conferido no banco do cliente. Esta spec só deixa as tabelas e os ports prontos.

**Órbita — `src/features/orbita-station/`**
- **Port:**
  - `ports/fonte-do-galpao.ts` com `lerGalpao(salaId)` e `lerVersao(salaId)`;
  - devolve o Galpão v1 já validado.
- **Adapter:** `adapters/ponte-nerp.ts`, que hoje é o `src/http/nerp/wms`.
- **Contrato:**
  - o schema Zod vira `galpao-v1.ts`, com os nomes do contrato;
  - um `contractVersion` diferente de 1 vira "versão do NERP incompatível", em vez de quebrar.
- **Motor e telas:** passam a depender só dos tipos do Galpão v1, sem nomes do NERP (ex.: `planogramItemId` vira `lotId`).

## Schema

**Colunas novas (origem e id externo) em tabelas que já existem:**

| Tabela | Colunas |
| --- | --- |
| `FloorPlan` (galpão) | `source` (enum `WmsSource { NERP, ERP }`, padrão `NERP`), `erpIntegrationId String?` (a conexão do mapeamento), `sourceSyncedAt DateTime?` |
| `PlanogramItem` (lote no endereço) | `source`, `externalId String?`, `sourcePayload Json?` |
| `DeliveryLoad`, `Vehicle` | `source`, `externalId String?` |
| `StockOccurrence` | `source`, `externalId String?` |

- Índice único `(organizationId, source, externalId)` em cada uma, só onde `externalId` não é nulo (índice parcial, como o das cargas abertas). É o que deixa o espelho ser repetido sem duplicar.
- Os registros que já existem ficam `source = NERP`. Nenhum dado de produção muda de sentido.

**Tabela nova `WarehouseTask` (genérica)**

1. **Já existe algo parecido?** Procurei no schema. `CalendarNoteTask` é agenda e `PromoterRouteStop` é visita de promotor. Nenhuma tem endereço, lote, quantidade ou ligação com carga.
2. **Por que não coluna?** Cada tarefa tem ciclo de vida, responsável e tempos próprios. São várias por item de pedido, e a fila e a produtividade a consultam sozinha.
3. **Organização:** `organizationId` obrigatório.
4. **Índices:**
   - `(organizationId, floorPlanId, status)`;
   - `(organizationId, assigneeId, status)`;
   - `(deliveryLoadId)`;
   - `(lotId, status)`;
   - `(organizationId, completedAt)`;
   - único parcial `(organizationId, source, externalId)`.
5. **Volume e retenção:**
   - ~3 mil tarefas/dia numa distribuidora grande, perto de 1 milhão por ano;
   - concluídas e canceladas com mais de 13 meses podem ser apagadas;
   - a limpeza entra quando passar de 5 milhões de linhas, no cron diário que já existe (`erp-sync-deep-schedule`, 03:00), sem cron novo.
6. **Não é temporária.**

**Genérica = serve a qualquer tipo de tarefa e a qualquer origem:**

| Campo | Tipo | Para quê |
| --- | --- | --- |
| `organizationId`, `floorPlanId` | String | Empresa e galpão |
| `source`, `externalId`, `sourcePayload` | `WmsSource`, String?, Json? | Origem; no espelho, o id da tarefa no WMS do cliente |
| `type` | enum `WarehouseTaskType { SEPARACAO, CONFERENCIA, ARMAZENAGEM, REPOSICAO, CARREGAMENTO, MOVIMENTACAO, INVENTARIO }` | Todos os tipos já existem no enum, para o espelho trazer o que o WMS do cliente tiver. **O NERP nativo neste P2a só gera `SEPARACAO` e `CONFERENCIA`** |
| `status` | enum `WarehouseTaskStatus { PENDENTE, EM_ANDAMENTO, CONCLUIDA, CANCELADA }` | Situação |
| `priority` | Int | Ordem da fila |
| `deliveryLoadId`, `saleId`, `saleItemId` | String? (SetNull) | Carga, pedido e item |
| `productId` | String → `Product` | Produto |
| `lotId` | String? → `PlanogramItem` (SetNull) | Lote de onde sai ou para onde vai |
| `fromAddress`, `toAddress`, `lot` | String? | Cópia do endereço e do lote |
| `quantity`, `doneQuantity` | Decimal(14,3), Decimal(14,3)? | Pedido e feito |
| `assigneeId` | String? → `User` | Responsável; no espelho, casado pelo e-mail ou pelo código do funcionário quando der, e nulo quando não der |
| `assigneeName` | String? | Nome do responsável no sistema de origem, quando não há usuário no NERP |
| `createdById`, `createdAt`, `startedAt`, `completedAt` | | Tempos |
| `scannedAt`, `scannedAddress` | DateTime?, String? | Último QR lido: posição comprovada |
| `occurrenceId` | String? → `StockOccurrence` | Problema achado na tarefa |
| `notes` | String? | Observação |

## Regras das tarefas (adapter nativo)

**Gerar a separação da carga** (botão em Entregas)
- Para cada item de cada pedido, procura lotes em ordem FEFO (vence primeiro, sai primeiro) e pula Avarias e Vencidos.
- O disponível de cada lote é a quantidade − ocorrências abertas − separações abertas nele.
- Cria uma tarefa `SEPARACAO` por lote usado, com destino na vaga de Expedição (ou de Separação, se não houver Expedição).
- **Faltou endereço:** cria a tarefa com o que existe e mostra "falta endereçar N". Gerar de novo não duplica.
- Transação só de banco (regra 18).

**Fazer a tarefa** (tela "Minhas tarefas", no celular)
1. **Pegar:** só pega tarefa pendente e sem dono, então dois operadores não pegam a mesma.
2. **Ler o QR do endereço:** grava `scannedAt` e `scannedAddress`. QR de outro endereço avisa "endereço errado" e não conta.
3. **Concluir:**
   - move a quantidade do lote para a vaga de destino (`movePlanogramItem`), com histórico de origem, destino, lote e venda;
   - o saldo não muda, porque a venda já baixou;
   - isso fecha a divergência do P0.
4. **Separou menos:** conclui com o motivo e pode registrar a ocorrência pela tarefa. O resto vira tarefa nova, se houver outro lote.
5. **Devolver e cancelar:**
   - devolver volta a tarefa para a fila;
   - cancelar é para o gestor;
   - tirar um pedido da carga cancela as tarefas pendentes dele.

**Conferência**
- Com todas as separações concluídas, nasce a tarefa `CONFERENCIA` da carga, conferida item a item.
- Com separação gerada, "Terminar carga" exige a conferência concluída. Sem separação, segue como hoje.

**Atraso e produtividade**
- Atraso:
  - em andamento há mais de 30 min;
  - ou pendente com a carga na doca há mais de 1 h.
- Produtividade por pessoa no dia e em 7 dias: tarefas, linhas, unidades, tempo médio e diferenças.
- Tudo calculado na leitura, nas regras puras do `domain/`, sem rotina por trás e sem tabela de resumo.

**Galpão espelhado:** as tarefas vêm do WMS do cliente pelo sync. Pegar, ler QR e concluir ficam desligados (sem capacidade); a tela mostra "gerenciado no Winthor".

## Telas (NERP)

- **Minhas tarefas** (`/wms/tarefas`, celular): fila, pegar, QR, quantidade, concluir, devolver, ocorrência.
- **Entregas:** "Gerar separação" e o andamento da carga (x de y, conferência, faltas).
- **Tarefas do galpão** (`/wms/[id]/tarefas`, gestor): fila por situação e pessoa, atrasadas, produtividade.
- **Em qualquer tela do galpão:**
  - galpão espelhado mostra a origem e a última sincronização;
  - os botões de ação só aparecem com a capacidade.

## Órbita Station (spec nova no repo do Órbita, depois desta)

**Arquitetura**
- Port `fonte-do-galpao`, adapter `ponte-nerp` e contrato Galpão v1.
- O motor e as telas deixam de conhecer nomes do NERP.

**Operador real**
- **Com tarefa em andamento:** a pessoa aparece no endereço do último QR lido, com "QR lido às HH:MM". Sem QR lido, aparece na área de destino, com "posição estimada: tarefa iniciada às HH:MM".
- **Sem tarefa:** fica no posto do equipamento, marcada como ilustrativa.
- **Sem trajeto inventado:** não há GPS dentro do galpão.
- **Avatar:** é o da pessoa no Órbita, pelo mesmo `id` de usuário. O sync de login grava o usuário no NERP com o mesmo `id`: `/api/sync/nasa`, `upsert` por `id`.
- **Galpão espelhado:** tarefa com responsável sem usuário (`assigneeName` só) aparece como operador genérico com o nome.

**Na sala**
- Fila por área, com as atrasadas.
- Painel da pessoa: tarefa atual e contagem do dia.
- Contorno pulsando no endereço com separação em andamento.
- Origem do galpão no estado do dado: "dados do NERP de HH:MM" ou "dados do Winthor de HH:MM".

**Só leitura.**

## Segurança de dados

- Tudo filtrado pela `organizationId`.
- O adapter recebe a organização na construção, não como parâmetro opcional. O mesmo padrão do `LeadRepository` no overview de arquitetura do Órbita.
- **Conclusão e cancelamento:**
  - só o responsável conclui ou devolve a própria tarefa;
  - gestor (dono, administrador ou `estoque-aprovar-perda`) cancela ou reatribui.
- **Galpão espelhado:** o servidor recusa qualquer comando, mesmo que a tela seja burlada. A capacidade é conferida no caso de uso, não só no botão.
- **O que o Órbita recebe:** `userId`, primeiro nome e contagem do dia. Produtividade detalhada fica só no NERP, para o gestor.
- **ERP do cliente:** continua só lido. Credenciais seguem no `erpIntegration` do NERP e nunca vão para o Órbita.

## Custo e riscos

- **Refatoração do que já está pronto (P0 e P1):**
  - o código do WMS vai para `adapters/nativo` e `application`;
  - é a parte mais trabalhosa e a que pode quebrar o que funciona;
  - para não quebrar: mover sem mudar comportamento, e reconferir os critérios do P0 e do P1 depois.
- **Generalizar agora** se justifica porque já existe o segundo caso de verdade: a org de dev com o Winthor ligado. Sem ele, seria abstração prematura (S5).
- **O espelho do ERP:** não sai nesta spec; ela só deixa tabelas e ports prontos. Risco: as colunas `source`/`externalId` ficarem sem uso até a spec do espelho, que deve vir logo depois.

## Fora do P2a (decidido)

- Gravação do espelho do Winthor (novos alvos do mapeamento e sync): spec própria, logo depois.
- Armazenagem do recebimento e reposição no adapter nativo. O enum já aceita os tipos.
- Volume, paletes e sequência de carregamento: P2b.
- Reserva de estoque: P2c.

## Critérios de aceite

- [ ] **CA-1:** (parcial: galpão, endereçar acima do saldo, ocorrências, cargas e Station conferidos depois da mudança; não refiz todos os casos do P0 e do P1) depois da mudança para ports e adapters, os critérios do P0 e do P1 continuam passando sem mudança de comportamento.
- [x] **CA-2:** `wms.getWarehouse` devolve `contractVersion: 1`, `source: "NERP"` e as capacidades; o Órbita desenha o galpão só com os tipos do Galpão v1.
- [x] **CA-3:** galpão marcado como `source = ERP` (dados de teste gravados à mão) → o Station desenha igual, mostra "dados do ERP de HH:MM" e todas as ações do WMS ficam desligadas no NERP; chamar a rota de comando direto é recusado.
- [x] **CA-4:** gravar o mesmo lote espelhado duas vezes (mesmo `externalId`) → uma linha só.
- [x] **CA-5:** carga com 3 pedidos e 14 itens → separação gerada por lote em ordem de validade, sem Avarias e Vencidos; falta de endereço avisada; gerar de novo não duplica.
- [x] **CA-6:** dois operadores pegam a mesma tarefa → só um fica com ela.
- [x] **CA-7:** QR de outro endereço → "endereço errado".
- [x] **CA-8:** concluir a separação → lote diminui, vaga de expedição recebe, histórico com origem, destino e lote, saldo igual; a divergência do produto diminui na mesma quantidade.
- [x] **CA-9:** com separação gerada, "Terminar carga" só passa depois da conferência.
- [x] **CA-10:** no Órbita, operador com tarefa em andamento aparece no endereço do último QR; sem tarefa, fica ilustrativo.
- [x] **CA-11:** usuário de outra empresa não lê nem conclui tarefa passando o id.

## Pendencias

- [x] Revisão desta spec (aprovada em 2026-11-04).
- [x] Migration `20261104180000_wms_origem_e_tarefas` aplicada no banco de dev.
- [x] Spec do Órbita: `specs/orbita-station/0137-orbita-station-fonte-do-galpao-e-operador-real.md`.
- [ ] Juntar numa consulta só a versão do galpão se ela ficar lenta em produção (em dev chegou a 8 s com o Mac carregado).
- [ ] Dados de teste: `scripts/seed-wms-tarefas.ts` (pedido confirmado com produtos endereçados, na carga da doca).
- [ ] Spec do espelho do ERP (Winthor): alvos novos do mapeamento e gravação no sync.

## Changelog

- 2026-11-04: spec criada a partir do P2 da auditoria (dividido em P2a, P2b e P2c).
- 2026-11-04: telas conferidas no navegador: "Gerar separação" e o andamento em Entregas; em "Minhas tarefas", pegar, QR errado e certo, separar menos com motivo obrigatório, concluir e devolver à fila; o QR da etiqueta (link do endereço) contando como leitura; e "Tarefas do galpão" com a fila e a produtividade. Ajuste: a tarefa que está com a pessoa fica no topo de "Minhas tarefas".
- 2026-11-04: implementado. Mudanças em relação ao texto acima:
  - **Sem camada `application/`:** com um adapter de escrita só (o nativo), os casos de uso das tarefas ficam em `adapters/nativo/tarefas-comandos.ts`, e as regras puras (FEFO, atraso) em `domain/`. Uma camada a mais seria cerimônia (D3 do overview de arquitetura). Volta quando houver um segundo adapter de escrita.
  - **Capacidades em `domain/capacidades.ts`**, não em `ports/`: o domínio usa e não pode importar porta.
  - **Sem `erpIntegrationId` no galpão:** a `ErpConnection` é uma por organização, então a conexão do espelho é a da organização.
  - **Expedição não conta como endereçado:** a mercadoria na área de Expedição já foi vendida e separada, então não entra na soma "endereçado" (divergência e "endereçar acima do saldo"). Quando a carga sai, a mercadoria separada deixa a vaga de expedição (`baixarExpedicaoDaCarga`). Sem isso, a separação não reduzia a divergência (CA-8 falhou no primeiro teste).
  - **Estrutura e cargas continuam como rotas finas** com a trava da capacidade da origem (`compor.ts`); endereçar, ocorrências e tarefas passam pelo adapter.
- 2026-11-04: ajuste pedido na revisão: modelo genérico nas tabelas (`source`, `externalId`), ports e adapters no núcleo do WMS e no Órbita, e o NERP como ponte para que o Station seja um só para todos os clientes.
