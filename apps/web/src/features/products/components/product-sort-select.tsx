"use client";

import { ArrowDownWideNarrow } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useProductListFilters } from "../hooks/use-product-list-filters";
import {
  isOption,
  PRODUCT_SORT_KEYS,
  PRODUCT_SORT_LABEL,
} from "../lib/product-list-options";

export function ProductSortSelect() {
  const { sort, setSort } = useProductListFilters();
  return (
    <Select
      value={sort}
      onValueChange={(next) => {
        if (isOption(PRODUCT_SORT_KEYS, next)) setSort(next);
      }}
    >
      <SelectTrigger aria-label="Ordenar produtos" className="w-auto gap-2">
        <ArrowDownWideNarrow className="size-4" />
        <span className="hidden sm:block">
          <SelectValue />
        </span>
      </SelectTrigger>
      <SelectContent align="end">
        {PRODUCT_SORT_KEYS.map((key) => (
          <SelectItem key={key} value={key}>
            {PRODUCT_SORT_LABEL[key]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
