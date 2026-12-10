import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import {
  type ProductListFilter,
  productListFilterShape,
  productListWhere,
} from "./product-list-where";

/**
 * "Quais produtos" das ações em massa da tabela: os marcados (`productIds`) ou
 * todos os que casam com o filtro visível (`all: true` + `filter`). Sempre
 * dentro da organização — nenhum id da entrada é usado sem esse escopo.
 */
export const selecaoEmMassaShape = {
  productIds: z.array(z.string()).optional(),
  all: z.boolean().optional(),
  // O mesmo filtro da lista: "todos os filtrados" pega exatamente o que a tela mostra.
  filter: z
    .object({
      ...productListFilterShape,
      categorySlugs: z.array(z.string()).optional(),
    })
    .optional(),
};

export const selecaoEmMassaValida = (selecao: {
  productIds?: string[];
  all?: boolean;
}) =>
  (selecao.productIds && selecao.productIds.length > 0) || selecao.all === true;

export function whereDaSelecao(
  organizationId: string,
  selecao: {
    productIds?: string[];
    all?: boolean;
    filter?: ProductListFilter & { categorySlugs?: string[] };
  },
): Prisma.ProductWhereInput {
  if (selecao.productIds && selecao.productIds.length > 0 && !selecao.all) {
    return { organizationId, id: { in: selecao.productIds } };
  }
  const { categorySlugs, ...filter } = selecao.filter ?? {};
  return productListWhere(organizationId, {
    ...filter,
    category: filter.category ?? categorySlugs,
  });
}
