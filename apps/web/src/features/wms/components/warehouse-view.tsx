"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import type { GalpaoV1 as WarehouseSnapshot } from "@/features/wms/domain/galpao-v1";
import {
  AlertTriangle,
  ListChecks,
  Map as MapIcon,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  Trash2,
  Truck,
} from "lucide-react";
import Link from "next/link";
import { formatMoney } from "../lib/occurrences";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  useDeleteRack,
  useDeleteStreet,
  useScanTaskAddress,
  useTasks,
  useWarehouse,
} from "../hooks/use-wms";
import {
  EXPIRY_BAND_LABELS,
  expiryBand,
  type ExpiryBand,
} from "../lib/address";
import { EXPIRY_BAND_COLORS, worstBand } from "../lib/expiry-colors";
import { AddStreetDialog } from "./add-street-dialog";
import { AddressCellDialog } from "./address-cell-dialog";
import { FLOOR_SLOT_WIDTH_M } from "../lib/floor-areas";
import { ErpSyncDialog } from "./erp-sync-dialog";
import { FloorAreasCard } from "./floor-areas-card";
import { WarehousePlanCard } from "./warehouse-plan-card";
import { WarehouseFormDialog } from "./warehouse-form-dialog";

type Filter = ExpiryBand | "low" | "divergence" | "picking" | null;
const DIVERGENCE_COLOR = "#e11d48";

const FILTER_BANDS: ExpiryBand[] = ["expired", "critical", "medium", "warning"];
/** Cor do piso de cada tipo de área, a mesma do Órbita Station. */
const FLOOR_AREA_COLORS: Record<string, string> = {
  ENTRANCE: "#22c55e",
  EXIT: "#ef4444",
  DEPOSIT: "#38bdf8",
  SECTOR: "#a78bfa",
  RESTRICTED_AREA: "#f43f5e",
};

export function WarehouseView({ warehouseId }: { warehouseId: string }) {
  const { data: snapshot, isLoading, error } = useWarehouse(warehouseId);
  const [isEditing, setIsEditing] = useState(false);
  const [isAddingStreet, setIsAddingStreet] = useState(false);
  const [isSyncingErp, setIsSyncingErp] = useState(false);
  const [openShelfId, setOpenShelfId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>(null);
  const deleteStreet = useDeleteStreet();
  const deleteRack = useDeleteRack();
  const [addingToStreet, setAddingToStreet] = useState<{
    id: string;
    code: string;
    name: string;
    nextBuilding: number;
  } | null>(null);

  const summary = useMemo(
    () => (snapshot ? summarize(snapshot) : null),
    [snapshot],
  );

  // QR da etiqueta: `?endereco=01-03-02-01` abre o endereço direto, uma vez, assim que o galpão carrega.
  const searchParams = useSearchParams();
  const addressFromQr = searchParams.get("endereco");
  const hasOpenedFromQr = useRef(false);
  // O mesmo QR comprova a posição de quem está com tarefa naquele endereço (spec wms-p2a): conta como leitura.
  const myTasks = useTasks({ warehouseId, mine: true });
  const scanTaskAddress = useScanTaskAddress();
  const hasScannedFromQr = useRef(false);
  useEffect(() => {
    if (!addressFromQr || !myTasks.data || hasScannedFromQr.current) return;
    hasScannedFromQr.current = true;
    const normalized = addressFromQr.replace(/[^0-9A-Za-z]/g, "").toUpperCase();
    const task = myTasks.data.tasks.find(
      (candidate) =>
        candidate.status === "EM_ANDAMENTO" &&
        [candidate.fromAddress, candidate.toAddress].some(
          (address) =>
            address?.replace(/[^0-9A-Za-z]/g, "").toUpperCase() === normalized,
        ),
    );
    if (!task) return;
    scanTaskAddress.mutate(
      { taskId: task.id, address: addressFromQr },
      {
        onSuccess: (result) =>
          result.isRightAddress &&
          toast.success(`Endereço confirmado para a sua tarefa`),
      },
    );
  }, [addressFromQr, myTasks.data, scanTaskAddress]);
  useEffect(() => {
    if (!snapshot || !addressFromQr || hasOpenedFromQr.current) return;
    hasOpenedFromQr.current = true;
    const cell = snapshot.cells.find(
      (candidate) =>
        candidate.address.toUpperCase() === addressFromQr.toUpperCase(),
    );
    if (cell) setOpenShelfId(cell.shelfId);
    else toast.error(`Endereço ${addressFromQr} não existe neste galpão`);
  }, [snapshot, addressFromQr]);

  if (isLoading) return <Spinner />;
  if (error || !snapshot || !summary)
    return (
      <p className="text-destructive">
        {error?.message ?? "Galpão não encontrado"}
      </p>
    );

  const { warehouse } = snapshot;
  const searchTerm = search.trim().toLowerCase();
  const matchingProducts = searchTerm
    ? new Set(
        snapshot.products
          .filter((product) =>
            [product.name, product.barcode, product.sku].some((field) =>
              field?.toLowerCase().includes(searchTerm),
            ),
          )
          .map((product) => product.id),
      )
    : null;
  // Picking abaixo do mínimo (spec wms-p2c): o saldo do produto fixo no endereço é menor que o mínimo.
  const pickingLowShelfIds = new Set(
    snapshot.cells
      .filter((cell) => {
        if (cell.role !== "PICKING" || cell.pickingMinQty === null)
          return false;
        const balance = (summary.itemsByShelf.get(cell.shelfId) ?? [])
          .filter((item) => item.productId === cell.fixedProductId)
          .reduce((total, item) => total + item.quantity, 0);
        return balance < cell.pickingMinQty;
      })
      .map((cell) => cell.shelfId),
  );
  const productNameById = new Map(
    snapshot.products.map((product) => [product.id, product.name]),
  );
  const isCellHighlighted = (shelfId: string) => {
    const items = summary.itemsByShelf.get(shelfId) ?? [];
    if (
      matchingProducts &&
      !items.some((item) => matchingProducts.has(item.productId))
    )
      return false;
    if (filter === "low")
      return items.some((item) => summary.lowStockIds.has(item.productId));
    if (filter === "divergence")
      return items.some((item) => summary.divergentIds.has(item.productId));
    if (filter === "picking") return pickingLowShelfIds.has(shelfId);
    if (filter)
      return items.some((item) => expiryBand(item.expiresAt) === filter);
    return true;
  };
  const isFiltering = Boolean(matchingProducts || filter);

  const streets = [
    ...new Map(snapshot.racks.map((rack) => [rack.streetId, rack])).values(),
  ];
  const openCell =
    snapshot.cells.find((cell) => cell.shelfId === openShelfId) ?? null;

  const renderCell = (
    cell: WarehouseSnapshot["cells"][number],
    sizeClass: string,
  ) => {
    const items = summary.itemsByShelf.get(cell.shelfId) ?? [];
    const band = worstBand(items.map((item) => expiryBand(item.expiresAt)));
    const isHighlighted = isCellHighlighted(cell.shelfId);
    return (
      <button
        key={cell.shelfId}
        type="button"
        title={`${cell.address}${items.length ? ` · ${items.length} lote(s)` : " · vazio"}`}
        onClick={() => setOpenShelfId(cell.shelfId)}
        className={`flex ${sizeClass} flex-col items-center justify-center whitespace-nowrap rounded border bg-background text-[10px] leading-tight transition-opacity`}
        style={{
          backgroundColor: items.length
            ? `${band ? EXPIRY_BAND_COLORS[band] : "#a16207"}33`
            : undefined,
          borderColor: band
            ? EXPIRY_BAND_COLORS[band]
            : cell.role === "PICKING"
              ? "#2563eb"
              : undefined,
          opacity: isFiltering && !isHighlighted ? 0.2 : 1,
        }}
      >
        <span className="font-mono">{cell.address}</span>
        {cell.role === "PICKING" && (
          <span className="max-w-full truncate px-1 font-medium text-blue-700 dark:text-blue-300">
            {cell.fixedProductId
              ? (productNameById.get(cell.fixedProductId) ?? "Picking")
              : "Picking livre"}
          </span>
        )}
        {items.length > 0 && cell.role !== "PICKING" && (
          <span className="font-medium">
            {items.length} lote{items.length === 1 ? "" : "s"}
          </span>
        )}
      </button>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{warehouse.name}</h1>
          <p className="text-muted-foreground text-sm">
            {warehouse.storeName} · {warehouse.widthM} × {warehouse.lengthM} m ·
            pé-direito {warehouse.ceilingHeightM ?? "?"} m
            {warehouse.branchCode
              ? ` · filial ${warehouse.branchCode}`
              : " · sem filial do ERP"}{" "}
            · {snapshot.cells.length} endereços
          </p>
          {snapshot.source === "ERP" && (
            <p className="text-warning text-sm">
              Galpão espelhado do ERP da empresa: só leitura
              {snapshot.sourceSyncedAt
                ? ` · dados de ${new Date(snapshot.sourceSyncedAt).toLocaleString("pt-BR")}`
                : ""}
            </p>
          )}
        </div>
        <div className="flex gap-2">
          {snapshot.source === "ERP" && (
            <Button variant="outline" onClick={() => setIsSyncingErp(true)}>
              <RefreshCw /> Sincronizar com o ERP
            </Button>
          )}
          <Button variant="outline" asChild>
            <Link href={`/lojas/${warehouse.storeId}/mapa`}>
              <MapIcon /> Desenhar planta
            </Link>
          </Button>
          <Button variant="outline" onClick={() => setIsEditing(true)}>
            <Pencil /> Medidas
          </Button>
          <Button variant="outline" asChild>
            <Link href={`/wms/${warehouse.id}/etiquetas`}>
              <QrCode /> Etiquetas
            </Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href={`/wms/${warehouse.id}/entregas`}>
              <Truck /> Entregas
            </Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href={`/wms/${warehouse.id}/ocorrencias`}>
              <AlertTriangle /> Ocorrências
            </Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href={`/wms/${warehouse.id}/tarefas`}>
              <ListChecks /> Tarefas
            </Link>
          </Button>
          {snapshot.capabilities.includes("estrutura") && (
            <Button onClick={() => setIsAddingStreet(true)}>
              <Plus /> Nova rua
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {FILTER_BANDS.map((band) => (
          <IndicatorChip
            key={band}
            color={EXPIRY_BAND_COLORS[band]}
            label={EXPIRY_BAND_LABELS[band]}
            count={summary.bandCounts[band]}
            isActive={filter === band}
            onClick={() => setFilter(filter === band ? null : band)}
          />
        ))}
        <IndicatorChip
          color="#6366f1"
          label="Estoque baixo"
          count={summary.lowStockIds.size}
          isActive={filter === "low"}
          onClick={() => setFilter(filter === "low" ? null : "low")}
        />
        <IndicatorChip
          color={DIVERGENCE_COLOR}
          label="Endereço acima do saldo"
          count={summary.divergentIds.size}
          isActive={filter === "divergence"}
          onClick={() =>
            setFilter(filter === "divergence" ? null : "divergence")
          }
        />
        {warehouse.addressingMode === "MISTO" && (
          <IndicatorChip
            color="#2563eb"
            label="Picking abaixo do mínimo"
            count={pickingLowShelfIds.size}
            isActive={filter === "picking"}
            onClick={() => setFilter(filter === "picking" ? null : "picking")}
          />
        )}
        <Badge variant="outline">
          Não endereçado: {snapshot.unaddressed.productCount} produtos ·{" "}
          {snapshot.unaddressed.quantity.toLocaleString("pt-BR")} un.
        </Badge>
        <Badge variant="outline">Sem medida: {summary.withoutDimensions}</Badge>
        <Badge variant="outline">
          Bloqueado: {snapshot.losses.blockedQuantity.toLocaleString("pt-BR")}{" "}
          un. · {formatMoney(snapshot.losses.blockedCost)}
        </Badge>
        <Badge variant="outline">
          Perdas no mês: {formatMoney(snapshot.losses.discardedThisMonthCost)}
        </Badge>
      </div>

      <Input
        className="max-w-md"
        placeholder="Buscar produto por nome, código ou código de barras"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />

      <FloorAreasCard snapshot={snapshot} />
      <WarehousePlanCard snapshot={snapshot} />

      {streets.length === 0 && (
        <p className="text-muted-foreground">
          Nenhuma rua ainda. Comece por &quot;Nova rua&quot;.
        </p>
      )}

      {streets.map((street) => {
        const streetRacks = snapshot.racks.filter(
          (rack) => rack.streetId === street.streetId,
        );
        const floorRack =
          streetRacks.length === 1 && streetRacks[0].floorArea
            ? streetRacks[0]
            : null;
        if (floorRack?.floorArea) {
          // Área do processo: vagas de palete no chão, em grade como no piso (e no Órbita Station), não porta-palete.
          const slots = snapshot.cells
            .filter((cell) => cell.rackId === floorRack.id)
            .sort((first, second) => first.position - second.position);
          const placement = floorRack.placement;
          const columns = Math.max(
            1,
            Math.floor(
              (placement?.width ?? FLOOR_SLOT_WIDTH_M) / FLOOR_SLOT_WIDTH_M,
            ),
          );
          const color =
            FLOOR_AREA_COLORS[floorRack.floorArea.type] ?? "#94a3b8";
          return (
            <Card key={street.streetId}>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>{street.streetName}</CardTitle>
                  <p className="text-muted-foreground text-xs">
                    {slots.length} vaga(s) de palete no chão
                    {placement
                      ? ` · ${placement.width} × ${placement.height} m`
                      : ""}
                    . O tamanho da área define as vagas: mude em &quot;Desenhar
                    planta&quot; ou no Órbita Station.
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Apagar as vagas da área"
                  onClick={() =>
                    deleteStreet.mutate(
                      { id: street.streetId },
                      {
                        onSuccess: () =>
                          toast.success("Vagas da área apagadas"),
                        onError: (deleteError) =>
                          toast.error(deleteError.message),
                      },
                    )
                  }
                >
                  <Trash2 />
                </Button>
              </CardHeader>
              <CardContent className="overflow-x-auto pb-4">
                <div
                  className="inline-grid gap-1.5 rounded-lg border-2 p-2"
                  style={{
                    gridTemplateColumns: `repeat(${columns}, minmax(5.5rem, 1fr))`,
                    borderColor: color,
                    backgroundColor: `${color}1a`,
                  }}
                >
                  {slots.map((cell) => renderCell(cell, "h-14 w-full"))}
                </div>
              </CardContent>
            </Card>
          );
        }
        return (
          <Card key={street.streetId}>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>{street.streetName}</CardTitle>
              <div className="flex gap-1">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setAddingToStreet({
                      id: street.streetId,
                      code: street.streetCode,
                      name: street.streetName,
                      nextBuilding:
                        Math.max(
                          0,
                          ...snapshot.racks
                            .filter((rack) => rack.streetId === street.streetId)
                            .map((rack) => rack.building),
                        ) + 1,
                    })
                  }
                >
                  <Plus /> Porta-palete
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Apagar rua"
                  onClick={() =>
                    deleteStreet.mutate(
                      { id: street.streetId },
                      {
                        onSuccess: () => toast.success("Rua apagada"),
                        onError: (deleteError) =>
                          toast.error(deleteError.message),
                      },
                    )
                  }
                >
                  <Trash2 />
                </Button>
              </div>
            </CardHeader>
            <CardContent className="flex gap-3 overflow-x-auto pb-4">
              {snapshot.racks
                .filter((rack) => rack.streetId === street.streetId)
                .map((rack) => (
                  <div
                    key={rack.id}
                    className="shrink-0 rounded-md border-x-4 border-blue-600 px-1"
                  >
                    <div className="mb-1 flex items-center justify-center gap-1">
                      <p className="text-muted-foreground text-xs">
                        {rack.name} · {(rack.widthMm / 1000).toFixed(2)} ×{" "}
                        {(rack.depthMm / 1000).toFixed(2)} ×{" "}
                        {(rack.heightMm / 1000).toFixed(2)} m
                      </p>
                      <button
                        type="button"
                        aria-label={`Apagar ${rack.name}`}
                        className="text-muted-foreground hover:text-destructive"
                        onClick={() =>
                          deleteRack.mutate(
                            { rackId: rack.id },
                            {
                              onSuccess: () =>
                                toast.success(`${rack.name} apagado`),
                              onError: (deleteError) =>
                                toast.error(deleteError.message),
                            },
                          )
                        }
                      >
                        <Trash2 className="size-3" />
                      </button>
                    </div>
                    <div className="flex flex-col-reverse gap-1">
                      {rack.levelHeightsMm.map((_, levelIndex) => (
                        <div
                          key={levelIndex}
                          className="flex gap-1 border-b-4 border-orange-500 pb-1"
                        >
                          {/* Todos os endereços do nível: no espelho do ERP o chão pode ter mais aptos que vãos. */}
                          {snapshot.cells
                            .filter(
                              (cell) =>
                                cell.rackId === rack.id &&
                                cell.level === levelIndex + 1,
                            )
                            .sort(
                              (first, second) =>
                                first.position - second.position,
                            )
                            .map((cell) => renderCell(cell, "h-12 w-20"))}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
            </CardContent>
          </Card>
        );
      })}

      {isEditing && (
        <WarehouseFormDialog
          open
          onOpenChange={setIsEditing}
          initial={{
            id: warehouse.id,
            storeId: warehouse.storeId,
            name: warehouse.name,
            widthM: warehouse.widthM,
            lengthM: warehouse.lengthM,
            ceilingHeightM: warehouse.ceilingHeightM ?? 10,
            branchCode: warehouse.branchCode,
            addressMask: warehouse.addressMask ?? "RUA-PREDIO-NIVEL-APTO",
            addressingMode: warehouse.addressingMode,
            pickingMaxLevel: warehouse.pickingMaxLevel,
          }}
        />
      )}
      {addingToStreet && (
        <AddStreetDialog
          open
          onOpenChange={(isOpen) => !isOpen && setAddingToStreet(null)}
          warehouseId={warehouse.id}
          addressMask={warehouse.addressMask}
          ceilingHeightM={warehouse.ceilingHeightM}
          existingStreet={addingToStreet}
        />
      )}
      {isAddingStreet && (
        <AddStreetDialog
          open
          onOpenChange={setIsAddingStreet}
          warehouseId={warehouse.id}
          addressMask={warehouse.addressMask}
          ceilingHeightM={warehouse.ceilingHeightM}
        />
      )}
      {isSyncingErp && (
        <ErpSyncDialog
          snapshot={snapshot}
          onClose={() => setIsSyncingErp(false)}
        />
      )}
      <AddressCellDialog
        cell={openCell}
        snapshot={snapshot}
        onClose={() => setOpenShelfId(null)}
      />
    </div>
  );
}

function IndicatorChip({
  color,
  label,
  count,
  isActive,
  onClick,
}: {
  color: string;
  label: string;
  count: number;
  isActive: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={isActive}
      className="flex items-center gap-2 rounded-full border px-3 py-1 text-sm"
      style={
        isActive
          ? { backgroundColor: color, borderColor: color, color: "white" }
          : { borderColor: color }
      }
    >
      <span
        className="size-2 rounded-full"
        style={{ backgroundColor: isActive ? "white" : color }}
      />
      {label}: <strong>{count}</strong>
    </button>
  );
}

function summarize(snapshot: WarehouseSnapshot) {
  const itemsByShelf = new Map<string, WarehouseSnapshot["items"]>();
  for (const item of snapshot.items) {
    itemsByShelf.set(item.shelfId, [
      ...(itemsByShelf.get(item.shelfId) ?? []),
      item,
    ]);
  }
  const cellAt = new Map(
    snapshot.cells.map((cell) => [
      `${cell.rackId}:${cell.level}:${cell.position}`,
      cell,
    ]),
  );
  const bandCounts: Record<ExpiryBand, number> = {
    expired: 0,
    critical: 0,
    medium: 0,
    warning: 0,
    ok: 0,
  };
  snapshot.items.forEach((item) => {
    const band = expiryBand(item.expiresAt);
    if (band) bandCounts[band] += 1;
  });
  const lowStockIds = new Set(
    snapshot.products
      .filter(
        (product) => product.minStock > 0 && product.stock <= product.minStock,
      )
      .map((product) => product.id),
  );
  // Endereços somando mais que o saldo: venda ou ajuste que não baixou o endereço (spec wms-p0-fidelidade).
  const divergentIds = new Set(
    snapshot.products
      .filter((product) => product.overAddressedQuantity > 0)
      .map((product) => product.id),
  );
  const addressedProductIds = new Set(
    snapshot.items.map((item) => item.productId),
  );
  const withoutDimensions = snapshot.products.filter(
    (product) =>
      addressedProductIds.has(product.id) &&
      !(product.packWidthMm && product.packHeightMm && product.packDepthMm) &&
      !(product.unitWidthMm && product.unitHeightMm && product.unitDepthMm),
  ).length;
  return {
    itemsByShelf,
    cellAt,
    bandCounts,
    lowStockIds,
    divergentIds,
    withoutDimensions,
  };
}
