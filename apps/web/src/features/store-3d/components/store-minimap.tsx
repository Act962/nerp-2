"use client";

// Minimapa da Loja 3D (specs/loja-3d.md, RF-11): a loja vista de cima (foto da própria cena 3D, com os móveis
// reais), o carrinho real no lugar do cliente e o nome da seção de cada móvel. Tocou, abre o mapa grande com o
// "Estou aqui", e tocar em qualquer lugar leva até lá.
import { X } from "lucide-react";
import { type PointerEvent, useEffect, useMemo, useRef, useState } from "react";
import type { LojaV1 } from "../domain/loja-v1";
import type { StoreEngine, StorePlayerPosition } from "../engine/store-engine";

const FIXTURE_COLORS = {
  GONDOLA: "#64748b",
  ISLAND: "#f59e0b",
  CHECKOUT: "#2563eb",
  WALL: "#cbd5e1",
} as const;

type TopView = { store: string; cart: string | null };
type CartFootprint = { widthM: number; lengthM: number; aheadM: number };

/**
 * Legenda do mapa: cada seção (categorias do móvel) ganha um número, na ordem dos móveis. Móveis com a mesma seção
 * dividem o número.
 */
function legendOf(loja: LojaV1): Map<string, number> {
  const numberBySection = new Map<string, number>();
  for (const fixture of loja.fixtures)
    if (fixture.section && !numberBySection.has(fixture.section))
      numberBySection.set(fixture.section, numberBySection.size + 1);
  return numberBySection;
}

/** Largura média de uma letra (em relação ao tamanho da fonte) e quanto do móvel o nome pode ocupar. */
const LETTER_WIDTH = 0.62;
const LABEL_ROOM = 0.9;

/**
 * O nome dentro do móvel: encolhe até caber no comprimento dele; se nem na menor letra legível couber, é cortado
 * com reticências. `null` quando não cabe nada.
 */
function fitLabel(text: string, roomM: number, maxSize: number) {
  const minSize = maxSize * 0.6;
  const room = roomM * LABEL_ROOM;
  const fitted = room / (text.length * LETTER_WIDTH);
  if (fitted >= minSize) return { text, size: Math.min(maxSize, fitted) };
  const letters = Math.floor(room / (minSize * LETTER_WIDTH));
  if (letters < 7) return null;
  return { text: `${text.slice(0, letters - 1).trimEnd()}…`, size: minSize };
}

function StorePlan({
  loja,
  position,
  isLarge,
  topView,
  cart,
  legend,
}: {
  loja: LojaV1;
  legend: Map<string, number>;
  position: StorePlayerPosition | null;
  isLarge: boolean;
  topView: TopView | null;
  cart: CartFootprint | null;
}) {
  const { widthM, lengthM } = loja.store;
  const dot = isLarge ? 0.9 : 1.4;
  const labelSize = isLarge
    ? Math.max(0.42, widthM / 34)
    : Math.max(0.55, widthM / 22);
  // Letra branca com contorno escuro: legível em cima de qualquer móvel da foto.
  const labelStyle = {
    paintOrder: "stroke",
    stroke: "#0f172a",
    strokeWidth: labelSize * 0.28,
    strokeLinejoin: "round",
  } as const;
  return (
    <>
      <rect
        x={0}
        y={0}
        width={widthM}
        height={lengthM}
        fill="#f8fafc"
        stroke="#94a3b8"
        strokeWidth={0.3}
      />
      {topView ? (
        // Foto de cima da própria loja 3D: os móveis reais, sem o teto.
        <image
          href={topView.store}
          x={0}
          y={0}
          width={widthM}
          height={lengthM}
          preserveAspectRatio="none"
        />
      ) : (
        loja.fixtures.map((fixture) => {
          const { x, y, width, height, rotation } = fixture.rect;
          return (
            <rect
              key={fixture.id}
              x={x}
              y={y}
              width={width}
              height={height}
              transform={`rotate(${rotation} ${x + width / 2} ${y + height / 2})`}
              fill={FIXTURE_COLORS[fixture.kind]}
              rx={0.15}
            />
          );
        })
      )}
      {topView &&
        loja.fixtures
          .filter((fixture) => fixture.kind !== "WALL")
          .map((fixture) => {
            // Contorno do móvel por cima da foto: o lugar dele aparece mesmo quando a cor some no piso.
            const { x, y, width, height, rotation } = fixture.rect;
            return (
              <rect
                key={`contorno-${fixture.id}`}
                x={x}
                y={y}
                width={width}
                height={height}
                transform={`rotate(${rotation} ${x + width / 2} ${y + height / 2})`}
                fill="none"
                stroke="#0f172a"
                strokeOpacity={0.55}
                strokeWidth={0.07}
              />
            );
          })}
      {loja.fixtures
        .filter(
          (fixture) =>
            isLarge && fixture.kind !== "CHECKOUT" && fixture.kind !== "WALL",
        )
        .map((fixture) => {
          const { x, y, width, height, rotation } = fixture.rect;
          const centerX = x + width / 2;
          const centerY = y + height / 2;
          const sectionNumber = fixture.section
            ? legend.get(fixture.section)
            : undefined;
          if (sectionNumber !== undefined)
            // Móvel com seção: o número da legenda, que lista as categorias embaixo do mapa.
            return (
              <g key={`rotulo-${fixture.id}`}>
                <circle
                  cx={centerX}
                  cy={centerY}
                  r={labelSize * 0.85}
                  fill="#dc2626"
                  stroke="#ffffff"
                  strokeWidth={labelSize * 0.14}
                />
                <text
                  x={centerX}
                  y={centerY}
                  fontSize={labelSize * 1.05}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill="#ffffff"
                  fontWeight={800}
                >
                  {sectionNumber}
                </text>
              </g>
            );
          const label = fitLabel(
            fixture.name,
            Math.max(width, height),
            labelSize,
          );
          if (!label) return null;
          // Móvel comprido no sentido do fundo da loja: o nome acompanha (de pé).
          const isUpright =
            height > width !== (Math.abs(rotation % 180) === 90);
          return (
            <text
              key={`rotulo-${fixture.id}`}
              x={centerX}
              y={centerY}
              transform={
                isUpright ? `rotate(-90 ${centerX} ${centerY})` : undefined
              }
              fontSize={label.size}
              textAnchor="middle"
              dominantBaseline="central"
              fill="#ffffff"
              fontWeight={800}
              style={{ ...labelStyle, strokeWidth: label.size * 0.28 }}
            >
              {label.text}
            </text>
          );
        })}
      {loja.sectors.map((sector) => (
        <text
          key={`${sector.name}-${sector.x}`}
          x={sector.x}
          y={sector.y}
          fontSize={labelSize * 1.15}
          textAnchor="middle"
          dominantBaseline="central"
          fill="#fde047"
          fontWeight={800}
          style={labelStyle}
        >
          {sector.name}
        </text>
      ))}
      {position && (
        <g transform={`translate(${position.x} ${position.z})`}>
          {topView?.cart && cart ? (
            // O carrinho real visto de cima, à frente do cliente e virado para onde ele vai.
            <g transform={`rotate(${(-position.facing * 180) / Math.PI})`}>
              <circle
                r={dot * 1.6}
                fill="#22d3ee"
                fillOpacity={0.35}
                cy={cart.aheadM / 2}
              />
              <image
                href={topView.cart}
                x={-cart.widthM / 2}
                y={cart.aheadM - cart.lengthM / 2}
                width={cart.widthM}
                height={cart.lengthM}
                preserveAspectRatio="none"
              />
            </g>
          ) : (
            <>
              <circle r={dot * 1.8} fill="#22d3ee" fillOpacity={0.3} />
              <circle r={dot} fill="#0891b2" stroke="#fff" strokeWidth={0.3} />
              <line
                x1={0}
                y1={0}
                x2={Math.sin(position.facing) * dot * 2.4}
                y2={Math.cos(position.facing) * dot * 2.4}
                stroke="#0891b2"
                strokeWidth={0.5}
              />
            </>
          )}
          {isLarge && (
            <text
              // Perto da parede de cima o aviso desce, para não sair do mapa.
              y={position.z < lengthM * 0.3 ? dot * 3.4 : -dot * 2.4}
              fontSize={Math.max(1, widthM / 32)}
              textAnchor="middle"
              fill="#0e7490"
              fontWeight={800}
              style={{ ...labelStyle, stroke: "#ffffff" }}
            >
              Estou aqui
            </text>
          )}
        </g>
      )}
    </>
  );
}

export function StoreMinimap({
  loja,
  engine,
}: {
  loja: LojaV1;
  engine: StoreEngine | null;
}) {
  const [position, setPosition] = useState<StorePlayerPosition | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [topView, setTopView] = useState<TopView | null>(null);
  const largeRef = useRef<SVGSVGElement>(null);
  const { widthM, lengthM } = loja.store;
  const legend = useMemo(() => legendOf(loja), [loja]);

  useEffect(() => {
    if (!engine) return;
    setPosition(engine.playerPosition);
    return engine.onPosition(setPosition);
  }, [engine]);

  // A foto de cima sai depois que os móveis reais carregam; até lá, a planta desenhada.
  useEffect(() => {
    if (!engine) return;
    let isActive = true;
    void engine.topView().then((view) => {
      if (isActive && view?.store) setTopView(view);
    });
    return () => {
      isActive = false;
    };
  }, [engine]);

  const goTo = (event: PointerEvent<SVGSVGElement>) => {
    const matrix = largeRef.current?.getScreenCTM()?.inverse();
    if (!matrix || !engine) return;
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(
      matrix,
    );
    if (engine.walkTo({ x: point.x, z: point.y })) {
      setIsOpen(false);
      setHint(null);
    } else setHint("Não há caminho até esse ponto.");
  };

  return (
    <>
      <button
        type="button"
        aria-label="Abrir o mapa da loja"
        onClick={() => setIsOpen(true)}
        className="overflow-hidden rounded-xl border-2 border-white/80 bg-white/90 shadow-lg"
      >
        <svg
          viewBox={`-1 -1 ${widthM + 2} ${lengthM + 2}`}
          className="block h-32 w-32"
        >
          <title>Minimapa da loja</title>
          <StorePlan
            loja={loja}
            position={position}
            isLarge={false}
            topView={topView}
            cart={engine?.cartFootprint ?? null}
            legend={legend}
          />
        </svg>
      </button>
      {isOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-3"
          role="dialog"
          aria-label="Mapa da loja"
        >
          <div className="w-full max-w-lg rounded-2xl bg-white p-3 text-slate-900 shadow-2xl">
            <div className="mb-2 flex items-center justify-between">
              <div>
                <p className="font-semibold">Mapa da loja</p>
                <p className="text-xs text-slate-500">
                  Toque num ponto para ir até lá.
                </p>
              </div>
              <button
                type="button"
                aria-label="Fechar o mapa"
                onClick={() => setIsOpen(false)}
                className="rounded-full p-2 hover:bg-slate-100"
              >
                <X className="size-5" />
              </button>
            </div>
            <svg
              ref={largeRef}
              viewBox={`-1 -1 ${widthM + 2} ${lengthM + 2}`}
              className="max-h-[70dvh] w-full touch-none"
              onPointerUp={goTo}
            >
              <title>Mapa da loja: toque para ir até o ponto</title>
              <StorePlan
                loja={loja}
                position={position}
                isLarge
                topView={topView}
                cart={engine?.cartFootprint ?? null}
                legend={legend}
              />
            </svg>
            {legend.size > 0 && (
              <ul className="mt-2 flex max-h-[18dvh] flex-wrap gap-x-4 gap-y-1 overflow-y-auto text-sm">
                {[...legend].map(([section, sectionNumber]) => (
                  <li key={section} className="flex items-center gap-1.5">
                    <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-red-600 font-bold text-white text-xs">
                      {sectionNumber}
                    </span>
                    {section}
                  </li>
                ))}
              </ul>
            )}
            {hint && <p className="mt-2 text-xs text-red-600">{hint}</p>}
          </div>
        </div>
      )}
    </>
  );
}
