"use client";

// Planta do galpão vista de cima, com arrastar (spec wms-planta-arrastar): porta-paletes e áreas do processo mudam de
// lugar e giram 90°, encaixando a cada 0,5 m. No espelho do ERP só as áreas se movem (D-2).
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { GalpaoV1 as WarehouseSnapshot } from "@/features/wms/domain/galpao-v1";
import { cn } from "@/lib/utils";
import { RotateCw, Undo2 } from "lucide-react";
import { type PointerEvent, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useMoveRacks, useSaveWarehouseAreas } from "../hooks/use-wms";
import { FLOOR_AREA_DEFAULT_NAMES } from "../lib/floor-areas";
import {
  TIPOS_DE_AREA_EDITAVEIS,
  type TipoDeAreaEditavel,
} from "../ports/galpao-comandos";

const SNAP_M = 0.5;
const DOCK_NAME = /^doca/i;
const AREA_COLORS: Record<string, string> = {
  ENTRANCE: "#22c55e",
  SECTOR: "#8b5cf6",
  EXIT: "#ef4444",
  DEPOSIT: "#0ea5e9",
  RESTRICTED_AREA: "#f97316",
  AISLE: "#94a3b8",
};
const DOCK_COLOR = "#eab308";
const RACK_COLOR = "#ea580c";

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
}

interface Piece {
  key: string;
  kind: "rack" | "area";
  id: string;
  label: string;
  color: string;
  rect: Rect;
  isMovable: boolean;
  /** Só áreas: o que vai de volta para `saveAreas`. */
  area?: { type: TipoDeAreaEditavel; name: string | null; updatedAt: string };
}

type RawRect = {
  kind?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  rotation?: number;
};

const isEditableAreaType = (type: string): type is TipoDeAreaEditavel =>
  (TIPOS_DE_AREA_EDITAVEIS as readonly string[]).includes(type);
const snap = (value: number) => Math.round(value / SNAP_M) * SNAP_M;
const isTurned = (rect: Rect) => Math.abs(rect.rotation % 180) === 90;

/** Caixa no chão (sem giro) do retângulo girado em volta do centro. */
function boxOf(rect: Rect) {
  const spanX = isTurned(rect) ? rect.height : rect.width;
  const spanY = isTurned(rect) ? rect.width : rect.height;
  const centerX = rect.x + rect.width / 2;
  const centerY = rect.y + rect.height / 2;
  return {
    minX: centerX - spanX / 2,
    minY: centerY - spanY / 2,
    maxX: centerX + spanX / 2,
    maxY: centerY + spanY / 2,
  };
}

/** Puxa o retângulo para dentro do galpão, mantendo o tamanho. */
function clampInside(rect: Rect, widthM: number, lengthM: number): Rect {
  const box = boxOf(rect);
  const shiftX =
    box.minX < 0 ? -box.minX : box.maxX > widthM ? widthM - box.maxX : 0;
  const shiftY =
    box.minY < 0 ? -box.minY : box.maxY > lengthM ? lengthM - box.maxY : 0;
  return { ...rect, x: rect.x + shiftX, y: rect.y + shiftY };
}

function overlaps(first: Rect, second: Rect) {
  const a = boxOf(first);
  const b = boxOf(second);
  const gap = 0.01;
  return (
    a.minX < b.maxX - gap &&
    b.minX < a.maxX - gap &&
    a.minY < b.maxY - gap &&
    b.minY < a.maxY - gap
  );
}

function piecesOf(snapshot: WarehouseSnapshot): Piece[] {
  const canMoveRacks = snapshot.capabilities.includes("estrutura");
  const canMoveAreas = snapshot.capabilities.includes("areas");
  const racks: Piece[] = snapshot.racks.flatMap((rack) =>
    // Porta-palete com vagas de chão é a própria área: acompanha a área (D-4).
    rack.placement && !rack.floorArea
      ? [
          {
            key: `rack:${rack.id}`,
            kind: "rack" as const,
            id: rack.id,
            label: rack.name,
            color: RACK_COLOR,
            rect: { ...rack.placement },
            isMovable: canMoveRacks,
          },
        ]
      : [],
  );
  const areas: Piece[] = snapshot.areas.flatMap((area) => {
    const geometry = area.geometry as RawRect | null;
    if (geometry?.kind !== "RECT" || !geometry.width || !geometry.height)
      return [];
    const isDock = DOCK_NAME.test(area.name?.trim() ?? "");
    const label =
      area.name?.trim() || FLOOR_AREA_DEFAULT_NAMES[area.type] || "Área";
    const rect = {
      x: geometry.x ?? 0,
      y: geometry.y ?? 0,
      width: geometry.width,
      height: geometry.height,
      rotation: geometry.rotation ?? 0,
    };
    const isEditable = isEditableAreaType(area.type);
    return [
      {
        key: `area:${area.id}`,
        kind: "area" as const,
        id: area.id,
        label,
        color: isDock ? DOCK_COLOR : (AREA_COLORS[area.type] ?? "#64748b"),
        rect,
        isMovable: canMoveAreas && isEditable,
        area: isEditable
          ? {
              type: area.type as TipoDeAreaEditavel,
              name: area.name,
              updatedAt: area.updatedAt,
            }
          : undefined,
      },
    ];
  });
  // Áreas por baixo: o porta-palete fica clicável por cima delas.
  return [...areas, ...racks];
}

const sameRect = (first: Rect, second: Rect) =>
  Math.abs(first.x - second.x) < 0.001 &&
  Math.abs(first.y - second.y) < 0.001 &&
  first.rotation % 360 === second.rotation % 360;

export function WarehousePlanCard({
  snapshot,
}: {
  snapshot: WarehouseSnapshot;
}) {
  const { widthM, lengthM } = snapshot.warehouse;
  const saved = useMemo(() => piecesOf(snapshot), [snapshot]);
  const [rects, setRects] = useState<Record<string, Rect>>({});
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [drag, setDrag] = useState<{
    key: string;
    pointerX: number;
    pointerY: number;
    start: Rect;
  } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const moveRacks = useMoveRacks();
  const saveAreas = useSaveWarehouseAreas();

  // Planta nova do servidor (depois de salvar ou de outra pessoa mexer): descarta o rascunho. Comparar pelas posições,
  // não pelo objeto, para a releitura de rotina da página não apagar o que a pessoa está arrastando.
  const savedSignature = saved
    .map(
      (piece) =>
        `${piece.key}@${piece.rect.x},${piece.rect.y},${piece.rect.rotation}`,
    )
    .join("|");
  const [draftSignature, setDraftSignature] = useState(savedSignature);
  if (draftSignature !== savedSignature) {
    setDraftSignature(savedSignature);
    setRects({});
  }

  const savedByKey = new Map(saved.map((piece) => [piece.key, piece.rect]));
  const pieces = saved.map((piece) => ({
    ...piece,
    rect: rects[piece.key] ?? piece.rect,
  }));
  const changed = pieces.filter((piece) => {
    const original = savedByKey.get(piece.key);
    return (
      !!rects[piece.key] && !!original && !sameRect(rects[piece.key], original)
    );
  });
  const overlapping = new Set<string>();
  // Só porta-paletes entre si e com áreas: área sobre área é comum (doca dentro da expedição).
  pieces.forEach((piece, index) => {
    if (piece.kind !== "rack") return;
    pieces.forEach((other, otherIndex) => {
      if (
        otherIndex === index ||
        (other.kind === "area" && DOCK_NAME.test(other.label))
      )
        return;
      if (overlaps(piece.rect, other.rect)) {
        overlapping.add(piece.key);
        if (other.kind === "rack") overlapping.add(other.key);
      }
    });
  });
  const selected = pieces.find((piece) => piece.key === selectedKey) ?? null;
  const isSaving = moveRacks.isPending || saveAreas.isPending;
  const lockedRackCount = saved.filter(
    (piece) => piece.kind === "rack" && !piece.isMovable,
  ).length;

  const toMeters = (clientX: number, clientY: number) => {
    const matrix = svgRef.current?.getScreenCTM()?.inverse();
    if (!matrix) return null;
    const point = new DOMPoint(clientX, clientY).matrixTransform(matrix);
    return { x: point.x, y: point.y };
  };

  const startDrag = (event: PointerEvent<SVGGElement>, piece: Piece) => {
    setSelectedKey(piece.key);
    if (!piece.isMovable) return;
    const point = toMeters(event.clientX, event.clientY);
    if (!point) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({
      key: piece.key,
      pointerX: point.x,
      pointerY: point.y,
      start: piece.rect,
    });
  };

  const moveDrag = (event: PointerEvent<SVGGElement>) => {
    if (!drag) return;
    const point = toMeters(event.clientX, event.clientY);
    if (!point) return;
    const next = {
      ...drag.start,
      x: snap(drag.start.x + point.x - drag.pointerX),
      y: snap(drag.start.y + point.y - drag.pointerY),
    };
    setRects((current) => ({
      ...current,
      [drag.key]: clampInside(next, widthM, lengthM),
    }));
  };

  const rotateSelected = () => {
    if (!selected?.isMovable) return;
    const next = clampInside(
      { ...selected.rect, rotation: (selected.rect.rotation + 90) % 360 },
      widthM,
      lengthM,
    );
    setRects((current) => ({ ...current, [selected.key]: next }));
  };

  const save = async () => {
    if (
      overlapping.size > 0 &&
      !window.confirm(
        "Há porta-paletes por cima de outra peça (em vermelho). Salvar assim mesmo?",
      )
    )
      return;
    const rackMoves = changed
      .filter((piece) => piece.kind === "rack")
      .map((piece) => ({
        rackId: piece.id,
        x: piece.rect.x,
        y: piece.rect.y,
        rotation: piece.rect.rotation,
      }));
    const areaChanges = changed.flatMap((piece) =>
      piece.kind === "area" && piece.area
        ? [
            {
              kind: "update" as const,
              id: piece.id,
              expectedUpdatedAt: piece.area.updatedAt,
              area: {
                type: piece.area.type,
                name: piece.area.name,
                geometry: piece.rect,
              },
            },
          ]
        : [],
    );
    try {
      if (rackMoves.length > 0)
        await moveRacks.mutateAsync({
          floorPlanId: snapshot.warehouse.id,
          moves: rackMoves,
        });
      if (areaChanges.length > 0) {
        const { results } = await saveAreas.mutateAsync({
          floorPlanId: snapshot.warehouse.id,
          changes: areaChanges,
        });
        const problem = results.find((result) => result.status !== "ok");
        if (problem) {
          toast.error(
            problem.status === "conflict"
              ? "Outra pessoa mexeu nas áreas antes. A planta foi recarregada."
              : `Área não salva: ${"reason" in problem ? problem.reason : ""}`,
          );
          return;
        }
      }
      toast.success("Planta salva");
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Não foi possível salvar a planta.",
      );
    }
  };

  const fontSize = Math.max(0.6, Math.min(widthM, lengthM) / 40);

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <div>
          <CardTitle>Planta do galpão</CardTitle>
          <p className="text-muted-foreground text-xs">
            Arraste as peças para arrumar o galpão. Encaixa a cada 0,5 m.
            {lockedRackCount > 0 &&
              " Porta-paletes do ERP ficam no lugar: a sincronização define a posição deles."}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {changed.length > 0 && (
            <Badge variant="secondary">{changed.length} alteração(ões)</Badge>
          )}
          <Button
            size="sm"
            variant="outline"
            disabled={!selected?.isMovable}
            onClick={rotateSelected}
          >
            <RotateCw /> Girar
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={changed.length === 0 || isSaving}
            onClick={() => setRects({})}
          >
            <Undo2 /> Desfazer
          </Button>
          <Button
            size="sm"
            disabled={changed.length === 0 || isSaving}
            onClick={save}
          >
            {isSaving ? "Salvando..." : "Salvar"}
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        <svg
          ref={svgRef}
          viewBox={`-1 -1 ${widthM + 2} ${lengthM + 2}`}
          className="bg-muted/40 max-h-[70vh] w-full touch-none rounded-md border select-none"
          role="img"
          aria-label={`Planta do galpão ${snapshot.warehouse.name}, ${widthM} × ${lengthM} m`}
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) setSelectedKey(null);
          }}
        >
          <rect
            x={0}
            y={0}
            width={widthM}
            height={lengthM}
            fill="var(--background)"
            stroke="currentColor"
            strokeOpacity={0.4}
            strokeWidth={0.15}
          />
          {pieces.map((piece) => {
            const { x, y, width, height, rotation } = piece.rect;
            const centerX = x + width / 2;
            const centerY = y + height / 2;
            const isSelected = piece.key === selectedKey;
            const isOverlapping = overlapping.has(piece.key);
            const box = boxOf(piece.rect);
            return (
              <g
                key={piece.key}
                className={cn(
                  piece.isMovable ? "cursor-grab" : "cursor-default",
                  drag?.key === piece.key && "cursor-grabbing",
                )}
                onPointerDown={(event) => startDrag(event, piece)}
                onPointerMove={moveDrag}
                onPointerUp={() => setDrag(null)}
                onPointerCancel={() => setDrag(null)}
              >
                <title>{`${piece.label}${piece.isMovable ? "" : " (fixo)"}`}</title>
                <rect
                  x={x}
                  y={y}
                  width={width}
                  height={height}
                  transform={`rotate(${rotation} ${centerX} ${centerY})`}
                  fill={isOverlapping ? "#dc2626" : piece.color}
                  fillOpacity={piece.kind === "rack" ? 0.85 : 0.25}
                  stroke={
                    isSelected
                      ? "#2563eb"
                      : isOverlapping
                        ? "#dc2626"
                        : piece.color
                  }
                  strokeWidth={isSelected ? 0.25 : 0.1}
                  strokeDasharray={piece.isMovable ? undefined : "0.3 0.2"}
                />
                {piece.kind === "area" && (
                  <text
                    x={centerX}
                    y={centerY}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fontSize={Math.min(fontSize, Math.min(width, height) / 3, (width * 1.6) / Math.max(piece.label.length, 1))}
                    fontWeight={600}
                    fill="currentColor"
                    className="pointer-events-none"
                  >
                    {piece.label}
                  </text>
                )}
                {piece.kind === "rack" && isSelected && (
                  <text
                    x={centerX}
                    y={box.minY - 0.4}
                    textAnchor="middle"
                    fontSize={fontSize * 0.8}
                    fill="currentColor"
                    className="pointer-events-none"
                  >
                    {piece.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
        <p className="text-muted-foreground mt-2 text-xs">
          {selected
            ? `${selected.label}${selected.isMovable ? "" : " — fixo"}`
            : `${widthM} × ${lengthM} m · toque numa peça para selecionar`}
        </p>
      </CardContent>
    </Card>
  );
}
