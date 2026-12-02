"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { GalpaoV1 as WarehouseSnapshot } from "@/features/wms/domain/galpao-v1";
import { useState } from "react";
import { toast } from "sonner";
import { useSetPicking, useWmsProductSearch } from "../hooks/use-wms";

type Cell = WarehouseSnapshot["cells"][number];

// Endereço de picking no galpão misto (spec wms-p2c): produto fixo, mínimo e máximo. É o que decide a reposição.
export function PickingSection({
  cell,
  snapshot,
}: {
  cell: Cell;
  snapshot: WarehouseSnapshot;
}) {
  const setPicking = useSetPicking();
  const fixedProduct = snapshot.products.find(
    (product) => product.id === cell.fixedProductId,
  );
  const [query, setQuery] = useState(fixedProduct?.name ?? "");
  const [productId, setProductId] = useState<string | null>(
    cell.fixedProductId,
  );
  const [minQty, setMinQty] = useState(String(cell.pickingMinQty ?? ""));
  const [maxQty, setMaxQty] = useState(String(cell.pickingMaxQty ?? ""));
  const search = useWmsProductSearch(productId ? "" : query);
  const balance = snapshot.items
    .filter(
      (item) =>
        item.shelfId === cell.shelfId && item.productId === cell.fixedProductId,
    )
    .reduce((total, item) => total + item.quantity, 0);
  const isBelowMin =
    cell.pickingMinQty !== null && balance < cell.pickingMinQty;

  const save = (nextProductId: string | null) =>
    setPicking.mutate(
      {
        shelfId: cell.shelfId,
        fixedProductId: nextProductId,
        minQty: nextProductId && minQty ? Number(minQty) : null,
        maxQty: nextProductId && maxQty ? Number(maxQty) : null,
      },
      {
        onSuccess: () =>
          toast.success(
            nextProductId
              ? `Picking de ${cell.address} definido`
              : `${cell.address} liberado`,
          ),
        onError: (error) => toast.error(error.message),
      },
    );

  return (
    <div className="grid gap-3 rounded-md border border-blue-200 bg-blue-50/50 p-3 dark:border-blue-900 dark:bg-blue-950/30">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium">Picking (lugar fixo do produto)</p>
        {cell.fixedProductId && (
          <Badge variant={isBelowMin ? "destructive" : "secondary"}>
            Saldo {balance.toLocaleString("pt-BR")}
            {isBelowMin ? " · abaixo do mínimo" : ""}
          </Badge>
        )}
      </div>
      <Input
        placeholder="Produto fixo deste endereço"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setProductId(null);
        }}
      />
      {query.trim().length >= 2 && !productId && (
        <div className="max-h-32 overflow-y-auto rounded-md border bg-background">
          {(search.data?.products ?? []).map((product) => (
            <button
              key={product.id}
              type="button"
              className="hover:bg-muted block w-full px-3 py-2 text-left text-sm"
              onClick={() => {
                setProductId(product.id);
                setQuery(product.name);
              }}
            >
              {product.name}
            </button>
          ))}
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-1">
          <Label>Mínimo (repor abaixo disso)</Label>
          <Input
            type="number"
            min={0}
            value={minQty}
            onChange={(event) => setMinQty(event.target.value)}
          />
        </div>
        <div className="grid gap-1">
          <Label>Máximo (repor até)</Label>
          <Input
            type="number"
            min={1}
            value={maxQty}
            onChange={(event) => setMaxQty(event.target.value)}
          />
        </div>
      </div>
      <div className="flex gap-2">
        <Button
          size="sm"
          disabled={!productId || setPicking.isPending}
          onClick={() => save(productId)}
        >
          Salvar picking
        </Button>
        {cell.fixedProductId && (
          <Button
            size="sm"
            variant="outline"
            disabled={setPicking.isPending}
            onClick={() => {
              setProductId(null);
              setQuery("");
              save(null);
            }}
          >
            Liberar endereço
          </Button>
        )}
      </div>
    </div>
  );
}
