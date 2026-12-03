"use client";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import type { DeliveryLoadView } from "@/features/wms/adapters/nativo/cargas";
import { Truck, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import {
  useAddSalesToLoad,
  useAdvanceLoad,
  useCancelLoad,
  useDeliveryLoads,
  useDrivers,
  useLoadableSales,
  useOpenLoad,
  useRemoveSaleFromLoad,
  useVehicles,
  useGeneratePicking,
} from "../hooks/use-wms";
import { VEHICLE_KIND_LABELS } from "./fleet-manager";

export const LOAD_STATUS_LABELS = {
  AT_DOCK: "Na doca",
  LOADING: "Carregando",
  LOADED: "Carregado",
  DISPATCHED: "Saiu para entrega",
  DELIVERED: "Entregue",
  CANCELLED: "Cancelada",
} as const;
const NEXT_ACTION_LABELS: Partial<
  Record<keyof typeof LOAD_STATUS_LABELS, string>
> = {
  AT_DOCK: "Começar a carregar",
  LOADING: "Terminar carga",
  LOADED: "Saiu para entrega",
  DISPATCHED: "Marcar entregue",
};
const NO_DRIVER = "__none__";

// Entregas do galpão (spec wms-entregas): uma coluna por doca, com a carga aberta nela (veículo, motorista, pedidos,
// peso contra a capacidade) e as cargas que saíram hoje.
export function DeliveriesBoard({ warehouseId }: { warehouseId: string }) {
  const { data, isLoading } = useDeliveryLoads(warehouseId);
  const [openingDockId, setOpeningDockId] = useState<string | null>(null);
  const [addingToLoad, setAddingToLoad] = useState<DeliveryLoadView | null>(
    null,
  );

  if (isLoading) return <Spinner />;
  if (!data) return null;
  if (data.docks.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        Nenhuma doca na planta. Em &quot;Desenhar planta&quot;, desenhe as docas
        como área de saída com o nome &quot;Doca 1&quot;, &quot;Doca 2&quot;…
      </p>
    );
  }
  const loadByDock = new Map(data.openLoads.map((load) => [load.dockId, load]));

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {data.docks.map((dock) => {
          const load = loadByDock.get(dock.id);
          return (
            <Card
              key={dock.id}
              className={load ? "border-primary/50" : undefined}
            >
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center justify-between text-base">
                  {dock.name}
                  {load && <Badge>{LOAD_STATUS_LABELS[load.status]}</Badge>}
                </CardTitle>
              </CardHeader>
              <CardContent>
                {load ? (
                  <LoadCard
                    load={load}
                    progress={load.progress}
                    canRunTasks={data.canRunTasks}
                    onAddSales={() => setAddingToLoad(load)}
                  />
                ) : (
                  <Button
                    variant="outline"
                    className="w-full"
                    onClick={() => setOpeningDockId(dock.id)}
                  >
                    <Truck /> Encostar caminhão
                  </Button>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      {data.dispatchedToday.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Saíram hoje</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 text-sm">
            {data.dispatchedToday.map((load) => (
              <p key={load.id}>
                <span className="font-mono font-semibold">
                  {load.vehicle.plate}
                </span>{" "}
                · {load.driver?.name ?? "sem motorista"} · {load.sales.length}{" "}
                pedido(s) · {LOAD_STATUS_LABELS[load.status]}
                {load.dispatchedAt
                  ? ` às ${new Date(load.dispatchedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`
                  : ""}
              </p>
            ))}
          </CardContent>
        </Card>
      )}

      {openingDockId && (
        <OpenLoadDialog
          warehouseId={warehouseId}
          dockId={openingDockId}
          busyVehicleIds={
            new Set(data.openLoads.map((load) => load.vehicle.id))
          }
          onClose={() => setOpeningDockId(null)}
        />
      )}
      {addingToLoad && (
        <AddSalesDialog
          load={addingToLoad}
          onClose={() => setAddingToLoad(null)}
        />
      )}
    </div>
  );
}

interface PickingProgress {
  picking: number;
  pickingDone: number;
  conference: number;
  conferenceDone: number;
}

function LoadCard({
  load,
  progress,
  canRunTasks,
  onAddSales,
}: {
  load: DeliveryLoadView;
  progress: PickingProgress | null;
  canRunTasks: boolean;
  onAddSales: () => void;
}) {
  const generatePicking = useGeneratePicking();
  const advance = useAdvanceLoad();
  const cancel = useCancelLoad();
  const [isConfirmingLoad, setIsConfirmingLoad] = useState(false);
  const advanceLoad = (confirmed: boolean) =>
    advance.mutate(
      { loadId: load.id, confirmed },
      { onError: (error) => toast.error(error.message) },
    );
  const removeSale = useRemoveSaleFromLoad();
  const nextAction = NEXT_ACTION_LABELS[load.status];
  const capacity = load.vehicle.capacityKg;
  const isOverweight = capacity !== null && load.weightKg > capacity;
  const isOpen =
    load.status === "AT_DOCK" ||
    load.status === "LOADING" ||
    load.status === "LOADED";

  return (
    <div className="space-y-2 text-sm">
      <div>
        <p className="font-mono text-base font-semibold">
          {load.vehicle.plate}
        </p>
        <p className="text-muted-foreground text-xs">
          {VEHICLE_KIND_LABELS[load.vehicle.kind]}
          {load.vehicle.carrierName
            ? ` · ${load.vehicle.carrierName}`
            : " · frota própria"}
        </p>
        <p className="text-xs">
          {load.driver
            ? `${load.driver.name} · ${load.driver.employment === "TERCEIRO" ? `terceiro${load.driver.carrierName ? ` (${load.driver.carrierName})` : ""}` : "CLT"}`
            : "Sem motorista"}
        </p>
      </div>
      <p
        className={
          isOverweight
            ? "text-destructive text-xs font-medium"
            : "text-muted-foreground text-xs"
        }
      >
        {load.weightKg.toLocaleString("pt-BR")} kg
        {capacity ? ` de ${capacity.toLocaleString("pt-BR")} kg` : ""}
        {isOverweight ? " · acima da capacidade" : ""}
      </p>
      <div className="max-h-40 space-y-1 overflow-y-auto">
        {load.sales.length === 0 && (
          <p className="text-muted-foreground text-xs">Nenhum pedido ainda.</p>
        )}
        {load.sales.map((sale) => (
          <div
            key={sale.id}
            className="flex items-center justify-between rounded border px-2 py-1 text-xs"
          >
            <span>
              #{sale.saleNumber} · {sale.customerName ?? "Consumidor"}
            </span>
            {isOpen && (
              <button
                type="button"
                aria-label={`Tirar pedido ${sale.saleNumber}`}
                onClick={() =>
                  removeSale.mutate({ loadId: load.id, saleId: sale.id })
                }
              >
                <X className="size-3" />
              </button>
            )}
          </div>
        ))}
      </div>
      {isOpen && (
        <Button
          size="sm"
          variant="secondary"
          className="w-full"
          onClick={onAddSales}
        >
          Adicionar pedidos
        </Button>
      )}
      {progress && (
        <p className="text-muted-foreground text-xs">
          Separação {progress.pickingDone}/{progress.picking}
          {progress.conference > 0 &&
            ` · conferência ${progress.conferenceDone}/${progress.conference}`}
        </p>
      )}
      {canRunTasks &&
        (load.status === "AT_DOCK" || load.status === "LOADING") &&
        load.sales.length > 0 && (
          <Button
            size="sm"
            variant="outline"
            className="w-full"
            disabled={generatePicking.isPending}
            onClick={() =>
              generatePicking.mutate(
                { loadId: load.id },
                {
                  onSuccess: (result) => {
                    const missing = result.shortages.reduce(
                      (total, shortage) => total + shortage.quantity,
                      0,
                    );
                    if (result.created === 0 && missing === 0)
                      toast.info("A separação desta carga já está gerada");
                    else
                      toast.success(
                        `${result.created} tarefa(s) de separação criada(s)`,
                      );
                    if (missing > 0)
                      toast.warning(
                        `Falta endereçar ${missing.toLocaleString("pt-BR")} unidade(s) para completar a carga`,
                      );
                  },
                  onError: (error) => toast.error(error.message),
                },
              )
            }
          >
            Gerar separação
          </Button>
        )}
      {nextAction && (
        <Button
          size="sm"
          className="w-full"
          disabled={advance.isPending}
          onClick={() =>
            load.status === "LOADING"
              ? setIsConfirmingLoad(true)
              : advanceLoad(false)
          }
        >
          {nextAction}
        </Button>
      )}
      {load.loadedAt && (
        <p className="text-muted-foreground text-xs">
          Conferida{load.loadedByName ? ` por ${load.loadedByName}` : ""} às{" "}
          {new Date(load.loadedAt).toLocaleTimeString("pt-BR", {
            hour: "2-digit",
            minute: "2-digit",
          })}
        </p>
      )}
      <AlertDialog open={isConfirmingLoad} onOpenChange={setIsConfirmingLoad}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Terminar a carga {load.vehicle.plate}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Confirmo que os {load.sales.length} pedido(s) foram conferidos e
              estão no veículo. Seu nome fica registrado na carga.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Voltar</AlertDialogCancel>
            <AlertDialogAction onClick={() => advanceLoad(true)}>
              Confirmo a conferência
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {isOpen && (
        <Button
          size="sm"
          variant="ghost"
          className="text-destructive w-full"
          disabled={cancel.isPending}
          onClick={() =>
            cancel.mutate(
              { loadId: load.id },
              {
                onSuccess: () =>
                  toast.success("Carga cancelada; os pedidos foram soltos"),
                onError: (error) => toast.error(error.message),
              },
            )
          }
        >
          Cancelar carga
        </Button>
      )}
    </div>
  );
}

function OpenLoadDialog({
  warehouseId,
  dockId,
  busyVehicleIds,
  onClose,
}: {
  warehouseId: string;
  dockId: string;
  busyVehicleIds: Set<string>;
  onClose: () => void;
}) {
  const vehicles = useVehicles(true);
  const drivers = useDrivers();
  const openLoad = useOpenLoad();
  const [vehicleId, setVehicleId] = useState("");
  const [driverId, setDriverId] = useState(NO_DRIVER);
  const activeDrivers = (drivers.data?.drivers ?? []).filter(
    (driver) => driver.isActive,
  );
  const freeVehicles = (vehicles.data?.vehicles ?? []).filter(
    (vehicle) => !busyVehicleIds.has(vehicle.id),
  );

  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Encostar caminhão na doca</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-2">
            <Label>Veículo</Label>
            <Select value={vehicleId} onValueChange={setVehicleId}>
              <SelectTrigger>
                <SelectValue placeholder="Escolha o veículo" />
              </SelectTrigger>
              <SelectContent>
                {freeVehicles.map((vehicle) => (
                  <SelectItem key={vehicle.id} value={vehicle.id}>
                    {vehicle.plate} ·{" "}
                    {
                      VEHICLE_KIND_LABELS[
                        vehicle.kind as keyof typeof VEHICLE_KIND_LABELS
                      ]
                    }
                    {vehicle.carrier ? ` · ${vehicle.carrier.name}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {vehicles.data && freeVehicles.length === 0 && (
              <p className="text-muted-foreground text-xs">
                Nenhum veículo livre. Cadastre em &quot;Frota&quot; ou libere
                uma doca.
              </p>
            )}
          </div>
          <div className="grid gap-2">
            <Label>Motorista</Label>
            <Select value={driverId} onValueChange={setDriverId}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_DRIVER}>Definir depois</SelectItem>
                {activeDrivers.map((driver) => (
                  <SelectItem key={driver.id} value={driver.id}>
                    {driver.name} ·{" "}
                    {driver.employment === "TERCEIRO" ? "terceiro" : "CLT"}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            disabled={!vehicleId || openLoad.isPending}
            onClick={() =>
              openLoad.mutate(
                {
                  warehouseId,
                  dockId,
                  vehicleId,
                  driverId: driverId === NO_DRIVER ? null : driverId,
                },
                {
                  onSuccess: () => {
                    toast.success("Caminhão na doca");
                    onClose();
                  },
                  onError: (error) => toast.error(error.message),
                },
              )
            }
          >
            Encostar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AddSalesDialog({
  load,
  onClose,
}: {
  load: DeliveryLoadView;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const sales = useLoadableSales(query, true);
  const addSales = useAddSalesToLoad();
  const toggle = (saleId: string) =>
    setChosen((current) => {
      const next = new Set(current);
      if (next.has(saleId)) next.delete(saleId);
      else next.add(saleId);
      return next;
    });

  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Pedidos na carga {load.vehicle.plate}</DialogTitle>
        </DialogHeader>
        <Input
          placeholder="Número do pedido ou nome do cliente"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className="max-h-72 space-y-1 overflow-y-auto">
          {(sales.data?.sales ?? []).length === 0 && (
            <p className="text-muted-foreground text-sm">
              Nenhum pedido confirmado sem carga.
            </p>
          )}
          {(sales.data?.sales ?? []).map((sale) => (
            <label
              key={sale.id}
              className="hover:bg-muted flex cursor-pointer items-center justify-between rounded px-2 py-1.5 text-sm"
            >
              <span className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={chosen.has(sale.id)}
                  onChange={() => toggle(sale.id)}
                />
                #{sale.saleNumber} · {sale.customerName ?? "Consumidor"}
              </span>
              <span className="text-muted-foreground text-xs">
                {sale.total.toLocaleString("pt-BR", {
                  style: "currency",
                  currency: "BRL",
                })}
              </span>
            </label>
          ))}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            disabled={chosen.size === 0 || addSales.isPending}
            onClick={() =>
              addSales.mutate(
                { loadId: load.id, saleIds: [...chosen] },
                {
                  onSuccess: (result) => {
                    toast.success(
                      `${result.added} pedido(s) na carga${result.skipped ? `; ${result.skipped} já estavam em outra carga` : ""}`,
                    );
                    onClose();
                  },
                  onError: (error) => toast.error(error.message),
                },
              )
            }
          >
            Pôr {chosen.size} na carga
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
