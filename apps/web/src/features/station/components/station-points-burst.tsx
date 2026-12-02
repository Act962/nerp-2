"use client";

// Efeito de jogo quando a pessoa ganha pontos (spec station-galpao.md, RF-7): moedas subindo e o aviso; meta do dia
// batida, confete. Compara a leitura de pontos do Órbita com a anterior: subiu, toca. A primeira leitura não toca.
import { useEffect, useRef, useState } from "react";
import type { StationPointsData } from "../hooks/use-station";
import { PointsIcon } from "./game-icons";

const BURST_MS = 2600;
const GOAL_BURST_MS = 4200;
const COIN_COUNT = 6;
const CONFETTI_COUNT = 36;

interface Burst {
  id: number;
  points: number;
  isGoal: boolean;
}

export function StationPointsBurst({ points, onAward }: { points: StationPointsData | null | undefined; onAward: (isGoal: boolean) => void }) {
  const [bursts, setBursts] = useState<Burst[]>([]);
  const nextId = useRef(0);
  const lastRef = useRef<StationPointsData | null>(null);
  const onAwardRef = useRef(onAward);
  useEffect(() => {
    onAwardRef.current = onAward;
  });

  useEffect(() => {
    if (!points) return;
    const last = lastRef.current;
    lastRef.current = points;
    if (!last) {
      if (points.isTaskGoalReachedToday) onAwardRef.current(true);
      return;
    }
    const gained = points.totalPoints - last.totalPoints;
    if (gained <= 0) return;
    const isGoal = points.isTaskGoalReachedToday && !last.isTaskGoalReachedToday;
    const burst = { id: nextId.current++, points: gained, isGoal };
    setBursts((current) => [...current.slice(-2), burst]);
    onAwardRef.current(isGoal);
    const timer = window.setTimeout(() => setBursts((current) => current.filter((candidate) => candidate.id !== burst.id)), isGoal ? GOAL_BURST_MS : BURST_MS);
    return () => window.clearTimeout(timer);
  }, [points]);

  if (bursts.length === 0) return null;
  return (
    <div className="pointer-events-none absolute inset-0 z-40 overflow-hidden" aria-live="polite">
      {bursts.map((burst) =>
        burst.isGoal ? (
          <div key={burst.id}>
            <div className="sg-confetti">
              {Array.from({ length: CONFETTI_COUNT }, (_, index) => (
                <span key={index} style={{ left: `${(index * 97) % 100}%`, animationDelay: `${(index % 9) * 0.08}s` }} />
              ))}
            </div>
            <div className="sg-burst sg-burst-goal">
              <PointsIcon className="size-12" />
              <span>
                <strong>Meta do dia batida!</strong>
                <span className="block text-sm">+{burst.points} pontos</span>
              </span>
            </div>
          </div>
        ) : (
          <div key={burst.id} className="sg-burst">
            <span className="sg-coins">
              {Array.from({ length: COIN_COUNT }, (_, index) => (
                <PointsIcon key={index} className="sg-coin" />
              ))}
            </span>
            <strong>+{burst.points} pontos</strong>
          </div>
        ),
      )}
    </div>
  );
}
