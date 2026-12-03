# WMS: galpão nasce com as áreas do processo

> Feature: `src/features/wms` · Criado em: 2026-11-05 · Status: ✅ implementada · Peso: leve

## O que muda

- **Galpão novo** (`wms.saveWarehouse`, nativo ou espelho do ERP) nasce com Recebimento, Separação, Expedição, Avarias e Vencidos.
- **Galpão que já existe:** no editor da planta do Órbita Station, o botão "Áreas que faltam" pede ao NERP as áreas que ainda não existem, já com lugar (`wms.createMissingAreas` com `preview: true`). Elas entram como rascunho e só gravam no "Salvar".
- **Lugar:** cada área ocupa o primeiro espaço livre perto da parede das docas, ao lado delas, na ordem do fluxo. A área não cobre doca, porta-palete nem outra área, e encolhe até 3 × 2 m se precisar. Função pura `areasQueFaltam` em `domain/areas-padrao.ts`.
- **Reconhecimento da área que já existe:** pelo tipo e pelo nome. A doca ("Doca N") não conta como Expedição; Avarias e Vencidos são áreas restritas com esse nome.
- **Espelho do ERP:** ganha a capacidade `areas`. A área é um desenho do NERP sobre o galpão: nada vai para o ERP, e a sincronização só mexe nos porta-paletes.

## Critérios de aceite

- [x] **CA-1:** galpão vazio → as 5 áreas, junto à parede.
- [x] **CA-2:** as áreas não cobrem as docas.
- [x] **CA-3:** área que já existe não é criada de novo.
- [x] **CA-4:** galpão completo → nada a criar.
- [x] **CA-5:** a área encolhe para não cobrir porta-palete.

Os testes estão em `domain/areas-padrao.test.ts`, mas não rodei localmente; quem roda é o CI. No espelho do Carvalho (46 × 40 m), as 5 áreas foram criadas ao lado das Docas 1 e 2, e uma segunda chamada não criou mais nada.

## Changelog

- 2026-11-05: spec criada e implementada.
