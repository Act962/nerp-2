# Loja 3D — visão geral

Loja 3D do catálogo online: o cliente entra na loja pelo celular, anda pelos corredores e compra da prateleira. Spec da
entrega 1: [`specs/loja-3d.md`](../specs/loja-3d.md). Entregas seguintes (equipe, trade, clientes ao vivo, fundos pelo
WMS, Star Friends, balcão com CRM do Órbita, editor de etiquetas) ganham spec própria.

## De onde vem cada coisa

| Na loja | Origem |
| --- | --- |
| Qual loja | `CatalogSettings.store3dStoreId` (aba Vitrine do catálogo). Nulo = desligada |
| Gôndolas, ilhas, checkouts, paredes, setores, entrada | `MapObject` do `FloorPlan` **LOJA** da loja (`/lojas/[id]/mapa`) |
| Produto em cada prateleira | Planograma (`PlanogramFixture.mapObjectId` → módulos → prateleiras → itens). Sem planograma: produtos do catálogo por categoria |
| Quais produtos e o preço | A mesma regra e o mesmo preço da vitrine (`features/storefront/server/vitrine.ts`) |
| Validade | Lote mais próximo com saldo (`ProductBatch`) da loja |
| Caixas e a luz | `CashRegister` ativos + `CashSession` OPEN |
| Carrinho | O mesmo do catálogo (`useCartSessionStore`, no aparelho) |
| Avatar do visitante | Só no aparelho (`lib/store-preferences.ts`) |

## Arquivos

| Arquivo | O que faz |
| --- | --- |
| `src/features/store-3d/domain/loja-v1.ts` | Contrato `LojaV1` (só dado de vitrine) |
| `src/features/store-3d/server/montar-loja.ts` | Monta o `LojaV1` |
| `src/app/router/catalog/store-3d.ts` | Procedure pública `catalogSettings.store3d` |
| `src/features/store-3d/engine/store-engine.ts` | Motor: renderização, avatar com carrinho, câmera, toque, joystick |
| `src/features/store-3d/engine/store-scene.ts` | Piso, paredes com porta, teto, gôndolas, checkouts com luz, placas de setor |
| `src/features/store-3d/engine/store-products.ts` | Produto na prateleira, etiqueta de preço, esgotado vermelho, estrela de oferta |
| `src/features/store-3d/engine/store-walk.ts` | Colisão e caminho (A*) até o ponto tocado no mapa |
| `src/features/store-3d/components/*` | Tela do cliente: joystick neon, minimapa, produto, carrinho (cupom), passo a passo, entrada no catálogo, configuração |
| `src/app/(storefront)/[subdomain]/loja-3d/page.tsx` | Rota `/catalogo/{slug}/loja-3d` |

## Reaproveitado do Station

Personagem e estúdio do avatar, câmera de 1ª e 3ª pessoa, materiais, carrinho de supermercado e checkout
(`trade-decor`). O `ModelLibrary.loadPeople` aceita só os modelos pedidos: a loja baixa só o avatar do visitante e o
resto quando o estúdio abre.

## Changelog

- 2026-11-10: entrega 1 (cliente comprando) implementada; migration `20261110120000_catalog_store3d`.
