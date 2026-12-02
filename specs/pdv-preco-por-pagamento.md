# PDV — preço por forma de pagamento

Branch: `feature/W-pdv-preco-por-pagamento-20261202`

## Problema

Açougues e mercados trabalham com três preços por produto: a prazo (crédito),
PIX/débito e espécie (dinheiro). Primeiro cliente: AKI CARNES. O NERP já tinha
tabelas de preço com preço fixo por produto, mas a tabela só vinha do cliente
ou da padrão da org — a forma de pagamento não mudava nada.

## Decisão

- `PriceList.paymentMethods PaymentMethod[]`: as formas que puxam a tabela.
  Uma forma pertence a no máximo uma tabela da org; gravar numa tira das outras.
- Regra única em `features/precos/server/sale-price-list.ts`, usada pelo
  `precos.resolveMany` (o que o PDV mostra) e pelo `sales.create` (o que grava):
  1. tabela escolhida à mão; 2. tabela do cliente; 3. tabela da forma de
  pagamento; 4. padrão da org.
- Só vale com UMA forma de pagamento. Pagamento misto fica no preço normal —
  senão R$ 1 no PIX dava desconto no carrinho inteiro.
- No PDV, o carrinho é re-precificado enquanto o diálogo de pagamento está
  aberto em forma única; "Confirmar" fica travado até o preço novo chegar.
- Correção junto: a faixa de `minQuantity` 1 não alcançava quantidade
  fracionada (0,8 kg virava 0 e caía no preço de cadastro).
- Correção junto: a busca do PDV (`products/search-pdv`) não filtrava
  produto inativo — desativar não tirava o item da grade do caixa.
- Correção junto: a loja online mostrava produto de quilo como unidade.
  Card e ficha ganham "/kg" no preço; ficha, carrinho, orçamento no
  WhatsApp e acompanhamento do pedido dizem a quantidade em kg
  (`features/storefront/lib/unidade.ts`).
- Meio quilo na loja: produto por peso anda de 0,5 em 0,5 kg na ficha e no
  carrinho. Os checkouts aceitam fração e conferem no servidor pela unidade
  cadastrada (produto por unidade continua inteiro). Total da linha fecha em
  centavos. Stripe e Asaas só cobram quantidade inteira: a linha fracionada
  vai como 1 × total, com o peso no nome/descrição.

## Rejeitado

- Percentual de desconto por forma de pagamento: a tabela da AKI tem valores
  fechados por corte (R$ 13,78, R$ 21,20), que um percentual não reproduz.

## Critérios de aceite

- CA-1: tabela "PIX/Débito" com PIX e Débito marcados; no PDV, escolher PIX
  troca o total para os preços dessa tabela, e a venda grava esses preços.
- CA-2: escolher Crédito volta ao preço normal.
- CA-3: pagamento misto grava o preço normal.
- CA-4: cliente com tabela própria mantém a tabela dele em qualquer forma.
- CA-5: 0,8 kg de um produto com preço na tabela usa o preço da tabela.
- CA-6: produto desativado não aparece na grade nem na busca do PDV.
- CA-7: na loja online, produto em KG mostra "R$ 42,00 /kg" e "2 kg" no
  carrinho; produto em UN continua sem sufixo e com "un.".
- CA-8: na loja, 0,5 kg de Picanha (R$ 67/kg) vira pedido de R$ 33,50 com
  0,5 kg no item; mandar 1,5 de um produto em UN é recusado.

## Fora do escopo

- PDV do app desktop: cobra o `salePrice` do cadastro e grava por
  `sales.createFromDevice`, que aceita o preço do aparelho — não quebra, mas
  também não dá o desconto por forma de pagamento.
- Cupom mostrando "preço à vista" ao lado do preço a prazo.
