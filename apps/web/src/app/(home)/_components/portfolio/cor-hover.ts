import type { CSSProperties } from "react";

// Cores do hover dos cartões, alternadas pela posição na lista: amarelo,
// azul, verde, rosa e roxo — todas claras o bastante para texto escuro.
// Fica fora de molduras.tsx porque aquele arquivo é "use client" e os
// cartões são renderizados no servidor.
const CORES_HOVER = ["#facc15", "#38bdf8", "#34d399", "#f472b6", "#a78bfa"];

export function corDoHover(indice: number): CSSProperties {
  return {
    "--cor-hover": CORES_HOVER[indice % CORES_HOVER.length],
  } as CSSProperties;
}
