# Station do NERP: a empresa em 3D, no lado do produto

> O NERP ganha o seu Station: um mundo 3D da empresa com o galpão, o pátio e as pessoas, lendo o banco do próprio NERP.
> O Station do Órbita fica com clientes e equipe (tracking, workspace, chat, agenda, financeiro, comercial, produção).
> Feature: `src/features/station` + `src/app/router/station` + `src/app/(station)/station`
> Criado em: 2026-11-07 · Atualizado em: 2026-11-07
> Status: 📋 Em revisão · Peso: completa

---

## 1. Por que

Hoje o galpão 3D mora no Órbita Station e lê o NERP pela ponte entre os sistemas (`wms.getWarehouse` por S2S):
- a ponte pergunta a versão a cada 30 s e lê tudo a cada 10 min;
- cada mudança mexe em dois repositórios e no contrato Galpão v1.

O dono do dado de produto é o NERP. Morando aqui, o 3D lê o banco direto, e uma mudança mexe em um repositório só.

O galpão é a primeira sala. Esta spec cobre a **base** (motor, salas, decoração, avatar, presença, portal, editor). O galpão em si está em [`station-galpao.md`](./station-galpao.md).

## 2. O que reaproveita

- **Do Órbita Station** (`nasaex-wey/src/features/orbita-station`), copiado e enxuto. Cada arquivo leva no topo a origem:
  - **Motor:** `engine/station-engine.ts`, `build-structure`, `materials`, `primitives`, `finish`, `footprint`, `model-library`, `particles`, `portal`, `first-person`, `thumbnail-stage`, `object-preview`.
  - **Layout:** `layout/station-layout`, `path-finding`, `free-plan`, `plan-check`, `room-kinds`, `station-templates`.
  - **Decoração:** `decor-layer`, `room-pieces`, `trade-decor` (oficina, depósito, mercado), `decor-catalog`, `decor-placement`, `default-furniture`, `room-furniture`, `furniture-items`.
  - **Avatar:** `character`, `studio-preview`, `avatar-studio`, `avatar-look`, `people-models`, `studio-preferences`, `emotes`.
  - **Presença ao vivo:** `realtime/station-presence.ts` e `colleague-name-labels`.
  - **Interface:** view, `station-game.css`, `game-ui`, `game-icons`, painéis, editor da estação, joystick e store Zustand.
  - **Modelos 3D:** `public/orbita-station/models/` (pessoas, veículos e móveis, cerca de 11 MB, com `CREDITS.txt`) → `apps/web/public/station/models/`.
- **Do NERP:**
  - `GalpaoV1` e `comporGalpao` (`features/wms`);
  - permissões (`lib/permissions.ts`), `requirePermission`;
  - `Collaborator` e `Member`;
  - `lib/realtime` (Pusher, que não é usado para a presença);
  - `crossLoginPlugin`.

Não vem do Órbita: as salas de chat, terminal, agenda, reunião, financeiro, workspace, comercial, vendedores externos e **produção**, porque o dado delas é do Órbita.

## 3. Requisitos

| ID | Requisito |
| --- | --- |
| RF-1 | **Página `/station`** em tela cheia, com a permissão nova `station` (página e grupo em `lib/permissions.ts`), item no menu e exceção `startsWith("/station")` no `middleware.ts`. Owner e admin entram sempre. Sem a permissão, aparece uma mensagem de "sem acesso", como no Órbita. |
| RF-2 | **Estação por empresa** (`Station`, uma por org), criada na primeira leitura com o template padrão. A gravação usa controle de versão: quem grava com versão velha recebe CONFLICT. |
| RF-3 | **Salas do NERP:** galpão (ligado a um `FloorPlan` com `purpose=WMS`), banheiros, copa, administrativo e portal (a sala de chegada, com o link do Órbita Station). Os templates são "Galpão" e "Galpão + escritório". O motor desenha **um galpão por estação** nesta versão: vários galpões ficam para depois. Sem galpão no WMS, o editor mostra "Criar galpão no WMS". |
| RF-4 | **Decoração:** catálogo, colocar, mover, girar, tirar e funções do móvel (posto de trabalho, operador de equipamento, estoquista). A colocação é idempotente por `requestKey`. A função pode apontar para um **membro** (`roleUserId`) **ou** um **colaborador** (`roleCollaboratorId`) da mesma empresa. |
| RF-5 | **Avatar:** o estúdio grava a aparência no `Member` da empresa (`stationAvatar`). Colaborador sem login ganha aparência pelo gestor, no cadastro do colaborador (`Collaborator.stationAvatar`); sem aparência, usa a padrão gerada pelo nome. |
| RF-6 | **Presença ao vivo** por LiveKit, na sala `nerp:{organizationId}`, com token de 15 min e `role: audience` (só dados, sem voz ou vídeo). As mensagens são as mesmas do Órbita: pos, hello, away, look, ask, emote, items, spark e station. Sem `LIVEKIT_*`, o Station abre sem os colegas. |
| RF-7 | **Portal** leva ao Station do Órbita já logado, e o do Órbita traz para cá. O login entre os dois aceita `returnTo` com caminho interno (começa com `/`, sem `//` e sem esquema); qualquer outro valor cai em `/`. |
| RF-8 | **Peso:** Three.js, LiveKit e os modelos só carregam em `/station` (import dinâmico, `ssr: false`). O resto do NERP não muda de tamanho. |
| RF-9 | **Modelo genérico:** nenhuma condição por empresa ou galpão no código. Tudo vem da configuração da estação e dos dados do NERP. |

## 4. Dados (migration, só com o ok do dev)

O desenho é o mesmo das tabelas aprovadas no Órbita (`orbita_stations` e `orbita_station_items`):

- **`Station` (`stations`):** `organizationId @unique`, `templateKey`, `roomNames Json?`, `rooms Json?`, `version`, `furnitureAsItems`, datas.
  - `rooms` é configuração livre da empresa, validada com Zod, e não é filtrada nem somada.
  - Apaga em cascata com a empresa.
- **`StationItem` (`station_items`):** `organizationId`, `stationId`, `itemKey`, `requestKey`, `x`, `z`, `quarterTurns`, `role?`, `roleUserId?`, `roleCollaboratorId?`, `createdById`, `updatedById`, `version`, datas.
  - `@@unique([organizationId, requestKey])`, `@@index([stationId])`, `@@index([stationId, role])`.
  - Apaga em cascata com a estação.
  - Ao apagar o membro ou o colaborador, o campo fica nulo (SetNull).
  - Volume: dezenas a centenas de itens por empresa.
- **`Member.stationAvatar Json?`** e **`Collaborator.stationAvatar Json?`**: aparência, payload opaco validado com Zod.
- **`Collaborator.userId String?`**, único por empresa. Liga o colaborador ao login para ele pontuar (spec 0144 do Órbita).

O SQL fica em `prisma/migrations/20261107120000_station/migration.sql`. Depois de aplicar, rodar `prisma generate` e subir o `SCHEMA_VERSION` em `src/lib/db.ts`.

## 5. Procedures (`app/router/station/`)

Todas exigem sessão e empresa ativa, filtram por `organizationId: context.org.id` e conferem que cada id do input é da empresa. **Nenhuma entra em `s2s-scopes.ts`.**

| Procedure | Permissão | O que faz |
| --- | --- | --- |
| `getStation` | `station` | Lê ou cria a estação e devolve avatar, nome da empresa, galpões, `canEdit` |
| `updateStation` | owner/admin | Grava template, nomes e salas, com versão |
| `getEditorOptions` | owner/admin | Galpões, membros e colaboradores para o editor |
| `getJoinToken` | `station` | Token do LiveKit (nulo sem configuração) |
| `items.list` | `station` | Itens da decoração |
| `items.place` / `move` / `pickUp` / `setRole` / `placeDefaults` | owner/admin | Decoração |
| `avatar.save` | `station` | Grava a aparência do próprio membro |
| `collaboratorAvatar.save` | `colaboradores` | Grava a aparência de um colaborador da empresa |

## 6. Segurança de dados

- Usuário de outra empresa não lê nem grava estação, item ou avatar passando um id: todo `where` leva `organizationId`.
- O token do LiveKit sai só para membro da empresa, com a sala da empresa dele. Ninguém entra na sala de outra empresa.
- Colaborador sem login nunca acessa o Station, só aparece nele.
- Pela presença trafegam só o primeiro nome, a aparência e a posição. Nada de telefone ou e-mail.
- O `returnTo` do login só aceita caminho interno: sem redirecionamento para fora.

## 7. Critérios de aceite

- [ ] **CA-1:** membro com a permissão `station` abre `/station` e vê a estação da empresa; sem a permissão, vê "sem acesso".
- [ ] **CA-2:** um membro de outra empresa que chama `items.move` com um id daqui recebe NOT_FOUND.
- [ ] **CA-3:** dois membros na estação se veem andar (com `LIVEKIT_*` configurado); sem `LIVEKIT_*`, a estação abre sozinha, sem erro.
- [ ] **CA-4:** colocar o mesmo item duas vezes com o mesmo `requestKey` cria um item só.
- [ ] **CA-5:** a função "estoquista" de um móvel aponta para um colaborador, e ele aparece no posto com o nome dele.
- [ ] **CA-6:** o portal leva ao Station do Órbita logado, e `returnTo=https://fora.com` cai em `/`.
- [ ] **CA-7:** as outras páginas do NERP não carregam Three.js (conferido no bundle da rota).

## 8. Dívida assumida

- O motor, a decoração, o avatar e a presença (cerca de 13 mil linhas) ficam duplicados entre o NERP e o Órbita: correção no motor vira duas.
- Mitigação:
  - mesma versão de `three` (0.180.0);
  - origem anotada em cada arquivo copiado;
  - extrair um pacote compartilhado quando as duas cópias começarem a divergir de forma cara.

## 9. Fora desta spec

- Galpão, pátio, pontos e meta: [`station-galpao.md`](./station-galpao.md).
- Outras salas de produto (recebimento, frota, estoque da loja): cada uma numa spec, com o seu dado do NERP.
- Produção: continua no Órbita (o dado é o workspace).

## Changelog

- 2026-11-07: spec criada.
- 2026-11-07: implementação da base.
  - Migration `20261107120000_station` aplicada no banco de desenvolvimento.
  - O motor é a cópia fiel do Órbita, inclusive o desenho das salas de chat e de produção. Essas salas não aparecem no NERP (`inNerp: false`) para a cópia não divergir.
  - Pontos, ranking e o efeito de moedas ficaram para a etapa de pontos ([`station-galpao.md`](./station-galpao.md), RF-7).
  - O "O que pede atenção" saiu da tela, porque lia dados do Órbita.
  - A aparência do colaborador tem a procedure (`avatar.saveCollaborator`), mas a tela no cadastro do colaborador ainda falta.
  - O `returnTo` do login entre os apps (RF-7) ainda falta.
