import { describe, expect, it, vi } from "vitest";

const MIN_STOCK_FIELD = { field: "minStock" };
vi.mock("@/lib/db", () => ({
  default: { product: { fields: { minStock: MIN_STOCK_FIELD } } },
}));

const { PRODUCT_LIST_ORDER_BY, productListWhere } = await import(
  "./product-list-where"
);
const { whereDaSelecao } = await import("./selecao-em-massa");
const { PRODUCT_SORT_KEYS } = await import("../lib/product-list-options");

const conditionsOf = (where: { AND?: unknown }) =>
  where.AND as Record<string, unknown>[];

describe("productListWhere", () => {
  it("sempre dentro da empresa", () => {
    expect(productListWhere("org-1", {}).organizationId).toBe("org-1");
  });

  it("com estoque = saldo acima de zero", () => {
    expect(
      conditionsOf(productListWhere("org-1", { stock: "with" })),
    ).toContainEqual({
      currentStock: { gt: 0 },
    });
  });

  it("abaixo do mínimo segue o selo 'Estoque baixo': tem saldo, mas menos que o mínimo", () => {
    expect(
      conditionsOf(productListWhere("org-1", { stock: "below-min" })),
    ).toContainEqual({
      currentStock: { gt: 0, lt: MIN_STOCK_FIELD },
    });
  });

  it("preço mínimo e máximo juntos não se sobrescrevem", () => {
    const conditions = conditionsOf(
      productListWhere("org-1", { minValue: "1000", maxValue: "5000" }),
    );
    expect(conditions).toContainEqual({ salePrice: { gte: 10 } });
    expect(conditions).toContainEqual({ salePrice: { lte: 50 } });
  });

  it("situação, catálogo, promoção e filial viram condições próprias", () => {
    const conditions = conditionsOf(
      productListWhere("org-1", {
        status: "inactive",
        catalog: "hidden",
        withPromotion: true,
        branchCode: "2",
      }),
    );
    expect(conditions).toContainEqual({ isActive: false });
    expect(conditions).toContainEqual({ showInCatalog: false });
    expect(conditions).toContainEqual({ promotionalPrice: { not: null } });
    expect(conditions).toContainEqual({
      branchStocks: { some: { branchCode: "2" } },
    });
  });

  it("com foto é o contrário de sem foto", () => {
    const withImage = conditionsOf(
      productListWhere("org-1", { image: "with" }),
    );
    const withoutImage = conditionsOf(
      productListWhere("org-1", { image: "without" }),
    );
    expect(withImage).toContainEqual({
      NOT: withoutImage[withoutImage.length - 1],
    });
  });

  it("toda ordem termina no id, para a paginação por cursor não repetir nem pular item", () => {
    for (const key of PRODUCT_SORT_KEYS) {
      expect(PRODUCT_LIST_ORDER_BY[key].at(-1)).toEqual({ id: "desc" });
    }
  });
});

describe("whereDaSelecao: 'todos os filtrados' pega o mesmo que a lista mostra", () => {
  it("leva os filtros novos, não só categoria e busca", () => {
    const where = whereDaSelecao("org-1", {
      all: true,
      filter: { stock: "without", search: "leite" },
    });
    expect(where).toEqual(
      productListWhere("org-1", { stock: "without", search: "leite" }),
    );
  });

  it("aceita o nome antigo categorySlugs (agente do MCP)", () => {
    const where = whereDaSelecao("org-1", {
      all: true,
      filter: { categorySlugs: ["laticinios"] },
    });
    expect(conditionsOf(where)).toContainEqual({
      category: { slug: { in: ["laticinios"] } },
    });
  });

  it("produtos marcados continuam só os marcados", () => {
    expect(whereDaSelecao("org-1", { productIds: ["p1"] })).toEqual({
      organizationId: "org-1",
      id: { in: ["p1"] },
    });
  });
});
