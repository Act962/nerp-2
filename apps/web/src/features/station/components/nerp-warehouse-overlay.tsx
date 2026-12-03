"use client";

import { useEffect, useMemo, useState } from "react";
import { Calculator, ExternalLink, Map as MapIcon, Package, PanelLeftClose, PanelLeftOpen, Search, ShoppingCart, Truck, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import type { GalpaoCarga, GalpaoV1 } from "../domain/galpao-v1";
import type { StationEngine } from "../engine/station-engine";
import { useStationWarehouse } from "../hooks/use-station";
import { EXPIRY_COLORS, EXPIRY_LABELS, expiryBandOf, type ExpiryBand } from "../lib/nerp-expiry";
import { productVolume } from "../lib/nerp-box";
import {
  OCCURRENCE_COLORS,
  OCCURRENCE_LABELS,
  OCCURRENCE_ORIGIN_LABELS,
  OCCURRENCE_STATUS_LABELS,
  OCCURRENCE_TYPES,
  formatMoney,
  occurrenceColor,
  occurrenceColorByShelf,
  occurrenceLabel,
  occurrencesByShelf,
  type OccurrenceType,
} from "../lib/nerp-occurrences";
import { computeEfficiency, suggestedEfficiencyInput, type EfficiencyInput } from "../lib/warehouse-efficiency";
import { NerpDockPanel } from "./nerp-dock-panel";
import { NerpPlanEditor } from "./nerp-plan-editor";

type Filter = ExpiryBand | "low" | "divergence" | "picking-low" | "picking-wrong" | `occurrence:${OccurrenceType}` | null;
const PICKING_COLOR = "#2563eb";
const FILTER_BANDS: ExpiryBand[] = ["expired", "critical", "medium", "warning"];
const LOW_STOCK_COLOR = "#818cf8";
const DIVERGENCE_COLOR = "#fb7185";
const timeOf = (stamp: number) => new Date(stamp).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const glass = "sg-panel";

/**
 * Sala NERP (spec 0134): desenha o galpão do WMS do NERP no motor e, com a pessoa dentro da sala, mostra a busca de
 * produto, os indicadores de validade e estoque baixo, o painel do endereço clicado e a calculadora de eficiência.
 */
export function NerpWarehouseOverlay({
  engine,
  roomKey,
  isInside,
  selectedShelfId,
  onSelectShelf,
  selectedLoadId,
  onSelectLoad,
  canEdit,
  onTasksChange,
}: {
  canEdit: boolean;
  /** Tarefas do galpão para a barra de indicadores (spec 0141 do visual game). */
  onTasksChange?: (tasks: GalpaoV1["tasks"] | null) => void;
  engine: StationEngine;
  roomKey: string;
  isInside: boolean;
  selectedShelfId: string | null;
  onSelectShelf: (shelfId: string | null) => void;
  selectedLoadId: string | null;
  onSelectLoad: (loadId: string | null) => void;
}) {
  const { data, message, isOffline, syncedAt } = useStationWarehouse(roomKey, isInside || !!selectedShelfId || !!selectedLoadId);
  const snapshot = data?.snapshot ?? null;
  const tasks = snapshot?.tasks ?? null;
  useEffect(() => {
    onTasksChange?.(tasks);
  }, [onTasksChange, tasks]);
  const [search, setSearch] = useState("");
  const [productId, setProductId] = useState<string | null>(null);
  /** Endereço escolhido na busca (ex.: 01-01-01-01): fica aceso, com o pino, mesmo vazio. */
  const [addressShelfId, setAddressShelfId] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>(null);
  const [isCalculatorOpen, setIsCalculatorOpen] = useState(false);
  const [isPlanEditing, setIsPlanEditing] = useState(false);
  const summary = useMemo(() => (snapshot ? summarize(snapshot) : null), [snapshot]);

  const highlightShelfIds = useMemo(() => {
    if (addressShelfId) return new Set([addressShelfId]);
    if (!snapshot || !summary || (!productId && !filter)) return null;
    if (filter === "picking-low") return summary.pickingLowShelfIds;
    if (filter === "picking-wrong") return summary.pickingWrongShelfIds;
    if (filter?.startsWith("occurrence:")) {
      const type = filter.slice("occurrence:".length);
      return new Set(
        [...summary.occurrencesByShelf.entries()]
          .filter(([shelfId, occurrences]) => occurrences.some((occurrence) => occurrence.type === type) && (!productId || snapshot.items.some((item) => item.shelfId === shelfId && item.productId === productId)))
          .map(([shelfId]) => shelfId),
      );
    }
    const now = new Date();
    return new Set(
      snapshot.items
        .filter((item) => (productId ? item.productId === productId : true))
        .filter((item) => {
          if (filter === "low") return summary.lowStockIds.has(item.productId);
          if (filter === "divergence") return summary.divergentIds.has(item.productId);
          return filter ? expiryBandOf(item.expiresAt, now) === filter : true;
        })
        .map((item) => item.shelfId),
    );
  }, [snapshot, summary, productId, filter, addressShelfId]);

  useEffect(() => {
    engine.setNerpWarehouse(
      snapshot
        ? {
            roomKey,
            snapshot,
            view: { highlightShelfIds: null, selectedShelfId: null, pinnedShelfId: null },
            qrBaseUrl: data?.nerpWarehouseUrl ?? null,
            operatorLooks: data?.operatorLooks ?? {},
          }
        : null,
    );
  }, [engine, roomKey, snapshot, data?.nerpWarehouseUrl, data?.operatorLooks]);

  // O pino só aparece no endereço achado pela busca: com o produto buscado nele. Clique num endereço mostra só o contorno.
  const pinnedShelfId = useMemo(() => {
    if (addressShelfId && selectedShelfId === addressShelfId) return addressShelfId;
    return productId && selectedShelfId && snapshot?.items.some((item) => item.shelfId === selectedShelfId && item.productId === productId) ? selectedShelfId : null;
  }, [addressShelfId, productId, selectedShelfId, snapshot]);

  useEffect(() => {
    engine.setNerpWarehouseView({ highlightShelfIds, selectedShelfId, pinnedShelfId, colorByShelfId: summary?.occurrenceColors ?? null });
  }, [engine, highlightShelfIds, selectedShelfId, pinnedShelfId, snapshot, summary]);

  useEffect(() => () => engine.setNerpWarehouse(null), [engine]);

  const selectedLoad = snapshot?.loads?.find((load) => load.id === selectedLoadId) ?? null;
  const loadPanel = selectedLoad && (
    <DockLoadPanel
      load={selectedLoad}
      dockName={snapshot?.areas.find((area) => area.id === selectedLoad.dockId)?.name ?? null}
      deliveriesUrl={data?.nerpWarehouseUrl ? `${data.nerpWarehouseUrl}/entregas` : null}
      onClose={() => onSelectLoad(null)}
    />
  );
  if (!snapshot || !summary) {
    if (!isInside) return loadPanel || null;
    return (
      <div className={`pointer-events-auto absolute left-1/2 top-20 z-20 -translate-x-1/2 px-4 py-2 text-sm ${glass}`}>
        {message ?? "Lendo o galpão…"}
      </div>
    );
  }

  const searchTerm = search.trim().toLowerCase();
  const isChosen = Boolean(productId || addressShelfId);
  const results = searchTerm.length >= 2
    ? snapshot.products.filter((product) => [product.name, product.barcode, product.sku].some((field) => field?.toLowerCase().includes(searchTerm))).slice(0, 8)
    : [];
  // Endereço por código: "01-01-01-01", "01010101" ou só o começo ("01-02"). Compara sem separadores.
  const addressTerm = addressKeyOf(searchTerm);
  const addressResults = addressTerm.length >= 2 ? snapshot.cells
          .filter((cell) => addressKeyOf(cell.address).startsWith(addressTerm))
          .sort((first, second) => first.address.localeCompare(second.address))
          .slice(0, 8) : [];
  const itemsByShelf = new Map<string, number>();
  snapshot.items.forEach((item) => itemsByShelf.set(item.shelfId, (itemsByShelf.get(item.shelfId) ?? 0) + 1));

  const chooseAddress = (cell: GalpaoV1["cells"][number]) => {
    setProductId(null);
    setAddressShelfId(cell.shelfId);
    setSearch(cell.address);
    onSelectShelf(cell.shelfId);
    engine.focusNerpCell(cell.shelfId);
  };
  const clearSearch = () => {
    setSearch("");
    setProductId(null);
    setAddressShelfId(null);
  };

  // FEFO: o endereço com a validade mais próxima vem primeiro.
  const chooseProduct = (chosenId: string) => {
    setAddressShelfId(null);
    setProductId(chosenId);
    setSearch(snapshot.products.find((product) => product.id === chosenId)?.name ?? "");
    const first = snapshot.items
      .filter((item) => item.productId === chosenId)
      .sort((first, second) => (first.expiresAt ?? "9999").localeCompare(second.expiresAt ?? "9999"))[0];
    if (first) {
      onSelectShelf(first.shelfId);
      engine.focusNerpCell(first.shelfId);
    }
  };

  const selectedItems = selectedShelfId ? snapshot.items.filter((item) => item.shelfId === selectedShelfId) : [];
  const selectedCell = snapshot.cells.find((cell) => cell.shelfId === selectedShelfId);
  const selectedOccurrences = selectedShelfId ? (summary.occurrencesByShelf.get(selectedShelfId) ?? []) : [];
  const productsById = new Map(snapshot.products.map((product) => [product.id, product]));
  const selectedLevelMaxKg = selectedCell ? (snapshot.racks.find((rack) => rack.id === selectedCell.rackId)?.levelMaxWeightsKg?.[selectedCell.level - 1] ?? null) : null;

  const cellPanel = selectedCell && (
    <div className="sg-popup pointer-events-auto absolute right-4 top-20 z-20 w-80 space-y-3 p-4">
      <div className="flex items-start justify-between">
        <div className="space-y-1">
          <p className="sg-heading">Endereço</p>
          <p className="sg-address">{selectedCell.address}</p>
          {selectedCell.role && <span className="sg-tag">{selectedCell.role === "PICKING" ? "Picking" : "Pulmão"}</span>}
          {selectedLevelMaxKg !== null && <p className="text-xs text-white/60">Carga máxima do nível: {selectedLevelMaxKg.toLocaleString("pt-BR")} kg</p>}
          {selectedCell?.role === "PULMAO" && <p className="text-xs text-white/60">Pulmão (reserva para repor o picking)</p>}
          {selectedCell?.role === "PICKING" && (
            <p className="text-xs" style={{ color: PICKING_COLOR }}>
              Picking de {selectedCell.fixedProductId ? (productsById.get(selectedCell.fixedProductId)?.name ?? "produto") : "nenhum produto (livre)"}
              {selectedCell.pickingMinQty != null && selectedCell.pickingMaxQty != null ? ` · repõe abaixo de ${selectedCell.pickingMinQty.toLocaleString("pt-BR")}, até ${selectedCell.pickingMaxQty.toLocaleString("pt-BR")}` : ""}
              {summary.pickingLowShelfIds.has(selectedCell.shelfId) ? " · abaixo do mínimo" : ""}
            </p>
          )}
        </div>
        <button type="button" aria-label="Fechar" onClick={() => onSelectShelf(null)}>
          <X className="size-4 text-white/60" />
        </button>
      </div>
      {selectedItems.length === 0 && <p className="text-sm text-white/60">Endereço vazio.</p>}
      {selectedOccurrences.map((occurrence) => (
        <div key={occurrence.id} className="space-y-0.5 rounded-xl bg-white/5 p-2 text-xs">
          <p className="flex items-center gap-2">
            <span className="rounded-full px-2 py-0.5 font-medium text-white" style={{ backgroundColor: occurrenceColor(occurrence.type) }}>
              {occurrenceLabel(occurrence.type)} · {occurrence.quantity.toLocaleString("pt-BR")}
            </span>
            <span className="text-white/70">{OCCURRENCE_STATUS_LABELS[occurrence.status] ?? occurrence.status}</span>
          </p>
          <p className="text-white/70">
            Achado em: {OCCURRENCE_ORIGIN_LABELS[occurrence.origin] ?? occurrence.origin} · {formatMoney(occurrence.totalCost)}
            {occurrence.reportedByFirstName ? ` · por ${occurrence.reportedByFirstName}` : ""} em {new Date(occurrence.reportedAt).toLocaleDateString("pt-BR")}
          </p>
        </div>
      ))}
      {selectedItems.map((item) => {
        const product = productsById.get(item.productId);
        const band = expiryBandOf(item.expiresAt, new Date());
        const boxes = product?.packQty ? Math.ceil(item.quantity / product.packQty) : null;
        return (
          <div key={item.id} className="flex gap-3 rounded-xl bg-white/5 p-2">
            <ProductPhoto imageUrl={product?.imageUrl ?? null} name={product?.name ?? "Produto"} />
            <div className="min-w-0 space-y-0.5 text-xs">
              <p className="truncate text-sm font-medium">{product?.name ?? "Produto"}</p>
              {product?.supplierName && <p className="truncate text-white/70">Fornecedor: {product.supplierName}</p>}
              {product?.barcode && <p className="text-white/60">EAN {product.barcode}</p>}
              <p>
                {item.quantity.toLocaleString("pt-BR")} {product?.unit ?? "UN"}
                {boxes !== null && ` · ${boxes} cx`}
                {item.lot && ` · lote ${item.lot}`}
              </p>
              {band && item.expiresAt && (
                <span className="inline-block rounded-full px-2 py-0.5 font-medium text-white" style={{ backgroundColor: EXPIRY_COLORS[band] }}>
                  {new Date(item.expiresAt).toLocaleDateString("pt-BR")} · {EXPIRY_LABELS[band]}
                </span>
              )}
              {product && summary.lowStockIds.has(product.id) && <p style={{ color: LOW_STOCK_COLOR }}>Estoque baixo na filial ({product.stock} de mínimo {product.minStock})</p>}
              {product && summary.divergentIds.has(product.id) && (
                <p style={{ color: DIVERGENCE_COLOR }}>
                  Os endereços somam {product.addressedQuantity.toLocaleString("pt-BR")}, o saldo é {product.stock.toLocaleString("pt-BR")}: confira no WMS
                </p>
              )}
              {!productVolume(product).hasDimensions && <p className="text-warning">Sem medida no cadastro: caixa padrão</p>}
            </div>
          </div>
        );
      })}
      {data?.nerpSalesOrderUrl && selectedItems.length > 0 && (
        <a className="sg-btn sg-danger sg-btn-sm w-full" href={data.nerpSalesOrderUrl} target="_blank" rel="noreferrer">
          <ShoppingCart className="size-4" /> Abrir Força de Vendas
        </a>
      )}
      {data?.nerpWarehouseUrl && (
        <a className="sg-btn sg-ghost sg-btn-sm w-full" href={selectedOccurrences.length > 0 ? `${data.nerpWarehouseUrl}/ocorrencias` : data.nerpWarehouseUrl} target="_blank" rel="noreferrer">
          <ExternalLink className="size-4" /> {selectedOccurrences.length > 0 ? "Abrir ocorrências no WMS" : "Abrir no WMS"}
        </a>
      )}
    </div>
  );
  // Fora da sala só os painéis do que foi clicado: o endereço ou a carga da doca.
  if (!isInside) return cellPanel || loadPanel || null;

  // Editor da planta (spec 0138): só quem edita a estação. O editor mexe nas áreas do processo (recebimento, separação,
  // expedição, avarias, vencidos), que o galpão nativo e o espelho do ERP aceitam (capacidade `areas`, spec wms-areas-padrao).
  const canEditPlan = canEdit && isInside && snapshot.capabilities.includes("areas");
  if (isPlanEditing && canEditPlan) {
    return <NerpPlanEditor engine={engine} roomKey={roomKey} snapshot={snapshot} onClose={() => setIsPlanEditing(false)} />;
  }

  return (
    <>
      <div className="pointer-events-none absolute inset-x-0 top-20 z-20 flex flex-col items-center gap-2 px-4">
        <div className={`pointer-events-auto relative w-full max-w-md ${glass}`}>
          <div className="flex items-center gap-2 px-3">
            <Search className="size-4 text-white/60" />
            <Input
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setProductId(null);
                setAddressShelfId(null);
              }}
              placeholder="Buscar produto ou endereço (nome, código de barras, 01-01-01-01)"
              className="h-10 border-0 bg-transparent text-white placeholder:text-white/50 focus-visible:ring-0"
            />
            {(search || isChosen) && (
              <button type="button" aria-label="Limpar busca" onClick={clearSearch}>
                <X className="size-4 text-white/60" />
              </button>
            )}
          </div>
          {addressResults.length > 0 && !isChosen && (
            <div className="border-t border-white/10 py-1">
              {addressResults.map((cell) => (
                <button key={cell.shelfId} type="button" className="flex w-full items-center justify-between px-3 py-1.5 text-left text-sm hover:bg-white/10" onClick={() => chooseAddress(cell)}>
                  <span className="font-mono">Endereço {cell.address}</span>
                  <span className="text-xs text-white/50">{itemsByShelf.get(cell.shelfId) ? `${itemsByShelf.get(cell.shelfId)} lote(s)` : "vazio"}</span>
                </button>
              ))}
            </div>
          )}
          {results.length > 0 && !isChosen && (
            <div className="border-t border-white/10 py-1">
              {results.map((product) => (
                <button key={product.id} type="button" className="flex w-full items-center justify-between px-3 py-1.5 text-left text-sm hover:bg-white/10" onClick={() => chooseProduct(product.id)}>
                  <span className="truncate">{product.name}</span>
                  <span className="text-xs text-white/50">{product.addressedQuantity.toLocaleString("pt-BR")} {product.unit}</span>
                </button>
              ))}
            </div>
          )}
          {searchTerm.length >= 2 && results.length === 0 && addressResults.length === 0 && !isChosen && (
            <p className="border-t border-white/10 px-3 py-2 text-xs text-white/60">Nenhum produto ou endereço com esse texto.</p>
          )}
        </div>

      </div>

      <WarehouseSidePanel
        snapshot={snapshot}
        summary={summary}
        filter={filter}
        onFilter={setFilter}
        isOffline={isOffline}
        syncedAt={syncedAt}
        outsideRackCount={engine.nerpOutsideRackCount}
        onOpenCalculator={() => setIsCalculatorOpen(!isCalculatorOpen)}
        docks={<NerpDockPanel roomKey={roomKey} />}
        onEditPlan={
          canEditPlan
            ? () => {
                onSelectShelf(null);
                onSelectLoad(null);
                setIsCalculatorOpen(false);
                setIsPlanEditing(true);
              }
            : null
        }
      />

      {cellPanel}

      {loadPanel}
      {isCalculatorOpen && <EfficiencyCalculator snapshot={snapshot} onClose={() => setIsCalculatorOpen(false)} />}
    </>
  );
}

/** Carga conferida no NERP × só pedidos vinculados (spec 0135, RF-4). */
function loadConfirmationLabel(load: GalpaoCarga) {
  if (!load.isLoadConfirmed) return "Pedidos vinculados, carga ainda não conferida";
  const time = load.loadedAt ? ` às ${timeOf(new Date(load.loadedAt).getTime())}` : "";
  return `Carga conferida${load.loadedByFirstName ? ` por ${load.loadedByFirstName}` : ""}${time}`;
}

const LOAD_STATUS_LABELS: Record<string, string> = { AT_DOCK: "Na doca", LOADING: "Carregando", LOADED: "Carregado" };
const VEHICLE_KIND_LABELS: Record<string, string> = { VAN: "Van", BAU: "Baú", TRUCK: "Truck", CARRETA: "Carreta" };

/** Carga do caminhão clicado na doca (spec 0134, seção 8): o que o Órbita recebe do NERP, sem telefone nem documento. */
function DockLoadPanel({ load, dockName, deliveriesUrl, onClose }: { load: GalpaoCarga; dockName: string | null; deliveriesUrl: string | null; onClose: () => void }) {
  const capacity = load.vehicle.capacityKg;
  return (
    <div className={`pointer-events-auto absolute right-4 top-20 z-20 w-80 space-y-3 p-4 ${glass}`}>
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs uppercase tracking-wider text-white/60">{dockName ?? "Doca"} · {LOAD_STATUS_LABELS[load.status] ?? load.status}</p>
          <p className="flex items-center gap-2 font-mono text-lg font-semibold">
            <Truck className="size-4" /> {load.vehicle.plate}
          </p>
          <p className="text-xs text-white/70">
            {VEHICLE_KIND_LABELS[load.vehicle.kind] ?? load.vehicle.kind} ·{" "}
            {load.driver?.firstName ? `${load.driver.firstName} · ${load.driver.employment === "TERCEIRO" ? "terceiro" : "CLT"}` : "sem motorista"}
          </p>
          <p className="text-xs text-white/80">{loadConfirmationLabel(load)}</p>
          <p className={`text-xs ${capacity !== null && load.weightKg > capacity ? "text-destructive" : "text-white/60"}`}>
            {load.weightKg.toLocaleString("pt-BR")} kg{capacity ? ` de ${capacity.toLocaleString("pt-BR")} kg` : ""}
          </p>
        </div>
        <button type="button" aria-label="Fechar" onClick={onClose}>
          <X className="size-4 text-white/60" />
        </button>
      </div>
      <div className="max-h-48 space-y-1 overflow-y-auto">
        {load.sales.length === 0 && <p className="text-sm text-white/60">Nenhum pedido na carga ainda.</p>}
        {load.sales.map((sale) => (
          <p key={sale.saleNumber} className="rounded-lg bg-white/5 px-2 py-1 text-xs">
            Pedido #{sale.saleNumber} · {sale.customerFirstName ?? "Consumidor"}
          </p>
        ))}
      </div>
      {deliveriesUrl && (
        <a className="sg-btn sg-ghost sg-btn-sm w-full" href={deliveriesUrl} target="_blank" rel="noreferrer">
          <ExternalLink className="size-4" /> Abrir no WMS
        </a>
      )}
    </div>
  );
}

const TASK_TYPE_LABELS: Record<string, string> = {
  SEPARACAO: "Separação",
  CONFERENCIA: "Conferência",
  ARMAZENAGEM: "Armazenagem",
  REPOSICAO: "Reposição",
  CARREGAMENTO: "Carregamento",
  MOVIMENTACAO: "Movimentação",
  INVENTARIO: "Inventário",
};

/** Foto do produto vinda do NERP; sem foto, ou com o link quebrado, um ícone de caixa no lugar. */
function ProductPhoto({ imageUrl, name }: { imageUrl: string | null; name: string }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  if (!imageUrl || failedUrl === imageUrl) {
    return (
      <div className="grid size-16 shrink-0 place-items-center rounded-lg bg-white/10" aria-label={`${name} sem foto`}>
        <Package className="size-7 text-white/50" />
      </div>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={imageUrl} alt={name} className="size-16 shrink-0 rounded-lg bg-white object-contain" onError={() => setFailedUrl(imageUrl)} />;
}

const PANEL_COLLAPSED_KEY = "station:painel-galpao-recolhido";

function readCollapsed() {
  try {
    return window.localStorage.getItem(PANEL_COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * Painel lateral do galpão: estado do dado, filtros (validade, estoque, ocorrências), tarefas e eficiência, em seções
 * e recolhível. Recolhido, vira um botão que mostra o filtro ligado e o aviso de conexão. Lembra a escolha neste
 * navegador.
 */
function WarehouseSidePanel({
  snapshot,
  summary,
  filter,
  onFilter,
  isOffline,
  syncedAt,
  outsideRackCount,
  onOpenCalculator,
  docks,
  onEditPlan,
}: {
  snapshot: GalpaoV1;
  summary: ReturnType<typeof summarize>;
  filter: Filter;
  onFilter: (filter: Filter) => void;
  isOffline: boolean;
  syncedAt: number | null;
  outsideRackCount: number;
  onOpenCalculator: () => void;
  /** Aba Docas (spec 0140): encostar e liberar veículo. */
  docks: React.ReactNode;
  onEditPlan: (() => void) | null;
}) {
  const [isCollapsed, setIsCollapsed] = useState(readCollapsed);
  const [tab, setTab] = useState<SidePanelTab>("galpao");
  const toggle = (next: boolean) => {
    setIsCollapsed(next);
    try {
      window.localStorage.setItem(PANEL_COLLAPSED_KEY, next ? "1" : "0");
    } catch {
      // Sem armazenamento (aba anônima): só não lembra a escolha.
    }
  };
  const toggleFilter = (value: Exclude<Filter, null>) => onFilter(filter === value ? null : value);
  const statusText = isOffline
    ? `Sem conexão com o servidor${syncedAt ? `: dados de ${timeOf(syncedAt)}` : ""}`
    : syncedAt
      ? `Atualizado às ${timeOf(syncedAt)}`
      : "Lendo o galpão…";
  const activeFilterLabel = filter ? filterLabel(filter) : null;

  if (isCollapsed) {
    return (
      <div className="pointer-events-auto absolute left-4 top-24 z-20 flex flex-col items-start gap-1.5">
        <button type="button" onClick={() => toggle(false)} className={`flex items-center gap-2 px-3 py-2 text-xs ${glass}`} aria-label="Abrir painel do galpão">
          <PanelLeftOpen className="size-4" /> Galpão
          {isOffline && <span className="size-2 rounded-full bg-warning" aria-label="Sem conexão" />}
        </button>
        {activeFilterLabel && (
          <button type="button" onClick={() => onFilter(null)} className={`flex items-center gap-1 px-3 py-1 text-[11px] ${glass}`}>
            Filtro: {activeFilterLabel} <X className="size-3" />
          </button>
        )}
      </div>
    );
  }

  const tasks = snapshot.tasks;
  const working = [...new Set(tasks.inProgress.map((task) => task.assigneeFirstName ?? "?"))];
  return (
    <aside className={`pointer-events-auto absolute left-4 top-24 z-20 flex max-h-[calc(100dvh-8rem)] w-72 flex-col ${glass}`}>
      <div className="flex items-start justify-between gap-2 px-4 py-3">
        <div className="min-w-0">
          <p className="text-sm font-black uppercase tracking-wide">Galpão</p>
          <p className={`text-[11px] ${isOffline ? "text-warning" : "sg-muted"}`}>
            {statusText}
            {snapshot.source === "ERP" && ` · espelho do ERP${snapshot.sourceSyncedAt ? ` de ${timeOf(new Date(snapshot.sourceSyncedAt).getTime())}` : ""}`}
          </p>
        </div>
        <button type="button" onClick={() => toggle(true)} aria-label="Recolher painel do galpão" className="sg-muted hover:text-white">
          <PanelLeftClose className="size-4" />
        </button>
      </div>
      <div className="sg-tabs" role="tablist" aria-label="Painel do galpão">
        {SIDE_PANEL_TABS.map((option) => (
          <button key={option.key} type="button" role="tab" className="sg-tab" aria-selected={tab === option.key} onClick={() => setTab(option.key)}>
            {option.label}
          </button>
        ))}
      </div>

      {tab === "docas" && <div className="overflow-y-auto px-3 py-3">{docks}</div>}

      {tab === "tarefas" && (
        <div className="space-y-2 overflow-y-auto px-4 py-3">
          {tasks.pendingByType.length === 0 && working.length === 0 && tasks.doneTodayByAssignee.length === 0 && (
            <p className="sg-muted text-xs">Nenhuma tarefa hoje.</p>
          )}
          {tasks.pendingByType.map((queue) => (
            <InfoRow
              key={queue.type}
              label={`${TASK_TYPE_LABELS[queue.type] ?? queue.type} na fila`}
              value={`${queue.pending}${queue.late ? ` · ${queue.late} atrasada(s)` : ""}`}
              isWarning={queue.late > 0}
            />
          ))}
          {working.length > 0 && <InfoRow label="Trabalhando agora" value={working.join(", ")} />}
          {tasks.doneTodayByAssignee.length > 0 && (
            <InfoRow label="Feitas hoje" value={tasks.doneTodayByAssignee.map((row) => `${row.assigneeFirstName ?? "?"} ${row.done}`).join(" · ")} />
          )}
          <p className="sg-muted text-[10px] leading-snug">
            Quem tem tarefa aparece no endereço (pelo QR lido, ou estimado no destino). Os demais estão em posição ilustrativa.
          </p>
        </div>
      )}

      {tab === "galpao" && (
      <div className="space-y-4 overflow-y-auto px-4 py-3">
        <PanelSection title="Validade">
          {FILTER_BANDS.map((band) => (
            <FilterRow key={band} color={EXPIRY_COLORS[band]} label={EXPIRY_LABELS[band]} count={summary.bandCounts[band]} isActive={filter === band} onClick={() => toggleFilter(band)} />
          ))}
        </PanelSection>

        <PanelSection title="Estoque">
          <FilterRow color={LOW_STOCK_COLOR} label="Estoque baixo" count={summary.lowStockIds.size} isActive={filter === "low"} onClick={() => toggleFilter("low")} />
          <FilterRow color={DIVERGENCE_COLOR} label="Endereço acima do saldo" count={summary.divergentIds.size} isActive={filter === "divergence"} onClick={() => toggleFilter("divergence")} />
          <InfoRow label="Não endereçado" value={`${snapshot.unaddressed.productCount} produtos`} />
        </PanelSection>

        {snapshot.warehouse.addressingMode === "MISTO" && (
          <PanelSection title="Picking">
            <FilterRow color={PICKING_COLOR} label="Abaixo do mínimo" count={summary.pickingLowShelfIds.size} isActive={filter === "picking-low"} onClick={() => toggleFilter("picking-low")} />
            <FilterRow color={DIVERGENCE_COLOR} label="Fora do lugar" count={summary.pickingWrongShelfIds.size} isActive={filter === "picking-wrong"} onClick={() => toggleFilter("picking-wrong")} />
            <InfoRow label="Picking até o nível" value={String(snapshot.warehouse.pickingMaxLevel ?? 1)} />
          </PanelSection>
        )}

        <PanelSection title="Ocorrências">
          {OCCURRENCE_TYPES.every((type) => summary.occurrenceCounts[type] === 0) && <p className="text-[11px] text-white/50">Nenhuma ocorrência aberta.</p>}
          {OCCURRENCE_TYPES.filter((type) => summary.occurrenceCounts[type] > 0).map((type) => (
            <FilterRow
              key={type}
              color={OCCURRENCE_COLORS[type]}
              label={OCCURRENCE_LABELS[type]}
              count={summary.occurrenceCounts[type]}
              isActive={filter === `occurrence:${type}`}
              onClick={() => toggleFilter(`occurrence:${type}`)}
            />
          ))}
          {snapshot.losses && (
            <>
              <InfoRow label="Bloqueado" value={formatMoney(snapshot.losses.blockedCost)} />
              <InfoRow label="Perdas no mês" value={formatMoney(snapshot.losses.discardedThisMonthCost)} />
            </>
          )}
        </PanelSection>

        <button type="button" className="sg-btn sg-ghost sg-btn-sm w-full" onClick={onOpenCalculator}>
          <Calculator className="size-3.5" /> Eficiência do espaço
        </button>
        {onEditPlan && (
          <button type="button" className="sg-btn sg-ghost sg-btn-sm w-full" onClick={onEditPlan}>
            <MapIcon className="size-3.5" /> Editar planta
          </button>
        )}

        {outsideRackCount > 0 && (
          <p className="text-[11px] text-warning">
            A sala é menor que o galpão: {outsideRackCount} {outsideRackCount === 1 ? "porta-palete passa" : "porta-paletes passam"} da parede. Aumente a sala na planta livre.
          </p>
        )}
      </div>
      )}
    </aside>
  );
}

function filterLabel(filter: Exclude<Filter, null>) {
  if (filter === "low") return "Estoque baixo";
  if (filter === "divergence") return "Endereço acima do saldo";
  if (filter === "picking-low") return "Picking abaixo do mínimo";
  if (filter === "picking-wrong") return "Picking fora do lugar";
  if (filter.startsWith("occurrence:")) return OCCURRENCE_LABELS[filter.slice("occurrence:".length) as OccurrenceType];
  return EXPIRY_LABELS[filter as ExpiryBand];
}

type SidePanelTab = "galpao" | "docas" | "tarefas";
const SIDE_PANEL_TABS: { key: SidePanelTab; label: string }[] = [
  { key: "galpao", label: "Galpão" },
  { key: "docas", label: "Docas" },
  { key: "tarefas", label: "Tarefas" },
];

function PanelSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-1.5">
      <p className="sg-heading">{title}</p>
      {children}
    </section>
  );
}

function InfoRow({ label, value, isWarning = false }: { label: string; value: string; isWarning?: boolean }) {
  return (
    <p className="flex items-baseline justify-between gap-2 px-2 py-0.5 text-xs">
      <span className="text-white/70">{label}</span>
      <span className={`text-right ${isWarning ? "text-warning" : "text-white"}`}>{value}</span>
    </p>
  );
}

function FilterRow({ color, label, count, isActive, onClick }: { color: string; label: string; count: number; isActive: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={isActive}
      onClick={onClick}
      // Filtro sem nenhum endereço apagaria o galpão inteiro: fica desligado até ter o que mostrar.
      disabled={count === 0 && !isActive}
      className="sg-row"
      style={isActive ? { background: color } : undefined}
    >
      <span className="sg-dot" style={{ backgroundColor: isActive ? "white" : color, color: isActive ? "white" : color }} />
      <span className="flex-1">{label}</span>
      <span className="sg-pill">{count}</span>
    </button>
  );
}

const EFFICIENCY_FIELDS: { key: keyof EfficiencyInput; label: string; unit: string }[] = [
  { key: "totalAreaM2", label: "Área total", unit: "m²" },
  { key: "usedAreaM2", label: "Área utilizada", unit: "m²" },
  { key: "averageHeightM", label: "Altura média ocupada", unit: "m" },
  { key: "maxHeightM", label: "Altura máxima", unit: "m" },
];

function EfficiencyCalculator({ snapshot, onClose }: { snapshot: GalpaoV1; onClose: () => void }) {
  const suggested = useMemo(() => suggestedEfficiencyInput(snapshot), [snapshot]);
  const [values, setValues] = useState<EfficiencyInput>(suggested);
  const result = computeEfficiency(values);

  return (
    <div className={`pointer-events-auto absolute bottom-24 left-1/2 z-20 w-[min(92vw,26rem)] -translate-x-1/2 space-y-3 p-4 ${glass}`}>
      <div className="flex items-center justify-between">
        <p className="font-semibold">Eficiência de espaço do galpão</p>
        <button type="button" aria-label="Fechar calculadora" onClick={onClose}>
          <X className="size-4 text-white/60" />
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {EFFICIENCY_FIELDS.map((field) => (
          <label key={field.key} className="space-y-1 text-xs text-white/70">
            {field.label} ({field.unit})
            <Input
              type="number"
              min={0}
              step="0.1"
              value={values[field.key]}
              onChange={(event) => setValues((current) => ({ ...current, [field.key]: Number(event.target.value) }))}
              className="h-8 border-white/20 bg-black/40 text-white"
            />
          </label>
        ))}
      </div>
      {result ? (
        <div className="grid grid-cols-3 gap-2 text-center">
          <Metric label="Área" value={result.areaPercent} />
          <Metric label="Vertical" value={result.verticalPercent} />
          <Metric label="Geral" value={result.overallPercent} isMain />
        </div>
      ) : (
        <p className="text-xs text-white/60">Preencha a área total e a altura máxima.</p>
      )}
      <p className="text-[11px] text-white/60">
        Valores sugeridos a partir do galpão; troque para simular. Eficiência alta indica bom uso do espaço; se estiver baixa, revise o layout e a verticalização.
      </p>
      <button type="button" className="text-[11px] text-white/70 underline" onClick={() => setValues(suggested)}>
        Voltar aos valores do galpão
      </button>
    </div>
  );
}

function Metric({ label, value, isMain }: { label: string; value: number; isMain?: boolean }) {
  return (
    <div className={`rounded-xl p-2 ${isMain ? "bg-primary/30" : "bg-white/5"}`}>
      <p className="text-[11px] text-white/60">{label}</p>
      <p className="text-lg font-semibold">{value.toFixed(1)}%</p>
    </div>
  );
}

/** Endereço sem separadores e em maiúsculas: "01-01-01-01" e "01010101" viram a mesma chave. */
const addressKeyOf = (value: string) => value.replace(/[^0-9a-z]/gi, "").toUpperCase();

function summarize(snapshot: GalpaoV1) {
  const now = new Date();
  const bandCounts: Record<ExpiryBand, number> = { expired: 0, critical: 0, medium: 0, warning: 0, ok: 0 };
  snapshot.items.forEach((item) => {
    const band = expiryBandOf(item.expiresAt, now);
    if (band) bandCounts[band] += 1;
  });
  const lowStockIds = new Set(snapshot.products.filter((product) => product.minStock > 0 && product.stock <= product.minStock).map((product) => product.id));
  const divergentIds = new Set(snapshot.products.filter((product) => (product.overAddressedQuantity ?? 0) > 0).map((product) => product.id));
  const byShelf = occurrencesByShelf(snapshot);
  const occurrenceCounts = Object.fromEntries(
    OCCURRENCE_TYPES.map((type) => [type, (snapshot.occurrences ?? []).filter((occurrence) => occurrence.type === type).length]),
  ) as Record<OccurrenceType, number>;
  // Picking (spec 0139): abaixo do mínimo pelo saldo do produto fixo; fora do lugar = lote de outro produto no picking.
  const pickingLowShelfIds = new Set<string>();
  const pickingWrongShelfIds = new Set<string>();
  snapshot.cells.forEach((cell) => {
    if (cell.role !== "PICKING" || !cell.fixedProductId) return;
    const items = snapshot.items.filter((item) => item.shelfId === cell.shelfId);
    const balance = items.filter((item) => item.productId === cell.fixedProductId).reduce((total, item) => total + item.quantity, 0);
    if (cell.pickingMinQty != null && balance < cell.pickingMinQty) pickingLowShelfIds.add(cell.shelfId);
    if (items.some((item) => item.productId !== cell.fixedProductId)) pickingWrongShelfIds.add(cell.shelfId);
  });
  return { bandCounts, lowStockIds, divergentIds, occurrencesByShelf: byShelf, occurrenceColors: occurrenceColorByShelf(byShelf), occurrenceCounts, pickingLowShelfIds, pickingWrongShelfIds };
}
