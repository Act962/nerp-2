"use client";

// Ícones de jogo do Station (aprovados em 04/11/2026): pontos, ranking, atividades e tarefas. O nível usa o selo de
// planeta do Space Points, que já existe. Cada ícone gera ids próprios para os degradês não se misturarem na página.
import { useId } from "react";

type IconProps = { className?: string };

export function PointsIcon({ className }: IconProps) {
  const id = useId();
  return (
    <svg className={className} viewBox="0 0 100 100" aria-hidden>
      <defs>
        <radialGradient id={`${id}coin`} cx="35%" cy="30%">
          <stop offset="0" stopColor="#fff6c2" />
          <stop offset=".45" stopColor="#ffd23f" />
          <stop offset="1" stopColor="#c98300" />
        </radialGradient>
      </defs>
      <circle cx="50" cy="54" r="40" fill="#8a5a00" />
      <circle cx="50" cy="48" r="40" fill={`url(#${id}coin)`} />
      <circle cx="50" cy="48" r="30" fill="none" stroke="#b97700" strokeWidth="4" opacity=".6" />
      <path
        d="M50 26l6.5 13.2 14.5 2.1-10.5 10.2 2.5 14.5L50 59.2 37 66l2.5-14.5L29 41.3l14.5-2.1z"
        fill="#fff8d6"
        stroke="#b97700"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <ellipse cx="38" cy="30" rx="9" ry="5" fill="#fff" opacity=".55" transform="rotate(-30 38 30)" />
    </svg>
  );
}

export function RankingIcon({ className, rank }: IconProps & { rank?: number | null }) {
  const id = useId();
  return (
    <svg className={className} viewBox="0 0 100 100" aria-hidden>
      <defs>
        <linearGradient id={`${id}medal`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffe680" />
          <stop offset="1" stopColor="#e09a00" />
        </linearGradient>
      </defs>
      <path d="M30 8h14l8 26H38z" fill="#d93a3a" />
      <path d="M70 8H56l-8 26h14z" fill="#b82424" />
      <circle cx="50" cy="62" r="30" fill="#8a5a00" />
      <circle cx="50" cy="58" r="30" fill={`url(#${id}medal)`} />
      <circle cx="50" cy="58" r="22" fill="none" stroke="#b97700" strokeWidth="3" />
      {rank ? (
        <text x="50" y="69" textAnchor="middle" fontSize={rank > 99 ? 20 : 28} fontWeight="900" fill="#7a4a00">
          {rank}
        </text>
      ) : (
        <path d="M36 66l3-16 7 7 4-10 4 10 7-7 3 16z" fill="#fff3b0" stroke="#a86b00" strokeWidth="2.5" strokeLinejoin="round" />
      )}
    </svg>
  );
}

export function ActivityIcon({ className }: IconProps) {
  const id = useId();
  return (
    <svg className={className} viewBox="0 0 100 100" aria-hidden>
      <defs>
        <linearGradient id={`${id}hex`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffb347" />
          <stop offset="1" stopColor="#ff6a00" />
        </linearGradient>
      </defs>
      <path d="M50 14l34 19v40L50 92 16 73V33z" fill="#a33a00" />
      <path d="M50 10l34 19v40L50 88 16 69V29z" fill={`url(#${id}hex)`} stroke="#ffd2a1" strokeWidth="2" />
      <path d="M55 24L35 54h13l-4 22 22-32H53z" fill="#fff6da" stroke="#c24f00" strokeWidth="2.5" strokeLinejoin="round" />
    </svg>
  );
}

export function TasksIcon({ className }: IconProps) {
  const id = useId();
  return (
    <svg className={className} viewBox="0 0 100 100" aria-hidden>
      <defs>
        <linearGradient id={`${id}board`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#6f9bff" />
          <stop offset="1" stopColor="#2a4fd6" />
        </linearGradient>
      </defs>
      <rect x="20" y="18" width="60" height="74" rx="12" fill="#142f8f" />
      <rect x="20" y="14" width="60" height="74" rx="12" fill={`url(#${id}board)`} stroke="#a9c1ff" strokeWidth="2" />
      <rect x="36" y="8" width="28" height="14" rx="6" fill="#ffd23f" stroke="#a86b00" strokeWidth="2" />
      <rect x="30" y="34" width="40" height="44" rx="6" fill="#eef3ff" />
      <path d="M38 56l8 8 16-17" fill="none" stroke="#2fcf5b" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
