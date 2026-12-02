"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { GalpaoV1 as WarehouseSnapshot } from "@/features/wms/domain/galpao-v1";
import { useState } from "react";
import { toast } from "sonner";
import {
  useMoveItem,
  usePutAway,
  useSuggestAddress,
  useWmsProductSearch,
} from "../hooks/use-wms";
import { EXPIRY_BAND_LABELS, expiryBand } from "../lib/address";
import { EXPIRY_BAND_COLORS } from "../lib/expiry-colors";
import {
  occurrenceStatusLabel,
  occurrenceTypeColor,
  occurrenceTypeLabel,
} from "../lib/occurrences";
import {
  OccurrenceFormDialog,
  type OccurrenceTarget,
} from "./occurrence-form-dialog";
import { PickingSection } from "./picking-section";

type Cell = WarehouseSnapshot["cells"][number];

// O apartamento escolhido: o que está nele (com lote e validade) e as ações de pôr, mover e retirar.
export function AddressCellDialog({
  cell,
  snapshot,
  onClose,
}: {
  cell: Cell | null;
  snapshot: WarehouseSnapshot;
  onClose: () => void;
}) {
  const putAway = usePutAway();
  const moveItem = useMoveItem();
  const [query, setQuery] = useState("");
  const [productId, setProductId] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [lot, setLot] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [moveTarget, setMoveTarget] = useState<Record<string, string>>({});
  const [occurrenceTarget, setOccurrenceTarget] =
    useState<OccurrenceTarget | null>(null);
  const search = useWmsProductSearch(query);
  const suggestion = useSuggestAddress({
    warehouseId: snapshot.warehouse.id,
    productId,
    quantity,
  });

  if (!cell) return null;
  const items = snapshot.items.filter((item) => item.shelfId === cell.shelfId);
  const levelMaxWeightKg =
    snapshot.racks.find((rack) => rack.id === cell.rackId)?.levelMaxWeightsKg[
      cell.level - 1
    ] ?? null;
  const productsById = new Map(
    snapshot.products.map((product) => [product.id, product]),
  );
  const cellsByAddress = new Map(
    snapshot.cells.map((candidate) => [
      candidate.address.toUpperCase(),
      candidate,
    ]),
  );

  const submitPutAway = (shelfId = cell.shelfId, putQuantity = quantity) => {
    if (!productId) return;
    putAway.mutate(
      {
        shelfId,
        productId,
        quantity: putQuantity,
        lot: lot.trim() || null,
        expiresAt: expiresAt ? new Date(`${expiresAt}T12:00:00`) : null,
      },
      {
        onSuccess: () => {
          toast.success(
            `Produto endereçado em ${snapshot.cells.find((candidate) => candidate.shelfId === shelfId)?.address ?? cell.address}`,
          );
          setProductId(null);
          setQuery("");
          setLot("");
          setExpiresAt("");
        },
        onError: (error) => toast.error(error.message),
      },
    );
  };

  const move = (itemId: string, toShelfId: string | null) =>
    moveItem.mutate(
      { itemId, toShelfId },
      {
        onSuccess: () =>
          toast.success(
            toShelfId ? "Produto movido" : "Produto retirado do endereço",
          ),
        onError: (error) => toast.error(error.message),
      },
    );

  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            Endereço {cell.address}
            {cell.role === "PICKING" && <Badge>Picking</Badge>}
            {cell.role === "PULMAO" && (
              <Badge variant="secondary">Pulmão</Badge>
            )}
          </DialogTitle>
        </DialogHeader>
        {cell.role === "PICKING" && (
          <PickingSection key={cell.shelfId} cell={cell} snapshot={snapshot} />
        )}
        {levelMaxWeightKg !== null && (
          <p className="text-muted-foreground -mt-2 text-sm">
            Carga máxima do nível: {levelMaxWeightKg.toLocaleString("pt-BR")} kg
          </p>
        )}

        <div className="grid gap-2">
          {items.length === 0 && (
            <p className="text-muted-foreground text-sm">Endereço vazio.</p>
          )}
          {items.map((item) => {
            const product = productsById.get(item.productId);
            const band = expiryBand(item.expiresAt);
            const boxes = product?.packQty
              ? Math.ceil(item.quantity / product.packQty)
              : null;
            const target = moveTarget[item.id] ?? "";
            const itemOccurrences = snapshot.occurrences.filter(
              (occurrence) => occurrence.lotId === item.id,
            );
            const freeQuantity =
              item.quantity -
              itemOccurrences.reduce(
                (total, occurrence) => total + occurrence.quantity,
                0,
              );
            const openOccurrenceForm = (
              defaultType?: OccurrenceTarget["defaultType"],
            ) =>
              setOccurrenceTarget({
                itemId: item.id,
                productName: product?.name ?? "Produto",
                address: cell.address,
                freeQuantity,
                defaultType,
              });
            const targetCell = cellsByAddress.get(target.trim().toUpperCase());
            return (
              <div key={item.id} className="grid gap-2 rounded-md border p-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-medium">{product?.name ?? "Produto"}</p>
                    <p className="text-muted-foreground text-xs">
                      {item.quantity} {product?.unit ?? "UN"}
                      {boxes !== null &&
                        ` · ${boxes} caixa${boxes === 1 ? "" : "s"}`}
                      {item.lot && ` · lote ${item.lot}`}
                    </p>
                    {product && product.overAddressedQuantity > 0 && (
                      <p className="text-destructive text-xs">
                        Os endereços somam{" "}
                        {product.addressedQuantity.toLocaleString("pt-BR")}, o
                        saldo é {product.stock.toLocaleString("pt-BR")}: confira
                        (venda ou ajuste que não baixou o endereço).
                      </p>
                    )}
                  </div>
                  {band && (
                    <Badge
                      style={{
                        backgroundColor: EXPIRY_BAND_COLORS[band],
                        color: "white",
                      }}
                    >
                      {item.expiresAt
                        ? new Date(item.expiresAt).toLocaleDateString("pt-BR")
                        : ""}{" "}
                      · {EXPIRY_BAND_LABELS[band]}
                    </Badge>
                  )}
                </div>
                <div className="flex gap-2">
                  <Input
                    placeholder="Mover para (ex.: 01-04-01-02)"
                    value={target}
                    onChange={(event) =>
                      setMoveTarget((current) => ({
                        ...current,
                        [item.id]: event.target.value,
                      }))
                    }
                  />
                  <Button
                    variant="secondary"
                    disabled={
                      !targetCell ||
                      targetCell.shelfId === cell.shelfId ||
                      moveItem.isPending
                    }
                    onClick={() =>
                      targetCell && move(item.id, targetCell.shelfId)
                    }
                  >
                    Mover
                  </Button>
                  <Button
                    variant="outline"
                    disabled={moveItem.isPending}
                    onClick={() => move(item.id, null)}
                  >
                    Retirar
                  </Button>
                </div>
                {itemOccurrences.map((occurrence) => (
                  <p key={occurrence.id} className="text-xs">
                    <Badge
                      style={{
                        backgroundColor: occurrenceTypeColor(occurrence.type),
                        color: "white",
                      }}
                    >
                      {occurrenceTypeLabel(occurrence.type)} ·{" "}
                      {occurrence.quantity.toLocaleString("pt-BR")}
                    </Badge>{" "}
                    {occurrenceStatusLabel(occurrence.status)}
                    {occurrence.reportedByFirstName
                      ? ` · por ${occurrence.reportedByFirstName}`
                      : ""}{" "}
                    em{" "}
                    {new Date(occurrence.reportedAt).toLocaleDateString(
                      "pt-BR",
                    )}
                  </p>
                ))}
                {freeQuantity > 0 && (
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => openOccurrenceForm()}
                    >
                      Registrar ocorrência
                    </Button>
                    {band === "expired" && (
                      <Button
                        variant="destructive"
                        size="sm"
                        onClick={() => openOccurrenceForm("VENCIDO")}
                      >
                        Mover para Vencidos
                      </Button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="grid gap-3 border-t pt-4">
          <p className="text-sm font-medium">Pôr produto neste endereço</p>
          <Input
            placeholder="Buscar por nome ou código de barras"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setProductId(null);
            }}
          />
          {query.trim().length >= 2 && !productId && (
            <div className="max-h-40 overflow-y-auto rounded-md border">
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
                  <span className="text-muted-foreground ml-2 text-xs">
                    {product.barcode ?? ""}
                  </span>
                  {!product.packWidthMm && !product.widthMm && (
                    <span className="ml-2 text-xs text-amber-600">
                      sem medida
                    </span>
                  )}
                </button>
              ))}
              {search.data?.products.length === 0 && (
                <p className="text-muted-foreground p-3 text-sm">
                  Nenhum produto.
                </p>
              )}
            </div>
          )}
          <div className="grid grid-cols-3 gap-3">
            <div className="grid gap-2">
              <Label>Quantidade (un.)</Label>
              <Input
                type="number"
                min={1}
                value={quantity}
                onChange={(event) => setQuantity(Number(event.target.value))}
              />
            </div>
            <div className="grid gap-2">
              <Label>Lote</Label>
              <Input
                value={lot}
                onChange={(event) => setLot(event.target.value)}
              />
            </div>
            <div className="grid gap-2">
              <Label>Validade</Label>
              <Input
                type="date"
                value={expiresAt}
                onChange={(event) => setExpiresAt(event.target.value)}
              />
            </div>
          </div>
          {(suggestion.data?.suggestions.length ?? 0) > 0 && (
            <div className="grid gap-1 rounded-md bg-muted/60 p-2 text-sm">
              <p className="text-muted-foreground text-xs">Sugestão do NERP</p>
              {suggestion.data?.suggestions.map((suggested) => (
                <div
                  key={suggested.shelfId}
                  className="flex items-center justify-between gap-2"
                >
                  <span>
                    <span className="font-mono">{suggested.address}</span> ·{" "}
                    {suggested.quantity.toLocaleString("pt-BR")} un. ·{" "}
                    <span className="text-muted-foreground">
                      {suggested.reason}
                    </span>
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={putAway.isPending}
                    onClick={() =>
                      submitPutAway(suggested.shelfId, suggested.quantity)
                    }
                  >
                    Endereçar lá
                  </Button>
                </div>
              ))}
            </div>
          )}
          <Button
            onClick={() => submitPutAway()}
            disabled={!productId || quantity <= 0 || putAway.isPending}
          >
            Endereçar neste endereço
          </Button>
        </div>
      </DialogContent>
      {occurrenceTarget && (
        <OccurrenceFormDialog
          target={occurrenceTarget}
          snapshot={snapshot}
          onClose={() => setOccurrenceTarget(null)}
        />
      )}
    </Dialog>
  );
}
