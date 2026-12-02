"use client";

import { Button } from "@/components/ui/button";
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
import { useState } from "react";
import { toast } from "sonner";
import { useAddRacks, useAddStreet } from "../hooks/use-wms";
import { formatAddress } from "../lib/address";

interface RackModel {
  id: string;
  label: string;
  positionsPerLevel: number;
  positionWidthMm: number;
  depthMm: number;
  heightMm: number;
  levelHeightsMm: number[];
  maxWeightKgPerLevel: number | null;
}

// Modelos de porta-palete com medidas de fábrica. Escolher um preenche os campos; a pessoa ajusta o que for diferente.
const RACK_MODELS: RackModel[] = [
  {
    id: "leve",
    label: "Porta-palete leve · vão 1,80 × 0,80 × 2,00 m · 500 kg/nível",
    positionsPerLevel: 1,
    positionWidthMm: 1800,
    depthMm: 800,
    heightMm: 2000,
    levelHeightsMm: [0, 1000, 1950],
    maxWeightKgPerLevel: 500,
  },
  {
    id: "pbr",
    label: "Porta-palete PBR · 2 vãos de 1,35 × 1,10 × 6,30 m · 1.000 kg/nível",
    positionsPerLevel: 2,
    positionWidthMm: 1350,
    depthMm: 1100,
    heightMm: 6300,
    levelHeightsMm: [0, 1500, 3000, 4500],
    maxWeightKgPerLevel: 1000,
  },
];

/** Distância padrão entre níveis ao acrescentar um: palete PBR com carga (~1,2 m) e folga para o garfo. */
const DEFAULT_LEVEL_SPACING_MM = 1500;

/**
 * Porta-paletes com as medidas que a pessoa quiser (modelo pronto ou medidas próprias). Sem `existingStreet`, cria uma
 * rua nova; com ela, acrescenta porta-paletes nessa rua, numerados a partir do último prédio.
 */
export function AddStreetDialog({
  open,
  onOpenChange,
  warehouseId,
  addressMask,
  ceilingHeightM,
  existingStreet,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  warehouseId: string;
  addressMask: string | null;
  ceilingHeightM: number | null;
  existingStreet?: {
    id: string;
    code: string;
    name: string;
    nextBuilding: number;
  };
}) {
  const [street, setStreet] = useState(existingStreet?.code ?? "01");
  const [buildingCount, setBuildingCount] = useState(existingStreet ? 1 : 6);
  const [firstBuilding, setFirstBuilding] = useState(
    existingStreet?.nextBuilding ?? 1,
  );
  const [model, setModel] = useState<Omit<RackModel, "id" | "label">>(
    RACK_MODELS[0],
  );
  const [modelId, setModelId] = useState(RACK_MODELS[0].id);
  const addStreet = useAddStreet();
  const addRacks = useAddRacks();
  const isPending = addStreet.isPending || addRacks.isPending;
  const set = <Key extends keyof typeof model>(
    key: Key,
    value: (typeof model)[Key],
  ) => {
    setModel((current) => ({ ...current, [key]: value }));
    setModelId("custom");
  };

  const { levelHeightsMm, heightMm } = model;
  const isTooTall = ceilingHeightM !== null && heightMm > ceilingHeightM * 1000;
  const isOrdered = levelHeightsMm.every(
    (height, index) => index === 0 || height > levelHeightsMm[index - 1],
  );
  const isBelowTop = (levelHeightsMm.at(-1) ?? 0) < heightMm;

  const chooseModel = (id: string) => {
    const chosen = RACK_MODELS.find((candidate) => candidate.id === id);
    if (!chosen) return;
    setModelId(id);
    setModel(chosen);
  };

  const changeLevelCount = (count: number) => {
    const safeCount = Math.min(12, Math.max(1, count));
    set(
      "levelHeightsMm",
      Array.from(
        { length: safeCount },
        (_, level) => levelHeightsMm[level] ?? level * DEFAULT_LEVEL_SPACING_MM,
      ),
    );
  };

  const submit = () => {
    const callbacks = {
      onSuccess: () => {
        toast.success(
          existingStreet
            ? `${buildingCount} porta-palete(s) na ${existingStreet.name}`
            : `Rua ${street.toUpperCase()} criada com ${buildingCount} porta-paletes`,
        );
        onOpenChange(false);
      },
      onError: (error: Error) => toast.error(error.message),
    };
    if (existingStreet)
      addRacks.mutate(
        { streetId: existingStreet.id, count: buildingCount, model },
        callbacks,
      );
    else
      addStreet.mutate(
        { warehouseId, street, buildingCount, firstBuilding, model },
        callbacks,
      );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {existingStreet
              ? `Porta-paletes na ${existingStreet.name}`
              : "Nova rua de porta-paletes"}
          </DialogTitle>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="grid gap-2">
            <Label>Modelo</Label>
            <Select value={modelId} onValueChange={chooseModel}>
              <SelectTrigger>
                <SelectValue placeholder="Medidas próprias" />
              </SelectTrigger>
              <SelectContent>
                {RACK_MODELS.map((option) => (
                  <SelectItem key={option.id} value={option.id}>
                    {option.label}
                  </SelectItem>
                ))}
                {modelId === "custom" && (
                  <SelectItem value="custom">Medidas próprias</SelectItem>
                )}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="grid gap-2">
              <Label htmlFor="street-code">Rua</Label>
              <Input
                id="street-code"
                value={street}
                maxLength={4}
                disabled={!!existingStreet}
                onChange={(event) =>
                  setStreet(event.target.value.toUpperCase())
                }
              />
            </div>
            <NumberField
              label={existingStreet ? "Quantos porta-paletes" : "Prédios"}
              value={buildingCount}
              onChange={setBuildingCount}
            />
            {existingStreet ? (
              <div className="grid gap-2">
                <Label>Primeiro prédio</Label>
                <Input value={firstBuilding} disabled />
              </div>
            ) : (
              <NumberField
                label="Primeiro prédio"
                value={firstBuilding}
                onChange={setFirstBuilding}
              />
            )}
          </div>
          <div className="grid grid-cols-3 gap-3">
            <NumberField
              label="Apartamentos por nível"
              value={model.positionsPerLevel}
              onChange={(value) => set("positionsPerLevel", value)}
            />
            <NumberField
              label="Largura do vão (mm)"
              value={model.positionWidthMm}
              onChange={(value) => set("positionWidthMm", value)}
            />
            <NumberField
              label="Profundidade (mm)"
              value={model.depthMm}
              onChange={(value) => set("depthMm", value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <NumberField
              label="Altura do porta-palete (mm)"
              value={model.heightMm}
              onChange={(value) => set("heightMm", value)}
            />
            <NumberField
              label="Carga por nível (kg)"
              value={model.maxWeightKgPerLevel ?? 0}
              onChange={(value) =>
                set("maxWeightKgPerLevel", value > 0 ? value : null)
              }
            />
          </div>
          <div className="grid gap-2">
            <div className="flex items-center justify-between">
              <Label>Níveis e altura de cada um (mm do piso)</Label>
              <Input
                className="w-20"
                type="number"
                min={1}
                max={12}
                value={levelHeightsMm.length}
                onChange={(event) =>
                  changeLevelCount(Number(event.target.value))
                }
              />
            </div>
            <div className="grid grid-cols-4 gap-2">
              {levelHeightsMm.map((height, level) => (
                <div key={level} className="grid gap-1">
                  <span className="text-muted-foreground text-xs">
                    Nível {level + 1}
                  </span>
                  <Input
                    type="number"
                    min={0}
                    step={50}
                    value={height}
                    onChange={(event) =>
                      set(
                        "levelHeightsMm",
                        levelHeightsMm.map((value, index) =>
                          index === level ? Number(event.target.value) : value,
                        ),
                      )
                    }
                  />
                </div>
              ))}
            </div>
          </div>
          <div className="bg-muted rounded-md p-3 text-sm">
            <p>
              Porta-palete de {(heightMm / 1000).toFixed(2)} m de altura,{" "}
              {(
                (model.positionsPerLevel * model.positionWidthMm) /
                1000
              ).toFixed(2)}{" "}
              m de largura e {(model.depthMm / 1000).toFixed(2)} m de
              profundidade.{" "}
              {buildingCount * model.positionsPerLevel * levelHeightsMm.length}{" "}
              endereços.
            </p>
            <p className="text-muted-foreground">
              Primeiro:{" "}
              {formatAddress(addressMask, {
                street,
                building: firstBuilding,
                level: 1,
                position: 1,
              })}{" "}
              · último:{" "}
              {formatAddress(addressMask, {
                street,
                building: firstBuilding + buildingCount - 1,
                level: levelHeightsMm.length,
                position: model.positionsPerLevel,
              })}
            </p>
            {isTooTall && (
              <p className="text-destructive">
                Mais alto que o pé-direito do galpão ({ceilingHeightM} m).
              </p>
            )}
            {!isOrdered && (
              <p className="text-destructive">
                Cada nível precisa ficar acima do anterior.
              </p>
            )}
            {!isBelowTop && (
              <p className="text-destructive">
                O último nível precisa ficar abaixo do topo do porta-palete.
              </p>
            )}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            onClick={submit}
            disabled={
              !street.trim() ||
              buildingCount < 1 ||
              isTooTall ||
              !isOrdered ||
              !isBelowTop ||
              isPending
            }
          >
            {existingStreet ? "Acrescentar" : "Criar rua"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function NumberField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <div className="grid gap-2">
      <Label>{label}</Label>
      <Input
        type="number"
        min={0}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </div>
  );
}
