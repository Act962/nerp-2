"use client";

import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ROOM_KINDS } from "../layout/room-kinds";
import {
  FLOOR_STYLES,
  FLOOR_STYLE_LABELS,
  GATE_USES,
  GATE_USE_LABELS,
  MAX_GATES,
  NAME_PLACES,
  NAME_PLACE_LABELS,
  PLAN_SIDES,
  PLAN_SIDE_LABELS,
  type FloorStyle,
  type GateUse,
  type NamePlace,
  type PlanSide,
  type RoomAppearance,
  type StationGate,
  type StationRoom,
} from "../lib/station-settings";
import { HintTitle } from "./game-ui";

const selectClass = "h-8 w-full border-white/20 bg-black/40 text-xs text-white";
const KIND_DEFAULT = "__kind__";

/** Cor escolhida no seletor nativo; "Cor do tipo" volta ao padrão do tipo de sala. */
function ColorField({ label, value, fallback, onChange }: { label: string; value: string | undefined; fallback: string; onChange: (value: string | undefined) => void }) {
  return (
    <label className="flex items-center justify-between gap-2 text-xs">
      <span className="text-white/70">{label}</span>
      <span className="flex items-center gap-1.5">
        <input type="color" value={value ?? fallback} onChange={(event) => onChange(event.target.value)} aria-label={label} className="size-7 cursor-pointer rounded border border-white/20 bg-transparent" />
        {value && (
          <button type="button" className="text-[11px] text-white/60 underline" onClick={() => onChange(undefined)}>
            Cor do tipo
          </button>
        )}
      </span>
    </label>
  );
}

/** Aparência da sala (spec 0131, RF-38): parede, piso e onde o nome aparece. */
export function AppearanceFields({ room, onChange }: { room: StationRoom; onChange: (patch: Partial<StationRoom>) => void }) {
  const appearance = room.appearance ?? {};
  const kind = ROOM_KINDS[room.kind];
  const update = (patch: Partial<RoomAppearance>) => {
    const next = { ...appearance, ...patch };
    const cleaned = Object.fromEntries(Object.entries(next).filter(([, value]) => value !== undefined)) as RoomAppearance;
    onChange({ appearance: Object.keys(cleaned).length ? cleaned : undefined });
  };

  return (
    <div className="space-y-2 rounded-lg bg-black/20 p-2">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-white/60">Aparência</p>
      <ColorField label="Cor da parede" value={appearance.wallColor} fallback="#4e4580" onChange={(wallColor) => update({ wallColor })} />
      <div className="grid grid-cols-2 gap-1.5">
        <Select value={appearance.floorStyle ?? KIND_DEFAULT} onValueChange={(value) => update({ floorStyle: value === KIND_DEFAULT ? undefined : (value as FloorStyle) })}>
          <SelectTrigger aria-label="Tipo de piso" className={selectClass}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={KIND_DEFAULT}>Piso do tipo</SelectItem>
            {FLOOR_STYLES.map((style) => (
              <SelectItem key={style} value={style}>
                {FLOOR_STYLE_LABELS[style]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={appearance.namePlace ?? "none"} onValueChange={(value) => update({ namePlace: value === "none" ? undefined : (value as NamePlace) })}>
          <SelectTrigger aria-label="Onde o nome da sala aparece" className={selectClass}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {NAME_PLACES.map((place) => (
              <SelectItem key={place} value={place}>
                Nome: {NAME_PLACE_LABELS[place].toLowerCase()}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {appearance.floorStyle !== "none" && <ColorField label="Cor do piso" value={appearance.floorColor} fallback={kind.floor[1]} onChange={(floorColor) => update({ floorColor })} />}
    </div>
  );
}

/** Entradas do terreno (RF-39): por onde pessoas e veículos chegam e saem. */
export function GatesFields({ gates, onChange }: { gates: readonly StationGate[]; onChange: (gates: StationGate[]) => void }) {
  const setGate = (index: number, patch: Partial<StationGate>) => onChange(gates.map((gate, gateIndex) => (gateIndex === index ? { ...gate, ...patch } : gate)));
  return (
    <div className="space-y-2">
      <HintTitle
        title="Entradas do terreno"
        hint="Quem chega e quem sai passa por aqui. Sem entrada, o cliente aparece na porta da sala. O número move a entrada ao longo do muro, em metros (negativo: para a esquerda ou para cima)."
      />
      {gates.map((gate, index) => (
        <div key={index} className="grid grid-cols-[1fr_1fr_4rem_auto] items-center gap-1.5">
          <Select value={gate.side} onValueChange={(value) => setGate(index, { side: value as PlanSide })}>
            <SelectTrigger aria-label={`Lado da entrada ${index + 1}`} className={selectClass}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PLAN_SIDES.map((side) => (
                <SelectItem key={side} value={side}>
                  {PLAN_SIDE_LABELS[side]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={gate.use} onValueChange={(value) => setGate(index, { use: value as GateUse })}>
            <SelectTrigger aria-label={`Quem passa na entrada ${index + 1}`} className={selectClass}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {GATE_USES.map((use) => (
                <SelectItem key={use} value={use}>
                  {GATE_USE_LABELS[use]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            type="number"
            step={1}
            value={gate.offset}
            aria-label={`Deslocamento da entrada ${index + 1}, em metros`}
            onChange={(event) => setGate(index, { offset: Math.round(Number(event.target.value) || 0) })}
            className="h-8 border-white/20 bg-black/40 text-xs text-white"
          />
          <Button size="icon" variant="ghost" className="size-7 text-destructive" aria-label={`Tirar a entrada ${index + 1}`} onClick={() => onChange(gates.filter((_, gateIndex) => gateIndex !== index))}>
            <Trash2 />
          </Button>
        </div>
      ))}
      {gates.length < MAX_GATES && (
        <Button size="sm" variant="secondary" className="w-full" onClick={() => onChange([...gates, { side: "s", offset: 0, use: "both" }])}>
          <Plus /> Entrada
        </Button>
      )}
    </div>
  );
}
