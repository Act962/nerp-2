"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { TarefaDaLista } from "@/features/wms/adapters/nativo/tarefas-leitura";
import { ArrowRight, QrCode } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import {
  useClaimTask,
  useCompleteTask,
  useReleaseTask,
  useScanTaskAddress,
  useTasks,
} from "../hooks/use-wms";
import { TASK_STATUS_LABELS, TASK_TYPE_LABELS, timeOf } from "../lib/tasks";

type View = "QUEUE" | "MINE";

// Minhas tarefas (spec wms-p2a), pensada para o celular do operador: pegar da fila, ler o QR do endereço, informar a
// quantidade e concluir. Só quem pegou conclui ou devolve; o servidor confere de novo.
export function MyTasks() {
  const [view, setView] = useState<View>("QUEUE");
  const { data, isLoading } = useTasks({ mine: view === "MINE" });
  const tasks = data?.tasks ?? [];
  // A tarefa que já está comigo fica no topo: é a que a pessoa está fazendo agora.
  const isMineInProgress = (task: TarefaDaLista) =>
    task.status === "EM_ANDAMENTO" && task.assigneeId === data?.userId;
  const visible = [
    ...(view === "QUEUE"
      ? tasks.filter(
          (task) =>
            task.status === "PENDENTE" || task.assigneeId === data?.userId,
        )
      : tasks),
  ].sort(
    (first, second) =>
      Number(isMineInProgress(second)) - Number(isMineInProgress(first)),
  );

  return (
    <div className="mx-auto max-w-xl space-y-3">
      <Tabs value={view} onValueChange={(value) => setView(value as View)}>
        <TabsList className="w-full">
          <TabsTrigger value="QUEUE" className="flex-1">
            Fila
          </TabsTrigger>
          <TabsTrigger value="MINE" className="flex-1">
            Comigo
          </TabsTrigger>
        </TabsList>
      </Tabs>
      {isLoading && <Spinner />}
      {!isLoading && visible.length === 0 && (
        <p className="text-muted-foreground text-sm">
          {view === "QUEUE"
            ? "Nenhuma tarefa na fila."
            : "Você não está com nenhuma tarefa."}
        </p>
      )}
      {visible.map((task) => (
        <TaskCard
          key={task.id}
          task={task}
          isMine={task.assigneeId === data?.userId}
        />
      ))}
    </div>
  );
}

function TaskCard({ task, isMine }: { task: TarefaDaLista; isMine: boolean }) {
  const claim = useClaimTask();
  const scan = useScanTaskAddress();
  const complete = useCompleteTask();
  const release = useReleaseTask();
  const [scannedText, setScannedText] = useState("");
  const [doneQuantity, setDoneQuantity] = useState(task.quantity);
  const [notes, setNotes] = useState("");
  const isActive = isMine && task.status === "EM_ANDAMENTO";
  const isReadOnly = task.source === "ERP";
  const onError = (error: Error) => toast.error(error.message);

  return (
    <Card className={task.isLate ? "border-destructive" : undefined}>
      <CardContent className="space-y-2 p-4 text-sm">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="font-medium">
              {TASK_TYPE_LABELS[task.type] ?? task.type} · {task.productName}
            </p>
            <p className="text-muted-foreground text-xs">
              {task.quantity.toLocaleString("pt-BR")} {task.unit}
              {task.lot ? ` · lote ${task.lot}` : ""}
              {task.saleNumber ? ` · pedido #${task.saleNumber}` : ""}
              {task.vehiclePlate ? ` · carga ${task.vehiclePlate}` : ""}
            </p>
          </div>
          <div className="flex flex-col items-end gap-1">
            <Badge variant={task.isLate ? "destructive" : "secondary"}>
              {task.isLate
                ? "Atrasada"
                : (TASK_STATUS_LABELS[task.status] ?? task.status)}
            </Badge>
            {isReadOnly && <Badge variant="outline">Gerenciada no ERP</Badge>}
          </div>
        </div>
        <p className="flex items-center gap-2 font-mono text-base">
          {task.fromAddress ?? "?"} <ArrowRight className="size-4" />{" "}
          {task.toAddress ?? "?"}
        </p>
        {task.assigneeName && task.status === "EM_ANDAMENTO" && (
          <p className="text-muted-foreground text-xs">
            Com {task.assigneeName}
            {task.startedAt ? ` desde ${timeOf(task.startedAt)}` : ""}
            {task.scannedAt
              ? ` · QR lido às ${timeOf(task.scannedAt)} em ${task.scannedAddress}`
              : " · QR ainda não lido"}
          </p>
        )}

        {!isReadOnly && task.status === "PENDENTE" && (
          <Button
            className="w-full"
            disabled={claim.isPending}
            onClick={() =>
              claim.mutate(
                { taskId: task.id },
                { onSuccess: () => toast.success("Tarefa com você"), onError },
              )
            }
          >
            Pegar tarefa
          </Button>
        )}

        {!isReadOnly && isActive && (
          <div className="space-y-2 border-t pt-2">
            <form
              className="flex gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                scan.mutate(
                  { taskId: task.id, address: scannedText },
                  {
                    onSuccess: (result) =>
                      result.isRightAddress
                        ? toast.success("Endereço confirmado")
                        : toast.error("Endereço errado: confira a etiqueta"),
                    onError,
                  },
                );
              }}
            >
              <Input
                placeholder="Endereço lido (QR ou digitado)"
                value={scannedText}
                onChange={(event) => setScannedText(event.target.value)}
              />
              <Button
                type="submit"
                variant="secondary"
                disabled={scannedText.trim().length < 2 || scan.isPending}
              >
                <QrCode /> Ler
              </Button>
            </form>
            <div className="flex gap-2">
              <Input
                type="number"
                min={0}
                max={task.quantity}
                value={doneQuantity}
                onChange={(event) =>
                  setDoneQuantity(Number(event.target.value))
                }
                aria-label="Quantidade feita"
              />
              <Button
                disabled={
                  complete.isPending ||
                  (doneQuantity < task.quantity && notes.trim().length < 3)
                }
                onClick={() =>
                  complete.mutate(
                    {
                      taskId: task.id,
                      doneQuantity,
                      notes: notes.trim() || null,
                    },
                    {
                      onSuccess: () => toast.success("Tarefa concluída"),
                      onError,
                    },
                  )
                }
              >
                Concluir
              </Button>
            </div>
            {doneQuantity < task.quantity && (
              <Input
                placeholder="Por que faltou? (obrigatório)"
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
              />
            )}
            <div className="flex justify-between">
              <Button
                variant="ghost"
                size="sm"
                disabled={release.isPending}
                onClick={() =>
                  release.mutate(
                    { taskId: task.id },
                    {
                      onSuccess: () => toast.success("Tarefa devolvida à fila"),
                      onError,
                    },
                  )
                }
              >
                Devolver à fila
              </Button>
              {task.fromAddress && (
                <Button variant="link" size="sm" asChild>
                  <Link
                    href={`/wms/${task.floorPlanId}?endereco=${encodeURIComponent(task.fromAddress)}`}
                  >
                    Registrar ocorrência no endereço
                  </Link>
                </Button>
              )}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
