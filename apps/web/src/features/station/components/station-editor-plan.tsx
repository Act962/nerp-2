"use client";

import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useStationWarehouses } from "../hooks/use-station";
import { ROOM_KINDS } from "../layout/room-kinds";
import { boxContact, CONNECTOR_MIN_LENGTH, type Box } from "../layout/station-layout";
import { PLAN_SIDES, PLAN_SIDE_LABELS, PLAN_SIZE_MIN, planSizeMaxOf, planWidthDepth, type PlanSide, type RoomPlan, type StationRoom, type StationRooms } from "../lib/station-settings";
import { HintTitle, InfoHint } from "./game-ui";

type Side = "top" | "bottom";
export type RoomRef = { side: Side; index: number };
/** Alças nos quatro lados: direita e baixo crescem para fora; esquerda e cima puxam o canto oposto fixo. */
type DragMode = "move" | "resize-x" | "resize-z" | "resize-left" | "resize-top";

const MARGIN_M = 4;
const DOOR_M = 3;
const selectClass = "h-8 w-full border-white/20 bg-black/40 text-xs text-white";

interface Frame {
  minX: number;
  minZ: number;
  width: number;
  height: number;
}

function frameOf(rows: StationRooms): Frame {
  const plans = [...rows.top, ...rows.bottom].flatMap((room) => (room.plan ? [room.plan] : []));
  if (!plans.length) return { minX: -20, minZ: -15, width: 40, height: 30 };
  const minX = Math.min(...plans.map((plan) => plan.minX)) - MARGIN_M;
  const minZ = Math.min(...plans.map((plan) => plan.minZ)) - MARGIN_M;
  const maxX = Math.max(...plans.map((plan) => plan.minX + plan.sizeX)) + MARGIN_M;
  const maxZ = Math.max(...plans.map((plan) => plan.minZ + plan.sizeZ)) + MARGIN_M;
  return { minX, minZ, width: maxX - minX, height: maxZ - minZ };
}

/** Ao arrastar, a sala gruda na parede vizinha a até esta distância (spec station-ligacao-entre-salas, D-4). */
const SNAP_TO_WALL_M = 1;

const boxOfPlan = (plan: RoomPlan): Box => ({ minX: plan.minX, maxX: plan.minX + plan.sizeX, minZ: plan.minZ, maxZ: plan.minZ + plan.sizeZ });

/** Encosta a sala na parede da vizinha mais perto, se ela estiver a até 1 m e as duas se cruzarem no outro eixo. */
function snapToNeighbor(plan: RoomPlan, others: readonly RoomPlan[]): Pick<RoomPlan, "minX" | "minZ"> {
  let { minX, minZ } = plan;
  others.forEach((other) => {
    const crossesZ = minZ < other.minZ + other.sizeZ && other.minZ < minZ + plan.sizeZ;
    const crossesX = minX < other.minX + other.sizeX && other.minX < minX + plan.sizeX;
    if (crossesZ) {
      if (Math.abs(minX + plan.sizeX - other.minX) <= SNAP_TO_WALL_M) minX = other.minX - plan.sizeX;
      else if (Math.abs(other.minX + other.sizeX - minX) <= SNAP_TO_WALL_M) minX = other.minX + other.sizeX;
    }
    if (crossesX) {
      if (Math.abs(minZ + plan.sizeZ - other.minZ) <= SNAP_TO_WALL_M) minZ = other.minZ - plan.sizeZ;
      else if (Math.abs(other.minZ + other.sizeZ - minZ) <= SNAP_TO_WALL_M) minZ = other.minZ + other.sizeZ;
    }
  });
  return { minX, minZ };
}

/** Vão de uma porta no desenho: um traço branco na parede. */
function doorMark(plan: RoomPlan, side: PlanSide, offset: number) {
  const isNorthSouth = side === "n" || side === "s";
  const half = (isNorthSouth ? plan.sizeX : plan.sizeZ) / 2 - DOOR_M / 2 - 0.4;
  const along = Math.max(-Math.max(0, half), Math.min(Math.max(0, half), offset));
  const centerX = plan.minX + plan.sizeX / 2;
  const centerZ = plan.minZ + plan.sizeZ / 2;
  if (isNorthSouth) {
    const z = side === "n" ? plan.minZ : plan.minZ + plan.sizeZ;
    return { x1: centerX + along - DOOR_M / 2, x2: centerX + along + DOOR_M / 2, y1: z, y2: z };
  }
  const x = side === "w" ? plan.minX : plan.minX + plan.sizeX;
  return { x1: x, x2: x, y1: centerZ + along - DOOR_M / 2, y2: centerZ + along + DOOR_M / 2 };
}

/**
 * Planta livre (spec 0131, seção 12): cada sala é um retângulo no terreno. Arrastar move (grade de 1 m); as alças da
 * direita e de baixo mudam a largura e o fundo. A sala escolhida mostra a porta, as portas extras e se é área aberta.
 */
export function FreePlanEditor({
  rows,
  problemKeys,
  selected,
  onSelect,
  onChange,
}: {
  rows: StationRooms;
  problemKeys: ReadonlySet<string>;
  selected: RoomRef | null;
  onSelect: (ref: RoomRef | null) => void;
  onChange: (rows: StationRooms) => void;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const setSelected = onSelect;
  const [drag, setDrag] = useState<{ ref: RoomRef; mode: DragMode; grabX: number; grabZ: number; start: RoomPlan; frame: Frame } | null>(null);
  // Durante o arraste o enquadramento fica parado; senão a planta "fugiria" do ponteiro.
  const frame = drag?.frame ?? frameOf(rows);

  const pointOf = (event: ReactPointerEvent) => {
    const svg = svgRef.current!;
    const matrix = svg.getScreenCTM();
    if (!matrix) return { x: 0, z: 0 };
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    return { x: point.x, z: point.y };
  };
  const roomOf = (ref: RoomRef): StationRoom | undefined => rows[ref.side][ref.index];
  // Sala NERP não fica menor que o galpão escolhido: os porta-paletes têm medida fixa e todos precisam caber.
  const hasNerpRoom = [...rows.top, ...rows.bottom].some((room) => room.kind === "nerp" && room.nerpWarehouseId);
  const nerpWarehouses = useStationWarehouses(hasNerpRoom).data?.warehouses ?? [];
  const minSizeOf = (room: StationRoom | undefined, axis: "x" | "z") => {
    const warehouse = room?.kind === "nerp" ? nerpWarehouses.find((candidate) => candidate.id === room.nerpWarehouseId) : undefined;
    if (!warehouse) return PLAN_SIZE_MIN;
    return Math.max(PLAN_SIZE_MIN, Math.ceil(axis === "x" ? warehouse.widthM : warehouse.lengthM));
  };
  const updatePlan = (ref: RoomRef, patch: Partial<RoomPlan>) =>
    onChange({ ...rows, [ref.side]: rows[ref.side].map((room, index) => (index === ref.index && room.plan ? { ...room, plan: { ...room.plan, ...patch } } : room)) });

  const startDrag = (event: ReactPointerEvent, ref: RoomRef, mode: DragMode) => {
    const plan = roomOf(ref)?.plan;
    if (!plan) return;
    event.stopPropagation();
    (event.target as Element).setPointerCapture?.(event.pointerId);
    const point = pointOf(event);
    setSelected(ref);
    setDrag({ ref, mode, grabX: point.x, grabZ: point.z, start: plan, frame });
  };
  const handleMove = (event: ReactPointerEvent) => {
    if (!drag) return;
    const point = pointOf(event);
    const deltaX = Math.round(point.x - drag.grabX);
    const deltaZ = Math.round(point.z - drag.grabZ);
    const room = roomOf(drag.ref);
    const sizeMax = planSizeMaxOf(room?.kind ?? "common");
    const clampSize = (size: number, axis: "x" | "z") => Math.min(sizeMax, Math.max(minSizeOf(room, axis), size));
    const others = [...rows.top, ...rows.bottom].flatMap((other) => (other !== room && other.plan && !other.plan.open ? [other.plan] : []));
    const resizeFromLeft = () => {
      const sizeX = clampSize(drag.start.sizeX - deltaX, "x");
      return { sizeX, minX: drag.start.minX + drag.start.sizeX - sizeX };
    };
    const resizeFromTop = () => {
      const sizeZ = clampSize(drag.start.sizeZ - deltaZ, "z");
      return { sizeZ, minZ: drag.start.minZ + drag.start.sizeZ - sizeZ };
    };
    const patch: Partial<RoomPlan> =
      drag.mode === "move"
        ? room?.plan && !room.plan.open
          ? snapToNeighbor({ ...drag.start, minX: drag.start.minX + deltaX, minZ: drag.start.minZ + deltaZ }, others)
          : { minX: drag.start.minX + deltaX, minZ: drag.start.minZ + deltaZ }
        : drag.mode === "resize-x"
          ? { sizeX: clampSize(drag.start.sizeX + deltaX, "x") }
          : drag.mode === "resize-left"
            ? resizeFromLeft()
            : drag.mode === "resize-top"
              ? resizeFromTop()
              : { sizeZ: clampSize(drag.start.sizeZ + deltaZ, "z") };
    const current = roomOf(drag.ref)?.plan;
    if (current && Object.entries(patch).every(([key, value]) => current[key as keyof RoomPlan] === value)) return;
    updatePlan(drag.ref, patch);
  };
  const endDrag = () => setDrag(null);

  const all = (["top", "bottom"] as const).flatMap((side) => rows[side].map((room, index) => ({ room, ref: { side, index } })));
  const closedPlans = all.flatMap(({ room }) => (room.plan && !room.plan.open ? [room.plan] : []));
  const contacts = closedPlans.flatMap((plan, index) =>
    closedPlans.slice(index + 1).flatMap((other) => {
      const contact = boxContact(boxOfPlan(plan), boxOfPlan(other));
      return contact ? [contact] : [];
    }),
  );

  return (
    <div className="space-y-2">
      <HintTitle title="Planta da estação" hint="Arraste uma sala para qualquer lugar; puxe as alças brancas para mudar a largura e o fundo. Toque numa sala para ver e mudar tudo dela." />
      <svg
        ref={svgRef}
        viewBox={`${frame.minX} ${frame.minZ} ${frame.width} ${frame.height}`}
        className="w-full touch-none select-none rounded-lg bg-black/40"
        role="img"
        aria-label="Planta livre da estação vista de cima"
        onPointerMove={handleMove}
        onPointerUp={endDrag}
        onPointerLeave={endDrag}
        onPointerDown={() => setSelected(null)}
      >
        {(rows.gates ?? []).map((gate, index) => {
          const isNorthSouth = gate.side === "n" || gate.side === "s";
          const edge = isNorthSouth ? frame.width : frame.height;
          const along = Math.max(-(edge / 2 - 2.5), Math.min(edge / 2 - 2.5, gate.offset));
          const x = isNorthSouth ? frame.minX + frame.width / 2 + along : gate.side === "w" ? frame.minX : frame.minX + frame.width;
          const z = isNorthSouth ? (gate.side === "n" ? frame.minZ : frame.minZ + frame.height) : frame.minZ + frame.height / 2 + along;
          const color = gate.use === "people" ? "#3de0f0" : gate.use === "vehicles" ? "#ffa53d" : "#43d17a";
          return (
            <line
              key={`gate-${index}`}
              x1={isNorthSouth ? x - 2 : x}
              x2={isNorthSouth ? x + 2 : x}
              y1={isNorthSouth ? z : z - 2}
              y2={isNorthSouth ? z : z + 2}
              stroke={color}
              strokeWidth={1.2}
              pointerEvents="none"
            />
          );
        })}
        {all.map(({ room, ref }) => {
          const plan = room.plan;
          if (!plan) return null;
          const key = `${ref.side}-${ref.index}`;
          const isSelected = selected?.side === ref.side && selected.index === ref.index;
          const hasProblem = problemKeys.has(key);
          const label = room.name ?? ROOM_KINDS[room.kind].label;
          const fontSize = Math.max(1.1, Math.min(2.2, plan.sizeX / 7));
          return (
            <g key={key}>
              <rect
                x={plan.minX}
                y={plan.minZ}
                width={plan.sizeX}
                height={plan.sizeZ}
                fill={ROOM_KINDS[room.kind].color}
                fillOpacity={plan.open ? 0.35 : 0.85}
                stroke={hasProblem ? "#ff4d4f" : isSelected ? "#fff" : plan.open ? ROOM_KINDS[room.kind].color : "rgba(0,0,0,0.35)"}
                strokeWidth={hasProblem || isSelected ? 0.5 : 0.25}
                strokeDasharray={plan.open ? "1 0.6" : undefined}
                className="cursor-grab"
                onPointerDown={(event) => startDrag(event, ref, "move")}
              />
              {[{ side: plan.door, offset: 0 }, ...(plan.extraDoors ?? [])].map((door, index) => (
                <line key={index} {...doorMark(plan, door.side, door.offset)} stroke={index === 0 ? "#ffffff" : "#ffe58a"} strokeWidth={0.8} pointerEvents="none" />
              ))}
              <text x={plan.minX + plan.sizeX / 2} y={plan.minZ + plan.sizeZ / 2} fontSize={fontSize} textAnchor="middle" fill="#111" pointerEvents="none">
                {label.slice(0, Math.max(3, Math.floor(plan.sizeX / (fontSize * 0.6))))}
              </text>
              <text x={plan.minX + plan.sizeX / 2} y={plan.minZ + plan.sizeZ / 2 + fontSize * 1.1} fontSize={fontSize * 0.75} textAnchor="middle" fill="#111" fillOpacity={0.7} pointerEvents="none">
                {plan.sizeX} × {plan.sizeZ} m
              </text>
              <rect
                x={plan.minX + plan.sizeX - 0.7}
                y={plan.minZ + plan.sizeZ / 2 - 1.5}
                width={0.7}
                height={3}
                rx={0.3}
                fill="#fff"
                fillOpacity={0.85}
                className="cursor-ew-resize"
                aria-label={`Mudar a largura de ${label}`}
                onPointerDown={(event) => startDrag(event, ref, "resize-x")}
              />
              <rect
                x={plan.minX + plan.sizeX / 2 - 1.5}
                y={plan.minZ + plan.sizeZ - 0.7}
                width={3}
                height={0.7}
                rx={0.3}
                fill="#fff"
                fillOpacity={0.85}
                className="cursor-ns-resize"
                aria-label={`Mudar o fundo de ${label}`}
                onPointerDown={(event) => startDrag(event, ref, "resize-z")}
              />
              <rect
                x={plan.minX}
                y={plan.minZ + plan.sizeZ / 2 - 1.5}
                width={0.7}
                height={3}
                rx={0.3}
                fill="#fff"
                fillOpacity={0.85}
                className="cursor-ew-resize"
                aria-label={`Mudar a largura de ${label} pela esquerda`}
                onPointerDown={(event) => startDrag(event, ref, "resize-left")}
              />
              <rect
                x={plan.minX + plan.sizeX / 2 - 1.5}
                y={plan.minZ}
                width={3}
                height={0.7}
                rx={0.3}
                fill="#fff"
                fillOpacity={0.85}
                className="cursor-ns-resize"
                aria-label={`Mudar o fundo de ${label} por cima`}
                onPointerDown={(event) => startDrag(event, ref, "resize-top")}
              />
            </g>
          );
        })}
        {contacts.map((contact, index) => {
          const isAlongZ = contact.isAlongZ;
          const middle = (contact.from + contact.to) / 2;
          const hasDoor = contact.to - contact.from >= CONNECTOR_MIN_LENGTH;
          return (
            <g key={`contact-${index}`} pointerEvents="none">
              <line
                x1={isAlongZ ? contact.line : contact.from}
                x2={isAlongZ ? contact.line : contact.to}
                y1={isAlongZ ? contact.from : contact.line}
                y2={isAlongZ ? contact.to : contact.line}
                stroke="#22c55e"
                strokeWidth={0.9}
              />
              {hasDoor && (
                <line
                  x1={isAlongZ ? contact.line : middle - 1.5}
                  x2={isAlongZ ? contact.line : middle + 1.5}
                  y1={isAlongZ ? middle - 1.5 : contact.line}
                  y2={isAlongZ ? middle + 1.5 : contact.line}
                  stroke="#ffffff"
                  strokeWidth={1.1}
                />
              )}
            </g>
          );
        })}
      </svg>
      {contacts.length > 0 && (
        <p className="text-[11px] text-emerald-300">
          Em verde, salas encostadas: viram uma parede só, com porta de ligação no meio.
          {contacts.some((contact) => contact.to - contact.from < CONNECTOR_MIN_LENGTH) && " Trecho com menos de 4 m fica sem porta."}
        </p>
      )}
    </div>
  );
}

export function PlanRoomFields({ room, plan, onChange }: { room: StationRoom; plan: RoomPlan; onChange: (patch: Partial<RoomPlan>) => void }) {
  const extraDoors = plan.extraDoors ?? [];
  const { width, depth } = planWidthDepth(plan);
  const setExtraDoor = (index: number, patch: Partial<(typeof extraDoors)[number]>) =>
    onChange({ extraDoors: extraDoors.map((door, doorIndex) => (doorIndex === index ? { ...door, ...patch } : door)) });

  return (
    <div className="space-y-2 rounded-xl border border-white/10 bg-white/5 p-3">
      <p className="text-xs font-semibold">
        {room.name ?? ROOM_KINDS[room.kind].label} · {width} m de largura × {depth} m de fundo
      </p>
      <label className="flex items-center justify-between gap-2 text-xs">
        <span className="text-white/70">Porta principal (a sala se vira para ela)</span>
        <Select value={plan.door} onValueChange={(value) => onChange({ door: value as PlanSide })}>
          <SelectTrigger aria-label="Lado da porta principal" className={`${selectClass} w-32`}>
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
      </label>
      <label className="flex items-center gap-2 text-xs">
        <input type="checkbox" checked={plan.open === true} onChange={(event) => onChange({ open: event.target.checked || undefined })} className="size-4 accent-primary" />
        <span>Área aberta, sem parede (pátio, estacionamento, entrada)</span>
      </label>
      {extraDoors.length > 0 && (
        <div className="flex items-center gap-1.5">
          <p className="text-xs">Portas extras</p>
          <InfoHint label="Portas extras">O número move a porta extra ao longo da parede, em metros (negativo: para a esquerda ou para cima).</InfoHint>
        </div>
      )}
      {extraDoors.map((door, index) => (
        <div key={index} className="grid grid-cols-[1fr_5rem_auto] items-center gap-1.5">
          <Select value={door.side} onValueChange={(value) => setExtraDoor(index, { side: value as PlanSide })}>
            <SelectTrigger aria-label={`Lado da porta extra ${index + 1}`} className={selectClass}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PLAN_SIDES.map((side) => (
                <SelectItem key={side} value={side}>
                  Porta extra: {PLAN_SIDE_LABELS[side].toLowerCase()}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            type="number"
            value={door.offset}
            step={1}
            aria-label={`Deslocamento da porta extra ${index + 1}, em metros`}
            onChange={(event) => setExtraDoor(index, { offset: Math.round(Number(event.target.value) || 0) })}
            className="h-8 border-white/20 bg-black/40 text-xs text-white"
          />
          <Button size="icon" variant="ghost" className="size-7 text-destructive" aria-label={`Tirar a porta extra ${index + 1}`} onClick={() => onChange({ extraDoors: extraDoors.filter((_, doorIndex) => doorIndex !== index) })}>
            <Trash2 />
          </Button>
        </div>
      ))}
      {extraDoors.length < 2 && (
        <Button size="sm" variant="secondary" className="w-full" onClick={() => onChange({ extraDoors: [...extraDoors, { side: plan.door === "e" ? "w" : "e", offset: 0 }] })}>
          <Plus /> Porta extra
        </Button>
      )}
    </div>
  );
}
