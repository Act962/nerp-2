"use client";

import { useQueryState } from "nuqs";
import {
  isOption,
  PRODUCT_CATALOG_FILTERS,
  PRODUCT_IMAGE_FILTERS,
  PRODUCT_SCREEN_DEFAULT_SORT,
  PRODUCT_SORT_KEYS,
  PRODUCT_STATUS_FILTERS,
  PRODUCT_STOCK_FILTERS,
  type ProductCatalogFilter,
  type ProductImageFilter,
  type ProductSortKey,
  type ProductStatusFilter,
  type ProductStockFilter,
} from "../lib/product-list-options";

/** Filtros extras e ordem da tela de Produtos, na URL: sobrevivem ao recarregar e podem ser mandados para outra pessoa. */
export function useProductListFilters() {
  const [stockParam, setStockParam] = useQueryState("estoque");
  const [statusParam, setStatusParam] = useQueryState("situacao");
  const [imageParam, setImageParam] = useQueryState("foto");
  const [promotionParam, setPromotionParam] = useQueryState("promocao");
  const [catalogParam, setCatalogParam] = useQueryState("catalogo");
  const [branchParam, setBranchParam] = useQueryState("filial");
  const [sortParam, setSortParam] = useQueryState("ordem");

  const stock = isOption(PRODUCT_STOCK_FILTERS, stockParam)
    ? stockParam
    : undefined;
  const status = isOption(PRODUCT_STATUS_FILTERS, statusParam)
    ? statusParam
    : undefined;
  const image = isOption(PRODUCT_IMAGE_FILTERS, imageParam)
    ? imageParam
    : undefined;
  const catalog = isOption(PRODUCT_CATALOG_FILTERS, catalogParam)
    ? catalogParam
    : undefined;
  const withPromotion = promotionParam === "sim" || undefined;
  const branchCode = branchParam || undefined;
  const sort: ProductSortKey = isOption(PRODUCT_SORT_KEYS, sortParam)
    ? sortParam
    : PRODUCT_SCREEN_DEFAULT_SORT;

  const activeCount =
    (stock ? 1 : 0) +
    (status ? 1 : 0) +
    (image ? 1 : 0) +
    (catalog ? 1 : 0) +
    (withPromotion ? 1 : 0) +
    (branchCode ? 1 : 0);

  return {
    filter: { stock, status, image, catalog, withPromotion, branchCode },
    sort,
    activeCount,
    setSort: (next: ProductSortKey) =>
      setSortParam(next === PRODUCT_SCREEN_DEFAULT_SORT ? null : next),
    applyFilter: (next: {
      stock?: ProductStockFilter;
      status?: ProductStatusFilter;
      image?: ProductImageFilter;
      catalog?: ProductCatalogFilter;
      withPromotion?: boolean;
      branchCode?: string;
    }) => {
      setStockParam(next.stock ?? null);
      setStatusParam(next.status ?? null);
      setImageParam(next.image ?? null);
      setCatalogParam(next.catalog ?? null);
      setPromotionParam(next.withPromotion ? "sim" : null);
      setBranchParam(next.branchCode || null);
    },
  };
}
