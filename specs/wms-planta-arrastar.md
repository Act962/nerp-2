# WMS: planta do galpão com arrastar

- **Status:** em implementação (2026-11-09)
- **Peso:** leve
- **Origem:** pedido do dev. Organizar o galpão hoje exige o "Desenhar planta" (`/lojas/[id]/mapa`), o editor completo da planta da loja, pesado para só reposicionar peças.

## Problema

Quem arruma o galpão quer mudar de lugar porta-paletes e áreas do processo (recebimento, separação, expedição, avarias, vencidos, docas) vendo a planta de cima, sem aprender o editor da loja.

## Decisões

- **D-1:** o quadro "Planta do galpão" fica na página do galpão (`/wms/[warehouseId]`), junto das "Áreas do processo". É uma vista de cima, em SVG, com arrastar, giro de 90° e encaixe a cada 0,5 m. Não desenha peça nova nem muda tamanho: isso continua no "Desenhar planta".
- **D-2:** no **espelho do ERP**, só as áreas se movem. Os porta-paletes ficam travados na planta, porque a sincronização com o ERP recalcula a posição deles e desfaria a mudança. No galpão do próprio NERP, tudo se move.
- **D-3:** as áreas gravam por `wms.saveAreas`, que já existe (confere dono, versão e refaz as vagas de chão). Os porta-paletes gravam pela rota nova `wms.moveRacks`, com a capacidade `estrutura`.
- **D-4:** porta-palete com vagas de chão (`floorArea`) não se arrasta sozinho: ele é a própria área e acompanha a área.

## Requisitos

- **RF-1:** a planta mostra o galpão na medida (largura × comprimento), os porta-paletes, as áreas com nome e as docas.
- **RF-2:** arrastar move a peça; o botão de girar vira 90°; a posição encaixa a cada 0,5 m e não sai do galpão.
- **RF-3:** peça que fica por cima de outra fica vermelha, e o Salvar avisa (não bloqueia: corredor estreito é escolha de quem arruma).
- **RF-4:** "Salvar" grava tudo de uma vez; "Desfazer" volta ao que está gravado.

## Segurança

- `wms.moveRacks` filtra porta-palete por `organizationId` e pelo galpão informado; id de outra empresa ou de outro galpão é recusado. Espelho do ERP recebe FORBIDDEN (capacidade `estrutura`).
- Só posição e giro mudam; largura e profundidade gravadas são mantidas.

## Critérios de aceite

- **CA-1:** arrastar um porta-palete no galpão do NERP e salvar: o 3D do Station mostra o novo lugar.
- **CA-2:** no espelho do ERP, porta-palete não arrasta; área arrasta e grava.
- **CA-3:** `wms.moveRacks` com porta-palete de outra empresa devolve NOT_FOUND; no espelho, FORBIDDEN.

## Dívida assumida

- Mover porta-palete não confere versão: duas pessoas mexendo no mesmo porta-palete ao mesmo tempo, vale o último a salvar. As áreas conferem (já era assim).

## Changelog

- 2026-11-09: spec criada.
