"use client";

import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { ROOM_KINDS } from "../layout/room-kinds";
import { MAX_ROOMS_PER_ROW, ROOM_WIDTH_MAX, ROOM_WIDTH_MIN, stationRoomWidth, type StationRooms } from "../lib/station-settings";
import { HintTitle } from "./game-ui";

type Side = "top" | "bottom";

/**
 * Planta da estação vista de cima (spec 0131): as salas acima e abaixo do corredor, na largura de verdade. Arrastar uma
 * sala muda o lugar dela (inclusive para o outro lado do corredor); puxar a alça da direita muda a largura.
 */
export function RoomsMinimap({ rows, onChange }: { rows: StationRooms; onChange: (rows: StationRooms) => void }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<{ side: Side; index: number; mode: "move" | "resize"; startX: number; startWidth: number } | null>(null);
  const gap = 1.4;
  const widthOf = (side: Side) => rows[side].reduce((sum, room) => sum + stationRoomWidth(room) + gap, -gap);
  const total = Math.max(widthOf("top"), widthOf("bottom"), 1);
  const roomsOf = (side: Side) => {
    let cursor = (total - widthOf(side)) / 2;
    return rows[side].map((room, index) => {
      const width = stationRoomWidth(room);
      const rect = { x: (cursor / total) * 100, width: (width / total) * 100, room, index };
      cursor += width + gap;
      return rect;
    });
  };
  /** Ponto do mouse na planta, em unidades do desenho (0 a 100 na largura, 0 a 34 na altura). */
  const pointOf = (event: ReactPointerEvent) => {
    const box = svgRef.current!.getBoundingClientRect();
    return { x: ((event.clientX - box.left) / box.width) * 100, y: ((event.clientY - box.top) / box.height) * 34 };
  };

  const handleMove = (event: ReactPointerEvent) => {
    if (!drag) return;
    const point = pointOf(event);
    if (drag.mode === "resize") {
      const meters = Math.round(drag.startWidth + ((point.x - drag.startX) / 100) * total);
      const width = Math.min(ROOM_WIDTH_MAX, Math.max(ROOM_WIDTH_MIN, meters));
      const room = rows[drag.side][drag.index];
      if (width === stationRoomWidth(room)) return;
      const next = { ...rows, [drag.side]: rows[drag.side].map((candidate, index) => (index === drag.index ? { ...candidate, width } : candidate)) };
      onChange(next);
      return;
    }
    // Mover: o lado do corredor sai da altura do ponteiro; a posição, de qual sala está embaixo dele.
    const targetSide: Side = point.y < 17 ? "top" : "bottom";
    const others = roomsOf(targetSide).filter((rect) => !(targetSide === drag.side && rect.index === drag.index));
    const targetIndex = others.filter((rect) => rect.x + rect.width / 2 < point.x).length;
    if (targetSide === drag.side) {
      const current = rows[drag.side];
      if (targetIndex === drag.index) return;
      const moved = [...current];
      const [room] = moved.splice(drag.index, 1);
      moved.splice(targetIndex, 0, room);
      onChange({ ...rows, [drag.side]: moved });
      setDrag({ ...drag, index: targetIndex });
      return;
    }
    if (rows[targetSide].length >= MAX_ROOMS_PER_ROW) return;
    const room = rows[drag.side][drag.index];
    const from = rows[drag.side].filter((_, index) => index !== drag.index);
    const to = [...rows[targetSide]];
    to.splice(targetIndex, 0, room);
    onChange({ ...rows, [drag.side]: from, [targetSide]: to });
    setDrag({ ...drag, side: targetSide, index: targetIndex });
  };

  return (
    <div className="space-y-1">
      <HintTitle title="Planta da estação" hint="Arraste uma sala para mudar o lugar; puxe a alça da direita para mudar a largura." />
      <svg
        ref={svgRef}
        viewBox="0 0 100 34"
        className="w-full touch-none select-none rounded-lg bg-black/40"
        role="img"
        aria-label="Planta da estação com as salas acima e abaixo do corredor"
        onPointerMove={handleMove}
        onPointerUp={() => setDrag(null)}
        onPointerLeave={() => setDrag(null)}
      >
        <rect x="0" y="14" width="100" height="6" fill="rgba(255,255,255,0.15)" />
        <text x="50" y="18.2" fontSize="2.6" textAnchor="middle" fill="rgba(255,255,255,0.7)">
          corredor
        </text>
        {(["top", "bottom"] as const).map((side) =>
          roomsOf(side).map(({ x, width, room, index }) => {
            const y = side === "top" ? 1 : 21;
            const isDragging = drag?.side === side && drag.index === index;
            return (
              <g key={`${side}-${index}`}>
                <rect
                  x={x}
                  y={y}
                  width={width}
                  height={12}
                  rx={1}
                  fill={ROOM_KINDS[room.kind].color}
                  fillOpacity={isDragging ? 1 : 0.85}
                  stroke={isDragging ? "#fff" : "none"}
                  strokeWidth={0.4}
                  className="cursor-grab"
                  onPointerDown={(event) => {
                    (event.target as Element).setPointerCapture?.(event.pointerId);
                    setDrag({ side, index, mode: "move", startX: pointOf(event).x, startWidth: stationRoomWidth(room) });
                  }}
                />
                <text x={x + width / 2} y={y + 6} fontSize="2.4" textAnchor="middle" fill="#111" pointerEvents="none">
                  {(room.name ?? ROOM_KINDS[room.kind].label).slice(0, Math.max(3, Math.floor(width / 1.6)))}
                </text>
                <text x={x + width / 2} y={y + 9.5} fontSize="1.9" textAnchor="middle" fill="#111" fillOpacity={0.7} pointerEvents="none">
                  {stationRoomWidth(room)} m
                </text>
                <rect
                  x={x + width - 1.2}
                  y={y + 3}
                  width={1.2}
                  height={6}
                  rx={0.4}
                  fill="#fff"
                  fillOpacity={0.8}
                  className="cursor-ew-resize"
                  aria-label={`Mudar a largura de ${room.name ?? ROOM_KINDS[room.kind].label}`}
                  onPointerDown={(event) => {
                    event.stopPropagation();
                    (event.target as Element).setPointerCapture?.(event.pointerId);
                    setDrag({ side, index, mode: "resize", startX: pointOf(event).x, startWidth: stationRoomWidth(room) });
                  }}
                />
              </g>
            );
          }),
        )}
      </svg>
    </div>
  );
}
