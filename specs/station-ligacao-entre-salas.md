# Station: ligação entre salas

- **Status:** em implementação (2026-11-09)
- **Peso:** leve
- **Origem:** pedido do dev. Simular um ambiente único: duas salas (ou uma sala e o galpão) encostadas viram um espaço só, com uma parede e uma porta entre elas.

## Decisões

- **D-1:** a ligação nasce da planta livre: duas salas cobertas que encostam parede com parede ficam ligadas. Não há campo novo na configuração nem migration; afastar desliga.
- **D-2:** o trecho encostado vira uma parede só (a de uma das salas; a outra não desenha ali) com uma porta no meio. Trecho com menos de 4 m fica parede única, sem porta.
- **D-3:** porta que já existia dentro do trecho encostado vale como ligação: não ganha outra.
- **D-4:** no editor, ao arrastar, a sala gruda na parede vizinha a até 1 m; o trecho encostado fica verde e a porta de ligação aparece na planta.
- **D-5:** só planta livre. Nas fileiras as salas nunca encostam.

## Requisitos

- **RF-1:** dá para andar de uma sala para a outra pela porta de ligação, sem sair pelo pátio.
- **RF-2:** sala trancada continua trancada: quem não tem acesso esbarra na porta de ligação (a trava é do chão da sala).
- **RF-3:** a parede alta e o teto das vistas do avatar seguem a mesma parede única e a mesma porta.
- **RF-4:** o galpão não abre doca na parede encostada em outra sala.

## Critérios de aceite

- **CA-1:** Portal encostado no galpão: uma parede só entre os dois, porta no meio do trecho, e o avatar passa de um para o outro.
- **CA-2:** porta de ligação não aparece como "porta bloqueada" na checagem da planta.
- **CA-3:** afastar as salas volta cada uma com a sua parede inteira.

## Changelog

- 2026-11-09: spec criada.
