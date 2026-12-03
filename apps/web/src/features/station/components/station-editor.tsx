"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, ArrowUpDown, Check, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { freePlanToRows, newPlannedRoom, overlappingRoomKeys, rowsToFreePlan } from "../layout/free-plan";
import { checkFreePlan } from "../layout/plan-check";
import { NERP_ROOM_KINDS, ROOM_KINDS, type RoomKindKey } from "../layout/room-kinds";
import { resolveLayout } from "../layout/station-layout";
import { STATION_TEMPLATES } from "../layout/station-templates";
import {
  MAX_FREE_ROOMS,
  MAX_ROOMS_PER_ROW,
  ROOM_NAME_MAX_LENGTH,
  ROOM_SIZES,
  ROOM_SIZE_LABELS,
  minRoomDepth,
  planWidthDepth,
  roomsFromTemplate,
  stationRoomsSchema,
  type RoomNames,
  type StationRoom,
  type StationRooms,
  type StationSettings,
} from "../lib/station-settings";
import { GameBadge, HintTitle, InfoHint } from "./game-ui";
import { AppearanceFields, GatesFields } from "./station-editor-appearance";
import { FreePlanEditor, PlanRoomFields, type RoomRef } from "./station-editor-plan";
import { RoomsMinimap } from "./station-editor-rows-map";
import { RoomFurnitureBox } from "./room-furniture-box";
import { NerpRoomFields } from "./station-editor-nerp";

type Side = "top" | "bottom";

const SIDE_LABELS: Record<Side, string> = { top: "Salas acima do corredor", bottom: "Salas abaixo do corredor" };
const selectClass = "h-8 w-full border-white/20 bg-black/40 text-xs text-white";

interface StationEditorProps {
  station: StationSettings;
  isSaving: boolean;
  onSave: (templateKey: string, roomNames: RoomNames, rooms: StationRooms) => void;
  /** Rascunho válido mostrado na estação antes de salvar; `null` volta ao salvo. */
  onPreview: (draft: { templateKey: string; rooms: StationRooms } | null) => void;
  onClose: () => void;
}

/**
 * Editor de salas da estação da empresa: começa de um modelo e monta as duas fileiras, com tamanho, nome e o galpão de
 * cada sala de galpão. Só aparece para o dono e os admins. Só oferece os tipos de sala do NERP (`NERP_ROOM_KINDS`).
 */
export function StationEditor({ station, isSaving, onSave, onPreview, onClose }: StationEditorProps) {
  const [templateKey, setTemplateKey] = useState(station.templateKey);
  const [rows, setRows] = useState<StationRooms>(() => station.rooms ?? roomsFromTemplate(station.templateKey, station.roomNames));
  const [initialRows] = useState(rows);
  const isFree = rows.mode === "free";
  const validation = useMemo(() => stationRoomsSchema.safeParse(rows), [rows]);
  // Porta bloqueada e sala sem caminho (RF-34): só dá para conferir com a estação montada.
  const planProblems = useMemo(
    () => (isFree && validation.success ? checkFreePlan(resolveLayout(templateKey, {}, validation.data)) : []),
    [isFree, validation, templateKey],
  );
  const problem = validation.success ? (planProblems[0]?.message ?? null) : validation.error.issues[0]?.message;
  const problemKeys = useMemo(
    () => new Set([...planProblems.map((planProblem) => planProblem.roomKey), ...(isFree ? overlappingRoomKeys(rows) : [])]),
    [planProblems, isFree, rows],
  );
  const roomCount = rows.top.length + rows.bottom.length;

  // A estação mostra a planta enquanto ela é editada; com um erro de preenchimento, fica a última versão válida.
  const isChanged = rows !== initialRows || templateKey !== station.templateKey;
  useEffect(() => {
    if (!isChanged) return onPreview(null);
    if (validation.success) onPreview({ templateKey, rooms: validation.data });
  }, [isChanged, validation, templateKey, onPreview]);
  useEffect(() => () => onPreview(null), [onPreview]);
  // Planta livre: a ficha só da sala escolhida na planta (RF-37).
  const [selected, setSelected] = useState<RoomRef | null>(null);
  const selectedRoom = selected ? rows[selected.side][selected.index] : undefined;
  // A sala escolhida já montada, para contar os móveis dela (spec 0131, seção 15).
  const selectedLayoutRoom = useMemo(
    () => (selected && validation.success ? resolveLayout(templateKey, {}, validation.data).rooms.find((room) => room.key === `${selected.side}-${selected.index}`) : undefined),
    [selected, validation, templateKey],
  );

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // Esc numa lista aberta fecha só a lista.
      if (event.key === "Escape" && !event.defaultPrevented && !document.querySelector("[role=listbox]")) onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const updateRow = (side: Side, change: (rooms: StationRoom[]) => StationRoom[]) => setRows((current) => ({ ...current, [side]: change([...current[side]]) }));
  const updateRoom = (side: Side, index: number, patch: Partial<StationRoom>) =>
    updateRow(side, (rooms) => rooms.map((room, roomIndex) => (roomIndex === index ? withMinDepth({ ...room, ...patch }) : room)));
  const moveRoom = (side: Side, index: number, offset: -1 | 1) =>
    updateRow(side, (rooms) => {
      const target = index + offset;
      if (target < 0 || target >= rooms.length) return rooms;
      [rooms[index], rooms[target]] = [rooms[target], rooms[index]];
      return rooms;
    });
  const switchRow = (side: Side, index: number) =>
    setRows((current) => {
      const other: Side = side === "top" ? "bottom" : "top";
      if (current[other].length >= MAX_ROOMS_PER_ROW) return current;
      return { ...current, [side]: current[side].filter((_, roomIndex) => roomIndex !== index), [other]: [...current[other], current[side][index]] };
    });
  const startFromTemplate = (key: string) => {
    setTemplateKey(key);
    setRows(isFree ? rowsToFreePlan(key, roomsFromTemplate(key)) : roomsFromTemplate(key));
  };
  const switchMode = (nextIsFree: boolean) => {
    if (nextIsFree === isFree) return;
    if (nextIsFree) return setRows(rowsToFreePlan(templateKey, rows));
    if (window.confirm("Voltar para as fileiras descarta as posições da planta. Continuar?")) setRows(freePlanToRows(rows));
  };
  const addFreeRoom = () => {
    const side: Side = rows.top.length <= rows.bottom.length ? "top" : "bottom";
    updateRow(side, (rooms) => [...rooms, newPlannedRoom(rows, "admin")]);
    setSelected({ side, index: rows[side].length });
  };

  return (
    <div role="dialog" aria-label="Editar a estação" className="absolute inset-y-0 right-0 z-20 flex w-full max-w-md flex-col border-primary/60 bg-background/80 shadow-[0_0_32px_-6px_color-mix(in_oklab,var(--primary)_70%,transparent)] backdrop-blur-xl sm:inset-y-3 sm:right-3 sm:rounded-3xl sm:border">
      <div className="flex items-center justify-between gap-2 border-b border-white/10 p-4">
        <div>
          <GameBadge>Editor</GameBadge>
          <div className="mt-1 flex items-center gap-1.5">
            <h2 className="text-lg font-semibold">Salas da estação</h2>
            <InfoHint label="Salas da estação">Vale para todos os membros.</InfoHint>
          </div>
        </div>
        <Button size="icon" variant="ghost" aria-label="Fechar o editor" onClick={onClose}>
          <X />
        </Button>
      </div>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
        <div className="space-y-2">
          <HintTitle title="Começar de um modelo" hint="Trocar o modelo refaz as salas abaixo; ajuste depois o que quiser." />
          <Select value={templateKey} onValueChange={startFromTemplate}>
            <SelectTrigger aria-label="Começar de um modelo" className="w-full border-white/20 bg-black/40 text-white">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STATION_TEMPLATES.map((template) => (
                <SelectItem key={template.key} value={template.key}>
                  {template.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-white/5 p-1" role="radiogroup" aria-label="Como as salas ficam">
          {([false, true] as const).map((option) => (
            <button
              key={String(option)}
              type="button"
              role="radio"
              aria-checked={isFree === option}
              onClick={() => switchMode(option)}
              className={`rounded-md px-2 py-1.5 text-xs ${isFree === option ? "bg-white text-black" : "text-white/70 hover:bg-white/10"}`}
            >
              {option ? "Planta livre" : "Fileiras"}
            </button>
          ))}
        </div>
        {isFree ? (
          <FreePlanEditor rows={rows} problemKeys={problemKeys} selected={selected} onSelect={setSelected} onChange={setRows} />
        ) : (
          <RoomsMinimap rows={rows} onChange={setRows} />
        )}
        {isFree ? (
          <section className="space-y-3">
            {selected && selectedRoom ? (
              <>
                {selectedRoom.plan && (
                  <PlanRoomFields
                    room={selectedRoom}
                    plan={selectedRoom.plan}
                    onChange={(patch) => updateRoom(selected.side, selected.index, { plan: { ...selectedRoom.plan!, ...patch } })}
                  />
                )}
                <RoomCard
                  room={selectedRoom}
                  isFree
                  isFirst
                  isLast
                  onChange={(patch) => updateRoom(selected.side, selected.index, patch)}
                  onMove={() => undefined}
                  onSwitchRow={() => undefined}
                  onRemove={() => {
                    updateRow(selected.side, (rooms) => rooms.filter((_, roomIndex) => roomIndex !== selected.index));
                    setSelected(null);
                  }}
                />
                {selectedLayoutRoom && <RoomFurnitureBox room={selectedLayoutRoom} isSaved={!isChanged} />}
              </>
            ) : (
              <p className="text-xs text-white/60">Toque numa sala da planta para ver e mudar o tipo, o nome, as portas e a aparência dela.</p>
            )}
            <Button size="sm" variant="secondary" className="w-full" disabled={roomCount >= MAX_FREE_ROOMS} onClick={addFreeRoom}>
              <Plus /> Adicionar sala
            </Button>
            <GatesFields gates={rows.gates ?? []} onChange={(gates) => setRows((current) => ({ ...current, gates: gates.length ? gates : undefined }))} />
          </section>
        ) : (
          (["top", "bottom"] as const).map((side) => (
            <section key={side} className="space-y-2">
              <p className="text-sm font-semibold">{SIDE_LABELS[side]}</p>
              {rows[side].map((room, index) => (
                <RoomCard
                  key={`${side}-${index}`}
                  room={room}
                  isFree={false}
                  isFirst={index === 0}
                  isLast={index === rows[side].length - 1}
                  onChange={(patch) => updateRoom(side, index, patch)}
                  onMove={(offset) => moveRoom(side, index, offset)}
                  onSwitchRow={() => switchRow(side, index)}
                  onRemove={() => updateRow(side, (rooms) => rooms.filter((_, roomIndex) => roomIndex !== index))}
                />
              ))}
              <Button
                size="sm"
                variant="secondary"
                className="w-full"
                disabled={rows[side].length >= MAX_ROOMS_PER_ROW}
                onClick={() => updateRow(side, (rooms) => [...rooms, { kind: "admin", size: "m" }])}
              >
                <Plus /> Adicionar sala
              </Button>
            </section>
          ))
        )}
      </div>
      <div className="space-y-2 border-t border-white/10 p-4">
        {problem && <p className="text-xs text-destructive">{problem}</p>}
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={onClose}>
            Cancelar
          </Button>
          <Button className="flex-1" disabled={isSaving || !!problem} onClick={() => onSave(templateKey, station.roomNames, rows)}>
            <Check /> Salvar
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Na planta livre, trocar o tipo pode pedir mais fundo (o pátio das docas do galpão): a sala cresce para trás. */
function withMinDepth(room: StationRoom): StationRoom {
  if (!room.plan) return room;
  const missing = minRoomDepth(room.kind) - planWidthDepth(room.plan).depth;
  if (missing <= 0) return room;
  const isDoorNorthSouth = room.plan.door === "n" || room.plan.door === "s";
  return { ...room, plan: isDoorNorthSouth ? { ...room.plan, sizeZ: room.plan.sizeZ + missing } : { ...room.plan, sizeX: room.plan.sizeX + missing } };
}

function RoomCard({
  room,
  isFree,
  isFirst,
  isLast,
  onChange,
  onMove,
  onSwitchRow,
  onRemove,
}: {
  room: StationRoom;
  /** Planta livre: tamanho e lugar saem da planta, não dos botões. */
  isFree: boolean;
  isFirst: boolean;
  isLast: boolean;
  onChange: (patch: Partial<StationRoom>) => void;
  onMove: (offset: -1 | 1) => void;
  onSwitchRow: () => void;
  onRemove: () => void;
}) {
  const kind = ROOM_KINDS[room.kind];
  // Trocar o tipo limpa o que era do tipo anterior (galpão, meta, e o que viesse do Órbita).
  const changeKind = (next: RoomKindKey) =>
    onChange({
      kind: next,
      trackingId: undefined,
      workspaceId: undefined,
      nerpWarehouseId: undefined,
      taskGoalPerDay: undefined,
      items: undefined,
      stationLabel: undefined,
      workerLabel: undefined,
      entryLabel: undefined,
      exitLabel: undefined,
      entryColumnIds: undefined,
      exitColumnIds: undefined,
      columnUserIds: undefined,
    });

  return (
    <div className="space-y-2 rounded-xl border border-white/10 bg-white/5 p-3">
      <div className="flex items-center gap-2">
        <span className="size-2.5 shrink-0 rounded-full" style={{ background: kind.color }} />
        <Select value={room.kind} onValueChange={(value) => changeKind(value as RoomKindKey)}>
          <SelectTrigger aria-label="Tipo da sala" className={selectClass}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {NERP_ROOM_KINDS.map((key) => (
              <SelectItem key={key} value={key}>
                {ROOM_KINDS[key].label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {!isFree && (
          <Select value={room.size} onValueChange={(value) => onChange({ size: value as StationRoom["size"], width: undefined })}>
            <SelectTrigger aria-label="Tamanho da sala" className={`${selectClass} w-28 shrink-0`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ROOM_SIZES.map((size) => (
                <SelectItem key={size} value={size}>
                  {ROOM_SIZE_LABELS[size]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>
      <Input
        value={room.name ?? ""}
        placeholder={kind.label}
        maxLength={ROOM_NAME_MAX_LENGTH}
        aria-label="Nome da sala"
        onChange={(event) => onChange({ name: event.target.value.trim() ? event.target.value : undefined })}
        className="h-8 border-white/20 bg-black/40 text-xs text-white"
      />
      {room.kind === "nerp" && <NerpRoomFields room={room} onChange={onChange} />}
      <AppearanceFields room={room} onChange={onChange} />
      <div className="flex items-center justify-end gap-1">
        {!isFree && (
          <>
            <Button size="icon" variant="ghost" className="size-7" aria-label="Mover para a esquerda" disabled={isFirst} onClick={() => onMove(-1)}>
              <ArrowLeft />
            </Button>
            <Button size="icon" variant="ghost" className="size-7" aria-label="Mover para a direita" disabled={isLast} onClick={() => onMove(1)}>
              <ArrowRight />
            </Button>
            <Button size="icon" variant="ghost" className="size-7" aria-label="Passar para o outro lado do corredor" onClick={onSwitchRow}>
              <ArrowUpDown />
            </Button>
          </>
        )}
        <Button size="icon" variant="ghost" className="size-7 text-destructive" aria-label="Tirar a sala" onClick={onRemove}>
          <Trash2 />
        </Button>
      </div>
    </div>
  );
}
