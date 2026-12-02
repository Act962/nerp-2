# WMS — gravar áreas da planta do galpão pedidas pelo Órbita Station

> Par da spec 0138 do Órbita (`specs/orbita-station/0138-orbita-station-editar-planta-do-galpao.md`).
> Feature: `src/features/wms` (porta de comandos) + `src/app/router/wms`
> Criado em: 2026-11-04 · Status: 📋 aguardando revisão (código depois do ok)

## Situação atual

- As áreas do galpão são `MapObject` do `FloorPlan` com `purpose = WMS`. Só se editam no editor de planta (`map-object/bulk-upsert`), com login no NERP.
- A chave S2S do Órbita só lê o galpão (`wms.listWarehouses`, `wms.getWarehouse`, `wms.getWarehouseVersion`).

## O que muda

- **Procedure nova `wms.saveAreas`** (S2S, escopo `stocks:rw`). Vai pela porta `ports/galpao-comandos.ts`, comando `salvarAreas`, com a capacidade `estrutura`. Galpão ERP é recusado com FORBIDDEN.
- **Entrada:** `floorPlanId`, `actorUserId` e a lista de mudanças. Cada mudança é uma de três:
  - **`create`:** tipo, nome e geometria RECT.
  - **`update`:** id, `expectedUpdatedAt`, tipo, nome e geometria.
  - **`delete`:** id e `expectedUpdatedAt`.
- **Tipos aceitos:** `ENTRANCE`, `SECTOR`, `EXIT`, `DEPOSIT`, `RESTRICTED_AREA`, `AISLE`. Outro tipo, ou id de porta-palete, é recusado.
- **Conferências por área:**
  - a área é da planta e da empresa da chave;
  - `updatedAt` igual ao esperado; senão, conflito daquela área;
  - geometria dentro do galpão;
  - apagar: área sem lote (`PlanogramItem` nas vagas da área);
  - diminuir: não corta vaga ocupada.
- **Saída:** por mudança, `ok` com o id novo e o `updatedAt`, `conflict` ou `refused` com o motivo. As que passam são gravadas numa transação só de escrita (regra 18). A versão do galpão muda, e o Órbita relê sozinho.
- **Quem editou:**
  - `actorUserId` precisa ser membro da organização, senão a chamada é recusada;
  - fica em `lastEditedById`;
  - a camada é a de áreas da planta; sem camada, a do primeiro `MapLayer` da planta.

## Vagas de chão acompanham o tamanho

- Área com vagas de chão (Recebimento, Separação, Expedição, Avarias, Vencidos) que muda de tamanho tem as vagas refeitas na mesma gravação, pela mesma conta do "Criar vagas": colunas de 1,3 m × linhas de 1,2 m, até 60.
- **Aumentou:** vagas novas no fim da sequência (os endereços que já existem não mudam).
- **Diminuiu:** saem as últimas vagas, só se estiverem vazias e sem tarefa aberta. Senão a área inteira é recusada com quantas vagas ela precisa manter.
- A resposta traz `slots: { before, after }`, e o Órbita avisa "Recebimento: 42 → 30 vagas".
- A tela do galpão mostra a área como grade de vagas no chão, igual ao Órbita, e não como porta-palete.
- Fora daqui: o editor "Desenhar planta" do NERP ainda não refaz as vagas ao mudar o tamanho.

## Schema

Nada novo.

## Critérios de aceite

- [ ] **CA-1:** update com `expectedUpdatedAt` certo grava; o editor de planta do NERP mostra a área no lugar novo.
- [ ] **CA-2:** update com `expectedUpdatedAt` velho → `conflict`, nada gravado naquela área.
- [ ] **CA-3:** delete de área com lote → `refused` com "a área tem N lote(s)".
- [ ] **CA-4:** id de área de outra organização → `refused` (não encontrado), sem revelar a área.
- [ ] **CA-5:** galpão `source = ERP` → FORBIDDEN.
- [ ] **CA-6:** `actorUserId` de fora da organização → recusado.
- [x] **CA-7:** diminuir o Recebimento de 8 × 7 para 8 × 6 m → 42 → 30 vagas.
- [x] **CA-8:** diminuir para 1,5 × 1,5 m com palete na vaga 2 → recusado com a mensagem de quantas vagas manter.
- [x] **CA-9:** usuário com outro id mas mesmo e-mail e membro da empresa → aceito (empresa ligada sem sync de login).

## Changelog

- 2026-11-04: spec criada.
- 2026-11-04: implementada. Quem editou é reconhecido pelo id ou pelo e-mail (bancos sem sync de login têm ids diferentes). Lado mínimo de 0,3 m (faixas de doca antigas). Vagas de chão refeitas pelo tamanho da área; área aparece como grade de vagas na tela do galpão.
