"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "sonner";
import { useCancelTask, useTaskProductivity, useTasks } from "../hooks/use-wms";
import { TASK_STATUS_LABELS, TASK_TYPE_LABELS, timeOf } from "../lib/tasks";

// Tarefas do galpão para o gestor (spec wms-p2a): fila por situação e pessoa, atrasadas em destaque e produtividade.
// A produtividade por pessoa é dado de desempenho: só o gestor vê, e só aqui no NERP.
export function WarehouseTasks({ warehouseId }: { warehouseId: string }) {
  const { data, isLoading } = useTasks({ warehouseId });
  const productivity = useTaskProductivity(warehouseId, !!data?.isManager);
  const cancel = useCancelTask();
  const tasks = data?.tasks ?? [];
  const lateCount = tasks.filter((task) => task.isLate).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Badge variant="outline">
          Na fila: {tasks.filter((task) => task.status === "PENDENTE").length}
        </Badge>
        <Badge variant="outline">
          Em andamento:{" "}
          {tasks.filter((task) => task.status === "EM_ANDAMENTO").length}
        </Badge>
        <Badge variant={lateCount ? "destructive" : "outline"}>
          Atrasadas: {lateCount}
        </Badge>
      </div>

      {data?.isManager && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Produtividade (hoje e 7 dias)
            </CardTitle>
          </CardHeader>
          <CardContent>
            {productivity.isLoading && <Spinner />}
            {(productivity.data?.people ?? []).length === 0 &&
              !productivity.isLoading && (
                <p className="text-muted-foreground text-sm">
                  Nenhuma tarefa concluída nos últimos 7 dias.
                </p>
              )}
            {(productivity.data?.people ?? []).length > 0 && (
              <table className="w-full text-sm">
                <thead className="text-muted-foreground text-left text-xs">
                  <tr>
                    <th className="py-1">Pessoa</th>
                    <th>Hoje</th>
                    <th>7 dias</th>
                    <th>Unidades</th>
                    <th>Tempo médio</th>
                    <th>Com falta</th>
                  </tr>
                </thead>
                <tbody>
                  {productivity.data?.people.map((person) => (
                    <tr key={person.name} className="border-t">
                      <td className="py-1">{person.name}</td>
                      <td>{person.today}</td>
                      <td>{person.week}</td>
                      <td>{person.units.toLocaleString("pt-BR")}</td>
                      <td>
                        {person.averageMinutes === null
                          ? "–"
                          : `${person.averageMinutes} min`}
                      </td>
                      <td>{person.shortfalls}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
      )}

      {isLoading && <Spinner />}
      {!isLoading && tasks.length === 0 && (
        <p className="text-muted-foreground text-sm">Nenhuma tarefa aberta.</p>
      )}
      <div className="grid gap-2">
        {tasks.map((task) => (
          <Card
            key={task.id}
            className={task.isLate ? "border-destructive" : undefined}
          >
            <CardContent className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm">
              <div>
                <p className="font-medium">
                  {TASK_TYPE_LABELS[task.type] ?? task.type} ·{" "}
                  {task.productName} · {task.quantity.toLocaleString("pt-BR")}{" "}
                  {task.unit}
                </p>
                <p className="text-muted-foreground font-mono text-xs">
                  {task.fromAddress ?? "?"} → {task.toAddress ?? "?"}
                  {task.vehiclePlate ? ` · carga ${task.vehiclePlate}` : ""}
                  {task.saleNumber ? ` · pedido #${task.saleNumber}` : ""}
                </p>
                <p className="text-muted-foreground text-xs">
                  {task.assigneeName
                    ? `Com ${task.assigneeName}`
                    : "Sem responsável"}
                  {task.startedAt ? ` desde ${timeOf(task.startedAt)}` : ""}
                  {task.scannedAt
                    ? ` · QR lido às ${timeOf(task.scannedAt)}`
                    : ""}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant={task.isLate ? "destructive" : "secondary"}>
                  {task.isLate
                    ? "Atrasada"
                    : (TASK_STATUS_LABELS[task.status] ?? task.status)}
                </Badge>
                {task.source === "NERP" &&
                  (data?.isManager || task.createdById === data?.userId) && (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={cancel.isPending}
                      onClick={() =>
                        cancel.mutate(
                          { taskId: task.id },
                          {
                            onSuccess: () => toast.success("Tarefa cancelada"),
                            onError: (error) => toast.error(error.message),
                          },
                        )
                      }
                    >
                      Cancelar
                    </Button>
                  )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
