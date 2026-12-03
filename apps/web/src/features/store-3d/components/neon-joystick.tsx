"use client";

// Joystick da Loja 3D (specs/loja-3d.md, RF-4), no estilo pedido: anel neon ciano, botão azul com um círculo ciano no
// meio e as quatro setas em volta. Para cima anda, para os lados gira.
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
} from "lucide-react";
import { type PointerEvent, useRef, useState } from "react";

const RADIUS_PX = 46;

export function NeonJoystick({
  onMove,
}: {
  onMove: (x: number, y: number) => void;
}) {
  const baseRef = useRef<HTMLDivElement>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const [isActive, setIsActive] = useState(false);

  const updateFromPointer = (event: PointerEvent<HTMLDivElement>) => {
    const rect = baseRef.current!.getBoundingClientRect();
    let offsetX = event.clientX - (rect.left + rect.width / 2);
    let offsetY = event.clientY - (rect.top + rect.height / 2);
    const distance = Math.hypot(offsetX, offsetY);
    if (distance > RADIUS_PX) {
      offsetX = (offsetX / distance) * RADIUS_PX;
      offsetY = (offsetY / distance) * RADIUS_PX;
    }
    setKnob({ x: offsetX, y: offsetY });
    onMove(offsetX / RADIUS_PX, -offsetY / RADIUS_PX);
  };

  const release = () => {
    setKnob({ x: 0, y: 0 });
    setIsActive(false);
    onMove(0, 0);
  };

  return (
    <div
      ref={baseRef}
      role="application"
      aria-label="Joystick: arraste para andar e virar"
      className="relative size-36 touch-none select-none"
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        setIsActive(true);
        updateFromPointer(event);
      }}
      onPointerMove={(event) => isActive && updateFromPointer(event)}
      onPointerUp={release}
      onPointerCancel={release}
    >
      <div className="absolute inset-0 rounded-full bg-[radial-gradient(circle,rgba(59,130,246,0.35),transparent_70%)]" />
      <ChevronUp className="absolute top-0 left-1/2 size-5 -translate-x-1/2 text-cyan-300 drop-shadow-[0_0_6px_#22d3ee]" />
      <ChevronDown className="absolute bottom-0 left-1/2 size-5 -translate-x-1/2 text-cyan-300 drop-shadow-[0_0_6px_#22d3ee]" />
      <ChevronLeft className="absolute top-1/2 left-0 size-5 -translate-y-1/2 text-cyan-300 drop-shadow-[0_0_6px_#22d3ee]" />
      <ChevronRight className="absolute top-1/2 right-0 size-5 -translate-y-1/2 text-cyan-300 drop-shadow-[0_0_6px_#22d3ee]" />
      <div className="absolute inset-5 rounded-full border-[5px] border-cyan-300 bg-slate-900/70 shadow-[0_0_18px_#22d3ee,inset_0_0_12px_rgba(34,211,238,0.5)]" />
      <div
        className="absolute top-1/2 left-1/2 flex size-14 items-center justify-center rounded-full bg-[radial-gradient(circle_at_35%_30%,#7aa2ff,#3557c8_70%)] shadow-[0_6px_14px_rgba(0,0,0,0.55)]"
        style={{
          transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))`,
        }}
      >
        <div className="size-7 rounded-full border-2 border-cyan-300 shadow-[0_0_8px_#22d3ee]" />
      </div>
    </div>
  );
}
