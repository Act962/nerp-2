# WMS — pátio das docas pelo Órbita Station

> Encostar e liberar veículo na doca sem passar pela tela de Entregas, a partir da sala do galpão no Órbita.
> Feature: `src/features/wms` · Criado em: 2026-11-04 · Status: 🚧 implementando · Peso: leve
> Par no Órbita: spec `0140-orbita-station-docas` (repo nasaex-wey).

## Problema

Para um caminhão aparecer na doca do Station hoje são 4 passos em 3 telas: desenhar a doca na planta, abrir carga em Entregas, escolher veículo, motorista e doca. O gestor só quer dizer "este caminhão, com este motorista, está na doca 2".

## O que muda

- **Permissão nova `patio`:** encostar e liberar veículo na doca. Vale nos dois tipos de galpão. No espelho do ERP o pátio é do NERP (o ERP do cliente não tem), e nada é escrito no ERP. Pedidos na carga continuam em `cargas`, que o espelho não tem.
- **`wms.dockBoard`** (leitura, chave S2S `stocks:rw`): docas do galpão, o veículo de cada doca ocupada, veículos livres e motoristas ativos. Do motorista vai só nome e sobrenome abreviado ("Josué N.") e o vínculo.
- **`wms.dockVehicle`** (escrita, chave S2S `stocks:rw`): doca pelo número, veículo existente ou novo (placa e tipo), motorista existente, novo (nome e vínculo) ou nenhum. Cria a carga na doca, como o "Abrir carga" de Entregas.
  - **Doca que não existe na planta é criada** ("Doca N", área de saída) na parede da frente do galpão. O Station manda quantas docas a sala tem.
  - **Placa que já existe** é o mesmo veículo (não duplica).
- **`wms.releaseDock`:** carga sem pedido → cancelada (o veículo saiu sem levar nada). Carga com pedido é recusada: a saída dá baixa no estoque e passa pela conferência, em Entregas.
- **Quem fez:** membro da empresa pelo id ou e-mail vindo do Órbita, como em `wms.saveAreas`. A conferência passa a ser um helper só (`membroPeloOrbita`), usado pelos dois.

## Segurança de dados

- Tudo escopado pela organização da chave; doca, veículo, motorista e carga de outra empresa → não encontrado.
- O Órbita não recebe telefone nem documento do motorista.
- Uma carga aberta por doca e por veículo (trava que já existe).

## Critérios de aceite

- [ ] **CA-1:** doca livre + veículo + motorista → carga aberta e o caminhão aparece no galpão (Galpão v1, `loads`).
- [ ] **CA-2:** "Doca 3" sem área na planta → área criada e usada.
- [ ] **CA-3:** placa nova que já existe → reusa o veículo.
- [ ] **CA-4:** doca ocupada ou veículo em outra doca → recusa com mensagem.
- [ ] **CA-5:** liberar carga sem pedido → cancelada; com pedido → recusada, com a mensagem de ir a Entregas.
- [ ] **CA-6:** galpão espelhado do ERP aceita o pátio e continua recusando pedido na carga.

## Changelog

- 2026-11-04: spec criada a pedido ("só associar um caminhão ou van a um motorista e uma doca").
- 2026-11-04: liberar com pedido passou a ser recusado (marcar "saiu" sem a baixa de estoque de Entregas deixaria o estoque errado).
