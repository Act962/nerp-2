"use client";

// Docas da sala do galpão (spec 0140): encostar um caminhão ou van com o motorista numa doca, ou liberar a doca. Quem
// guarda é o NERP; veículo e motorista novos são criados lá na hora.
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { VEHICLE_KINDS, type QuadroDeDocas } from "../domain/galpao-v1";
import { useDockStationVehicle, useStationDockBoard, useReleaseStationDock } from "../hooks/use-station";

const field = "sg-input";
const NEW = "__new__";
const NONE = "__none__";
const VEHICLE_KIND_LABELS: Record<string, string> = { VAN: "Van", BAU: "Baú", TRUCK: "Truck", CARRETA: "Carreta" };

type Board = QuadroDeDocas & { dockCount: number };

/** Aba Docas do painel do galpão. */
export function NerpDockPanel({ roomKey }: { roomKey: string }) {
  const board = useStationDockBoard(roomKey, true);
  const release = useReleaseStationDock();
  const [dockingNumber, setDockingNumber] = useState<number | null>(null);
  const data = board.data as Board | undefined;
  const dockCount = data?.dockCount ?? 0;
  // As docas da sala são as portas do editor; a do NERP com o mesmo número mostra quem está nela.
  const docks = Array.from({ length: dockCount }, (_, index) => {
    const number = index + 1;
    const nerpDock = data?.docks.find((dock) => Number(dock.name.match(/\d+/)?.[0]) === number);
    return { number, load: nerpDock?.load ?? null };
  });

  const releaseDock = (loadId: string) =>
    release.mutate(
      { roomKey, loadId },
      {
        onSuccess: () => toast.success("Doca liberada."),
        onError: (error) => toast.error(error.message),
      },
    );

  return (
    <div className="space-y-2.5">
      {board.isLoading && <p className="sg-muted text-sm">Lendo as docas…</p>}
      {board.error && <p className="text-sm text-destructive">{board.error.message}</p>}
      {data && dockCount === 0 && <p className="sg-muted text-sm">Esta sala não tem docas. Coloque as portas de doca no editor da estação.</p>}
      {docks.map((dock) => (
        <div key={dock.number} className="sg-row min-w-0 flex-col items-stretch gap-2">
          <div className="flex w-full min-w-0 items-center gap-2.5">
            <span className="sg-badge-gold">{dock.number}</span>
            <div className="min-w-0 flex-1">
              <p className={dock.load ? "font-mono font-black tracking-wider" : "font-black"}>{dock.load ? dock.load.plate : "Livre"}</p>
              <p className="sg-muted truncate text-xs">
                {dock.load
                  ? `${VEHICLE_KIND_LABELS[dock.load.kind] ?? dock.load.kind}${dock.load.driverName ? ` · ${dock.load.driverName}` : ""}`
                  : "Sem veículo"}
              </p>
            </div>
            {dock.load ? (
              <button type="button" className="sg-btn sg-ghost sg-btn-sm" disabled={release.isPending} onClick={() => releaseDock(dock.load!.id)}>
                Liberar
              </button>
            ) : (
              dockingNumber !== dock.number && (
                <button type="button" className="sg-btn sg-go sg-btn-sm" onClick={() => setDockingNumber(dock.number)}>
                  Encostar
                </button>
              )
            )}
          </div>
          {!dock.load && dockingNumber === dock.number && data && (
            <DockForm roomKey={roomKey} dockNumber={dock.number} board={data} onDone={() => setDockingNumber(null)} />
          )}
        </div>
      ))}
    </div>
  );
}

function DockForm({ roomKey, dockNumber, board, onDone }: { roomKey: string; dockNumber: number; board: Board; onDone: () => void }) {
  const dockVehicle = useDockStationVehicle();
  const freeVehicles = board.vehicles.filter((vehicle) => !vehicle.isBusy);
  const [vehicleChoice, setVehicleChoice] = useState(freeVehicles[0]?.id ?? NEW);
  const busyCount = board.vehicles.length - freeVehicles.length;
  const [plate, setPlate] = useState("");
  const [kind, setKind] = useState<(typeof VEHICLE_KINDS)[number]>("BAU");
  const [driverChoice, setDriverChoice] = useState(board.drivers[0]?.id ?? NONE);
  const [driverName, setDriverName] = useState("");
  const [employment, setEmployment] = useState<"CLT" | "TERCEIRO">("CLT");

  const isNewVehicle = vehicleChoice === NEW;
  const isNewDriver = driverChoice === NEW;
  const canSubmit = (!isNewVehicle || plate.trim().length >= 5) && (!isNewDriver || driverName.trim().length >= 2);

  const submit = () =>
    dockVehicle.mutate(
      {
        roomKey,
        dockNumber,
        vehicle: isNewVehicle ? { plate: plate.trim(), kind } : { id: vehicleChoice },
        driver: driverChoice === NONE ? null : isNewDriver ? { name: driverName.trim(), employment } : { id: driverChoice },
      },
      {
        onSuccess: () => {
          toast.success(`Veículo na doca ${dockNumber}.`);
          onDone();
        },
        onError: (error) => toast.error(error.message),
      },
    );

  return (
    <div className="w-full space-y-2 border-t border-white/10 pt-2">
      <label className="sg-muted block space-y-1 text-xs font-bold">
        Veículo
        <select className={field} value={vehicleChoice} onChange={(event) => setVehicleChoice(event.target.value)}>
          {board.vehicles.map((vehicle) => (
            <option key={vehicle.id} value={vehicle.id} disabled={vehicle.isBusy} className="text-black">
              {vehicle.plate} · {VEHICLE_KIND_LABELS[vehicle.kind] ?? vehicle.kind}
              {vehicle.model ? ` · ${vehicle.model}` : ""}
              {vehicle.isBusy ? " · em outra carga" : ""}
            </option>
          ))}
          <option value={NEW} className="text-black">
            + Novo veículo
          </option>
        </select>
      </label>
      {busyCount > 0 && freeVehicles.length === 0 && (
        <p className="text-xs text-warning">Todos os veículos estão em outra carga aberta. Libere a doca deles ou cadastre um novo.</p>
      )}
      {isNewVehicle && (
        <div className="flex gap-2">
          <input className={field} placeholder="Placa" value={plate} onChange={(event) => setPlate(event.target.value.toUpperCase())} />
          <select className={field} value={kind} onChange={(event) => setKind(event.target.value as (typeof VEHICLE_KINDS)[number])}>
            {VEHICLE_KINDS.map((option) => (
              <option key={option} value={option} className="text-black">
                {VEHICLE_KIND_LABELS[option]}
              </option>
            ))}
          </select>
        </div>
      )}
      <label className="sg-muted block space-y-1 text-xs font-bold">
        Motorista
        <select className={field} value={driverChoice} onChange={(event) => setDriverChoice(event.target.value)}>
          {board.drivers.map((driver) => (
            <option key={driver.id} value={driver.id} className="text-black">
              {driver.name}
              {driver.employment === "TERCEIRO" ? " (terceiro)" : ""}
            </option>
          ))}
          <option value={NONE} className="text-black">
            Sem motorista
          </option>
          <option value={NEW} className="text-black">
            + Novo motorista
          </option>
        </select>
      </label>
      {isNewDriver && (
        <div className="flex gap-2">
          <input className={field} placeholder="Nome" value={driverName} onChange={(event) => setDriverName(event.target.value)} />
          <select className={field} value={employment} onChange={(event) => setEmployment(event.target.value as "CLT" | "TERCEIRO")}>
            <option value="CLT" className="text-black">
              CLT
            </option>
            <option value="TERCEIRO" className="text-black">
              Terceiro
            </option>
          </select>
        </div>
      )}
      <div className="flex gap-2">
        <button type="button" className="sg-btn sg-ghost sg-btn-sm flex-1" onClick={onDone}>
          Cancelar
        </button>
        <button type="button" className="sg-btn sg-go sg-btn-sm flex-1" disabled={!canSubmit || dockVehicle.isPending} onClick={submit}>
          {dockVehicle.isPending && <Loader2 className="size-3.5 animate-spin" />}
          Encostar
        </button>
      </div>
    </div>
  );
}
