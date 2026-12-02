"use client";

// Indicadores de jogo do Station do NERP: nível, pontos, ranking do mês e atividades de hoje vêm do Space Points do
// Órbita (onde os pontos moram); as tarefas vêm do WMS, quando a pessoa tem tarefa no galpão.
import type { StationPointsData } from "../hooks/use-station";
import { ActivityIcon, PointsIcon, RankingIcon, TasksIcon } from "./game-icons";

export interface MyWarehouseTasks {
  done: number;
  total: number;
}

export function StationStatsBar({
  points,
  myTasks,
  isTaskGoalReached = false,
}: {
  points: StationPointsData | null | undefined;
  myTasks: MyWarehouseTasks | null;
  isTaskGoalReached?: boolean;
}) {
  const hasTasks = !!myTasks && myTasks.total > 0;
  if (!points && !hasTasks) return null;
  return (
    <div className="pointer-events-auto flex flex-wrap items-center gap-2">
      {points?.level && (
        <div className="sg-stat" title={points.nextLevel ? `Próximo nível: ${points.nextLevel.name} (${points.progressPct}%)` : "Nível máximo"}>
          {/* biome-ignore lint/performance/noImgElement: selo SVG servido pelo Órbita */}
          <img className="sg-stat-icon rounded-full" src={points.level.badgeUrl} alt="" />
          <span>
            <span className="sg-stat-label">Nível</span>
            <span className="sg-stat-value">{points.level.name}</span>
          </span>
        </div>
      )}
      {points && (
        <>
          <div className="sg-stat">
            <PointsIcon className="sg-stat-icon" />
            <span>
              <span className="sg-stat-label">Pontos</span>
              <span className="sg-stat-value">{points.totalPoints.toLocaleString("pt-BR")}</span>
            </span>
          </div>
          <div className="sg-stat" title="Ranking do mês na empresa">
            <RankingIcon className="sg-stat-icon" rank={points.monthlyRank} />
            <span>
              <span className="sg-stat-label">Ranking</span>
              <span className="sg-stat-value">{points.monthlyRank ? `${points.monthlyRank}º lugar` : "—"}</span>
            </span>
          </div>
          <div className="sg-stat">
            <ActivityIcon className="sg-stat-icon" />
            <span>
              <span className="sg-stat-label">Atividades hoje</span>
              <span className="sg-stat-value">{points.activitiesToday}</span>
            </span>
          </div>
        </>
      )}
      {hasTasks && myTasks && (
        <div className={isTaskGoalReached ? "sg-stat sg-stat-gold" : "sg-stat"} title={isTaskGoalReached ? "Meta do dia batida!" : "Suas tarefas no galpão hoje: feitas de começadas"}>
          <TasksIcon className="sg-stat-icon" />
          <span>
            <span className="sg-stat-label">Tarefas</span>
            <span className="sg-stat-value">
              {myTasks.done} de {myTasks.total}
            </span>
            <span className="sg-progress">
              <span style={{ width: `${Math.round((myTasks.done / myTasks.total) * 100)}%` }} />
            </span>
          </span>
        </div>
      )}
    </div>
  );
}
