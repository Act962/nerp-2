"use client";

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
import { Paintbrush, Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import {
  useCarriers,
  useDrivers,
  useSaveDriver,
  useSaveVehicle,
  useVehicles,
} from "../hooks/use-wms";
import {
  VehicleLookDialog,
  type VehicleLookTarget,
} from "./vehicle-look-dialog";

const OWN_FLEET = "__own__";

export const VEHICLE_KIND_LABELS = {
  VAN: "Van",
  BAU: "Baú",
  TRUCK: "Truck",
  CARRETA: "Carreta",
} as const;
type VehicleKind = keyof typeof VEHICLE_KIND_LABELS;

interface VehicleForm {
  id?: string;
  plate: string;
  model: string;
  kind: VehicleKind;
  capacityKg: number;
  carrierId: string | null;
  isActive: boolean;
}

interface DriverForm {
  id?: string;
  name: string;
  phone: string;
  employment: "CLT" | "TERCEIRO";
  carrierId: string | null;
  isActive: boolean;
}

// Frota da expedição (spec wms-entregas): veículos (próprios ou da transportadora) e motoristas (CLT ou terceiros).
export function FleetManager() {
  const vehicles = useVehicles();
  const drivers = useDrivers();
  const carriers = useCarriers();
  const [vehicleForm, setVehicleForm] = useState<VehicleForm | null>(null);
  const [driverForm, setDriverForm] = useState<DriverForm | null>(null);
  const [lookVehicle, setLookVehicle] = useState<VehicleLookTarget | null>(
    null,
  );
  const carrierOptions = carriers.data?.suppliers ?? [];

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Veículos</CardTitle>
          <Button
            size="sm"
            onClick={() =>
              setVehicleForm({
                plate: "",
                model: "",
                kind: "BAU",
                capacityKg: 4000,
                carrierId: null,
                isActive: true,
              })
            }
          >
            <Plus /> Veículo
          </Button>
        </CardHeader>
        <CardContent className="space-y-2">
          {(vehicles.data?.vehicles ?? []).length === 0 && (
            <p className="text-muted-foreground text-sm">
              Nenhum veículo cadastrado.
            </p>
          )}
          {(vehicles.data?.vehicles ?? []).map((vehicle) => (
            <div
              key={vehicle.id}
              className="flex items-center justify-between rounded-md border px-3 py-2 text-sm"
            >
              <div>
                <p className="font-mono font-semibold">{vehicle.plate}</p>
                <p className="text-muted-foreground text-xs">
                  {VEHICLE_KIND_LABELS[vehicle.kind as VehicleKind]}
                  {vehicle.model ? ` · ${vehicle.model}` : ""}
                  {vehicle.capacityKg
                    ? ` · ${vehicle.capacityKg.toLocaleString("pt-BR")} kg`
                    : ""}{" "}
                  · {vehicle.carrier ? vehicle.carrier.name : "Frota própria"}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {!vehicle.isActive && <Badge variant="outline">Inativo</Badge>}
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`Visual no 3D de ${vehicle.plate}`}
                  title="Cor do baú e logo no galpão 3D"
                  onClick={() =>
                    setLookVehicle({
                      id: vehicle.id,
                      plate: vehicle.plate,
                      bodyColor: vehicle.bodyColor,
                      bodyLogoKey: vehicle.bodyLogoKey,
                      cabColor: vehicle.cabColor,
                    })
                  }
                >
                  {vehicle.bodyColor ? (
                    <span
                      className="size-4 rounded-full border"
                      style={{ backgroundColor: vehicle.bodyColor }}
                    />
                  ) : (
                    <Paintbrush />
                  )}
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`Editar ${vehicle.plate}`}
                  onClick={() =>
                    setVehicleForm({
                      id: vehicle.id,
                      plate: vehicle.plate,
                      model: vehicle.model ?? "",
                      kind: vehicle.kind as VehicleKind,
                      capacityKg: vehicle.capacityKg ?? 0,
                      carrierId: vehicle.carrier?.id ?? null,
                      isActive: vehicle.isActive,
                    })
                  }
                >
                  <Pencil />
                </Button>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Motoristas</CardTitle>
          <Button
            size="sm"
            onClick={() =>
              setDriverForm({
                name: "",
                phone: "",
                employment: "CLT",
                carrierId: null,
                isActive: true,
              })
            }
          >
            <Plus /> Motorista
          </Button>
        </CardHeader>
        <CardContent className="space-y-2">
          {(drivers.data?.drivers ?? []).length === 0 && (
            <p className="text-muted-foreground text-sm">
              Nenhum motorista cadastrado.
            </p>
          )}
          {(drivers.data?.drivers ?? []).map((driver) => (
            <div
              key={driver.id}
              className="flex items-center justify-between rounded-md border px-3 py-2 text-sm"
            >
              <div>
                <p className="font-semibold">{driver.name}</p>
                <p className="text-muted-foreground text-xs">
                  {driver.employment === "TERCEIRO"
                    ? `Terceiro${driver.carrier ? ` · ${driver.carrier.name}` : ""}`
                    : "CLT"}
                  {driver.phone ? ` · ${driver.phone}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {!driver.isActive && <Badge variant="outline">Inativo</Badge>}
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`Editar ${driver.name}`}
                  onClick={() =>
                    setDriverForm({
                      id: driver.id,
                      name: driver.name,
                      phone: driver.phone ?? "",
                      employment: (driver.employment ??
                        "CLT") as DriverForm["employment"],
                      carrierId: driver.carrier?.id ?? null,
                      isActive: driver.isActive,
                    })
                  }
                >
                  <Pencil />
                </Button>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      {lookVehicle && (
        <VehicleLookDialog
          vehicle={lookVehicle}
          onClose={() => setLookVehicle(null)}
        />
      )}
      {vehicleForm && (
        <VehicleDialog
          initial={vehicleForm}
          carriers={carrierOptions}
          onClose={() => setVehicleForm(null)}
        />
      )}
      {driverForm && (
        <DriverDialog
          initial={driverForm}
          carriers={carrierOptions}
          onClose={() => setDriverForm(null)}
        />
      )}
    </div>
  );
}

type CarrierOption = { id: string; name: string };

function CarrierSelect({
  value,
  carriers,
  onChange,
  ownLabel,
}: {
  value: string | null;
  carriers: CarrierOption[];
  onChange: (value: string | null) => void;
  ownLabel: string;
}) {
  return (
    <Select
      value={value ?? OWN_FLEET}
      onValueChange={(chosen) => onChange(chosen === OWN_FLEET ? null : chosen)}
    >
      <SelectTrigger>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={OWN_FLEET}>{ownLabel}</SelectItem>
        {carriers.map((carrier) => (
          <SelectItem key={carrier.id} value={carrier.id}>
            {carrier.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function VehicleDialog({
  initial,
  carriers,
  onClose,
}: {
  initial: VehicleForm;
  carriers: CarrierOption[];
  onClose: () => void;
}) {
  const [form, setForm] = useState(initial);
  const save = useSaveVehicle();
  const set = <Key extends keyof VehicleForm>(
    key: Key,
    value: VehicleForm[Key],
  ) => setForm((current) => ({ ...current, [key]: value }));
  const submit = () =>
    save.mutate(
      {
        ...form,
        model: form.model.trim() || null,
        capacityKg: form.capacityKg > 0 ? form.capacityKg : null,
      },
      {
        onSuccess: () => {
          toast.success("Veículo salvo");
          onClose();
        },
        onError: (error) => toast.error(error.message),
      },
    );
  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {form.id ? "Editar veículo" : "Novo veículo"}
          </DialogTitle>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-2">
              <Label>Placa</Label>
              <Input
                value={form.plate}
                onChange={(event) =>
                  set("plate", event.target.value.toUpperCase())
                }
                placeholder="ABC1D23"
              />
            </div>
            <div className="grid gap-2">
              <Label>Tipo</Label>
              <Select
                value={form.kind}
                onValueChange={(kind) => set("kind", kind as VehicleKind)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(VEHICLE_KIND_LABELS) as VehicleKind[]).map(
                    (kind) => (
                      <SelectItem key={kind} value={kind}>
                        {VEHICLE_KIND_LABELS[kind]}
                      </SelectItem>
                    ),
                  )}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-2">
              <Label>Modelo</Label>
              <Input
                value={form.model}
                onChange={(event) => set("model", event.target.value)}
                placeholder="Ex.: VW Delivery 9.170"
              />
            </div>
            <div className="grid gap-2">
              <Label>Capacidade (kg)</Label>
              <Input
                type="number"
                min={0}
                value={form.capacityKg}
                onChange={(event) =>
                  set("capacityKg", Number(event.target.value))
                }
              />
            </div>
          </div>
          <div className="grid gap-2">
            <Label>De quem é</Label>
            <CarrierSelect
              value={form.carrierId}
              carriers={carriers}
              onChange={(carrierId) => set("carrierId", carrierId)}
              ownLabel="Frota própria"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            onClick={submit}
            disabled={form.plate.trim().length < 5 || save.isPending}
          >
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DriverDialog({
  initial,
  carriers,
  onClose,
}: {
  initial: DriverForm;
  carriers: CarrierOption[];
  onClose: () => void;
}) {
  const [form, setForm] = useState(initial);
  const save = useSaveDriver();
  const set = <Key extends keyof DriverForm>(
    key: Key,
    value: DriverForm[Key],
  ) => setForm((current) => ({ ...current, [key]: value }));
  const submit = () =>
    save.mutate(
      { ...form, phone: form.phone.trim() || null },
      {
        onSuccess: () => {
          toast.success("Motorista salvo");
          onClose();
        },
        onError: (error) => toast.error(error.message),
      },
    );
  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {form.id ? "Editar motorista" : "Novo motorista"}
          </DialogTitle>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-2">
            <Label>Nome</Label>
            <Input
              value={form.name}
              onChange={(event) => set("name", event.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-2">
              <Label>Vínculo</Label>
              <Select
                value={form.employment}
                onValueChange={(employment) =>
                  set("employment", employment as DriverForm["employment"])
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="CLT">CLT (da empresa)</SelectItem>
                  <SelectItem value="TERCEIRO">Terceiro</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label>Telefone</Label>
              <Input
                value={form.phone}
                onChange={(event) => set("phone", event.target.value)}
                placeholder="(86) 99999-9999"
              />
            </div>
          </div>
          {form.employment === "TERCEIRO" && (
            <div className="grid gap-2">
              <Label>Transportadora</Label>
              <CarrierSelect
                value={form.carrierId}
                carriers={carriers}
                onChange={(carrierId) => set("carrierId", carrierId)}
                ownLabel="Autônomo (sem transportadora)"
              />
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            onClick={submit}
            disabled={form.name.trim().length < 2 || save.isPending}
          >
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
