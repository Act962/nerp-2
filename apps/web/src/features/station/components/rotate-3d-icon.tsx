import type { SVGProps } from "react";

/** Cubo "3D" com a seta girando em volta: o botão que liga o giro da vista da estação. */
export function Rotate3dIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden {...props}>
      <path d="M7 6.2 12.4 4.8 17 6.6 11.6 8.1Z" />
      <path d="M7 6.2v7.2l4.6 1.9V8.1" fill="currentColor" />
      <path d="M11.6 8.1 17 6.6v7.1l-5.4 1.6" />
      <text x="14.3" y="12.6" textAnchor="middle" fontSize="3.6" fontWeight={800} fill="currentColor" stroke="none">
        3D
      </text>
      <path d="M6.2 11.6C3.6 12.6 2.3 13.9 2.3 15.2c0 2.6 4.4 4.6 9.7 4.6 2 0 3.8-.3 5.3-.8" />
      <path d="m15.2 17.3 2.3 1.6-1.4 2.4" />
      <path d="M17.7 11.6c2.5 1 4 2.3 4 3.6 0 .8-.5 1.5-1.4 2.1" />
    </svg>
  );
}
