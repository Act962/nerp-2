# Loja 3D (catálogo online) — entrega 1: cliente comprando

- **Status:** em implementação (2026-11-10)
- **Peso:** completa
- **Plano completo (6 entregas):** decisões D-1 a D-4 abaixo; entregas 2 a 6 ganham spec própria.

## 1. Problema

O catálogo online é uma lista. A empresa quer que o cliente "entre na loja" pelo celular: ande pelos corredores, veja o produto na gôndola com o preço e compre, como numa loja física, sem sair do catálogo.

## 2. Decisões

- **D-1:** o salão vem do **mapa da loja** (`/lojas/[id]/mapa`: gôndolas, ilhas, checkouts, setores) e do **planograma** (qual produto em qual prateleira). Os fundos (separação, conferência, expedição) virão do WMS da mesma loja, na entrega 5.
- **D-2:** o cliente **entra sem login**. Avatar e carrinho ficam no aparelho; o login do catálogo é pedido ao finalizar a compra (checkout que já existe).
- **D-3:** gôndola **sem planograma** mostra produtos do catálogo por categoria, na ordem, até a empresa montar o planograma: a loja nunca abre vazia. Produto que já está num planograma não se repete.
- **D-4:** motor próprio e enxuto (`features/store-3d/engine`) que reaproveita os módulos do Station (personagem, câmera, materiais, gôndola, checkout, carrinho). Não carrega o `StationEngine` inteiro: pesaria no celular do cliente.
- **D-5:** uma coluna, `CatalogSettings.store3dStoreId`: a loja cujo mapa vira a Loja 3D. Nula = desligada (sem botão no catálogo).

## 3. Requisitos

- **RF-1:** botão "Loja 3D" no cabeçalho do catálogo quando a Loja 3D está ligada; rota `/catalogo/{slug}/loja-3d`, tela cheia, feita para celular.
- **RF-2:** câmera em 3ª pessoa por padrão (1ª pessoa como opção); o avatar empurra um carrinho de supermercado, com as duas mãos na manopla.
- **RF-3:** "Personalize seu puppet": o estúdio de avatar do Station, com o visual guardado no aparelho.
- **RF-4:** joystick neon na tela (anel ciano, botão azul, setas); no computador, setas/WASD.
- **RF-5:** passo a passo na primeira entrada (andar, tocar no produto, carrinho, mapa).
- **RF-6:** cada prateleira mostra **1 unidade** de cada produto: a **foto recortada, sem o fundo**, em pé na prateleira (não colada numa caixa), com a etiqueta de preço embaixo. Foto que não abre vira uma etiqueta em pé com o nome.
- **RF-7:** produto esgotado fica vermelho e bloqueado (não entra no carrinho). Só volta com estoque real (movimentação de estoque): não há botão de desbloquear.
- **RF-8:** produto com oferta (preço promocional na janela) tem estrela 3D girando.
- **RF-9:** placas dos setores penduradas no teto.
- **RF-10:** um checkout por caixa cadastrado, com luz verde (caixa aberto) ou vermelha (fechado).
- **RF-11:** minimapa; ao tocar, mapa ampliado com "Estou aqui"; tocar num ponto leva o avatar até lá.
- **RF-12:** tocar no produto abre: preço, validade, informações, "Colocar no carrinho" e "Finalizar compra" (vai ao carrinho do catálogo).
- **RF-13:** botão do carrinho mostra o cupom (estilo da pré-visualização de cupons) com os itens.
- **RF-14:** o cliente vê só a loja: nada de galpão, salas ou objetos do Station.
- **RF-15:** operadores simulados com puppet: um caixa atrás de cada checkout aberto (acena de vez em quando) e repositores em algumas gôndolas, com o crachá da função. Usam o mesmo modelo de pessoa do visitante (não baixam mais nada).
- **RF-16:** parado perto de uma prateleira, a câmera enquadra a prateleira inteira na tela e o puppet some; mexer no joystick (ou arrastar a tela) volta à câmera normal. O foco só volta depois de o avatar andar de novo.
- **RF-17:** botão de busca abre a barra do cabeçalho do catálogo (cor do tema, nome, sacola e "O que você procura?"); tocar no produto achado leva o avatar até a prateleira dele e abre o produto ao chegar.

## 4. Segurança

- A rota e a procedure `catalog.store3d` são públicas e **somente leitura**.
- Só sai dado de vitrine: produto com `showInCatalog`, preço só com `showPrices`, "esgotado" só com `showStock` (sem `showStock`, nada fica vermelho), validade só como data. Nunca custo, estoque em número, fornecedor, negociação ou dado de trade.
- A loja escolhida tem de ser da organização do catálogo; organização sem `verifiedAt` ou catálogo inativo devolve NOT_FOUND.
- O avatar do visitante não vai ao servidor.

## 5. Critérios de aceite

- **CA-1:** catálogo com Loja 3D ligada mostra o botão; desligada, não mostra e a rota responde "Loja 3D indisponível".
- **CA-2:** `catalog.store3d` sem login devolve a planta e os produtos sem custo nem estoque em número.
- **CA-3:** produto com estoque 0 e `showStock` vem esgotado e não entra no carrinho pela loja.
- **CA-4:** "Colocar no carrinho" na loja aparece no carrinho do catálogo.
- **CA-5:** loja de outra organização em `store3dStoreId` não é servida.
- **CA-6:** o checkout de caixa aberto tem luz verde; fechado, vermelha.

## Changelog

- 2026-11-10: spec criada.
- 2026-11-10: produto como foto recortada em pé (RF-6) e as duas mãos do avatar na manopla do carrinho (RF-2).
- 2026-11-10: operadores simulados (RF-15), foco na prateleira (RF-16) e busca de produto (RF-17).
