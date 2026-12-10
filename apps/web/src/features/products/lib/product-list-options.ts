// Opções de filtro e ordem da tela de Produtos. Sem import de servidor: a tela e o servidor leem daqui.

export const PRODUCT_STOCK_FILTERS = ["with", "without", "below-min"] as const;
export type ProductStockFilter = (typeof PRODUCT_STOCK_FILTERS)[number];

export const PRODUCT_STATUS_FILTERS = ["active", "inactive"] as const;
export type ProductStatusFilter = (typeof PRODUCT_STATUS_FILTERS)[number];

export const PRODUCT_IMAGE_FILTERS = ["with", "without"] as const;
export type ProductImageFilter = (typeof PRODUCT_IMAGE_FILTERS)[number];

export const PRODUCT_CATALOG_FILTERS = ["visible", "hidden"] as const;
export type ProductCatalogFilter = (typeof PRODUCT_CATALOG_FILTERS)[number];

export const PRODUCT_SORT_KEYS = [
  "stock-desc",
  "stock-asc",
  "name-asc",
  "name-desc",
  "price-asc",
  "price-desc",
  "recent",
] as const;
export type ProductSortKey = (typeof PRODUCT_SORT_KEYS)[number];

/** A tela de Produtos abre com quem tem estoque no topo; o servidor, sem `sort`, continua em nome A-Z. */
export const PRODUCT_SCREEN_DEFAULT_SORT: ProductSortKey = "stock-desc";

export const PRODUCT_SORT_LABEL: Record<ProductSortKey, string> = {
  "stock-desc": "Maior estoque primeiro",
  "stock-asc": "Menor estoque primeiro",
  "name-asc": "Nome (A-Z)",
  "name-desc": "Nome (Z-A)",
  "price-asc": "Menor preço",
  "price-desc": "Maior preço",
  recent: "Cadastrados por último",
};

export const PRODUCT_STOCK_FILTER_LABEL: Record<ProductStockFilter, string> = {
  with: "Com estoque",
  without: "Sem estoque",
  "below-min": "Abaixo do mínimo",
};

export const PRODUCT_STATUS_FILTER_LABEL: Record<ProductStatusFilter, string> =
  {
    active: "Ativos",
    inactive: "Inativos",
  };

export const PRODUCT_IMAGE_FILTER_LABEL: Record<ProductImageFilter, string> = {
  with: "Com foto",
  without: "Sem foto",
};

export const PRODUCT_CATALOG_FILTER_LABEL: Record<
  ProductCatalogFilter,
  string
> = {
  visible: "Aparece no catálogo online",
  hidden: "Escondido do catálogo online",
};

export function isOption<Option extends string>(
  options: readonly Option[],
  value: string | null | undefined,
): value is Option {
  return !!value && (options as readonly string[]).includes(value);
}
