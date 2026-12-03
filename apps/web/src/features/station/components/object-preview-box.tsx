"use client";

import { useEffect, useRef, useState } from "react";
import { ObjectPreview } from "../engine/object-preview";
import type { ProductionTarget, StationEngine } from "../engine/station-engine";

const SOURCE_CHECK_MS = 300;

/**
 * Quadro com o objeto escolhido em 3D (spec 0131, seção 13). Arrastar para os lados gira o objeto de 15 em 15 graus:
 * esse é o giro dele na estação. Sem `onRotate`, só mostra (quem não edita a estação).
 */
export function ObjectPreviewBox({
  engine,
  target,
  rotation,
  onRotate,
}: {
  engine: StationEngine;
  target: ProductionTarget;
  rotation: number;
  onRotate?: (deg: number) => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<ObjectPreview | null>(null);
  const onRotateRef = useRef(onRotate);
  const rotationRef = useRef(rotation);
  const targetKey = target.type === "car" ? `car:${target.cardId}` : `post:${target.roomKey}:${target.columnId}`;
  // A estação refaz o objeto quando muda a cor, o tipo ou a planta (inclusive no rascunho): a prévia copia o novo.
  const [source, setSource] = useState(() => engine.previewSource(target));

  useEffect(() => {
    onRotateRef.current = onRotate;
    rotationRef.current = rotation;
  });

  useEffect(() => {
    const check = () => setSource(engine.previewSource(target));
    check();
    const timer = setInterval(check, SOURCE_CHECK_MS);
    return () => clearInterval(timer);
    // O alvo muda só quando muda a chave.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, targetKey]);

  useEffect(() => {
    if (!hostRef.current || !source) return;
    const preview = new ObjectPreview(hostRef.current, source, rotationRef.current, onRotateRef.current ? (deg) => onRotateRef.current?.(deg) : null);
    previewRef.current = preview;
    return () => {
      preview.dispose();
      previewRef.current = null;
    };
    // O giro chega pelo efeito de baixo.
  }, [source]);

  useEffect(() => {
    previewRef.current?.setRotation(rotation);
  }, [rotation]);

  return (
    <div className="relative overflow-hidden rounded-2xl border border-primary/50 bg-gradient-to-b from-primary/20 to-background/40">
      <div ref={hostRef} className="h-48 w-full" aria-label="Prévia 3D do objeto" role="img" />
      <span className="pointer-events-none absolute right-2 top-2 rounded-full bg-background/80 px-2 py-0.5 text-xs font-bold tabular-nums">{rotation}°</span>
      {onRotate && <span className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 text-[11px] text-white/70">Arraste para girar</span>}
    </div>
  );
}
