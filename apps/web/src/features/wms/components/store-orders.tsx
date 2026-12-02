"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  MOTIVOS_DE_FALTA,
  type MotivoDeFalta,
  ROTULO_DO_MOTIVO,
} from "@/features/wms/domain/pedido-da-loja";
import type { PedidoDaFila } from "@/features/wms/server/pedidos-da-loja";
import { Check } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import {
  useCheckStoreOrderItem,
  useClaimStoreOrder,
  useDeliverStoreOrder,
  usePickStoreOrderItem,
  useReleaseStoreOrder,
  useStoreOrders,
} from "../hooks/use-wms";
import { timeOf } from "../lib/tasks";
import { StoreOrderIndicators } from "./store-order-indicators";

const onError = (error: Error) => toast.error(error.message);

// Pedidos online da loja (spec station-separacao-de-pedidos, etapa 1), no celular da equipe: pegar o pedido inteiro,
// confirmar item a item e, depois, outra pessoa confere. Quem não tem a permissão de tarefas não vê nada aqui.
export function StoreOrders() {
  const { data, isError } = useStoreOrders();
  const deliver = useDeliverStoreOrder();
  if (isError || !data) return null;
  const hasOrders = data.orders.length > 0 || data.readyOrders.length > 0;
  if (!hasOrders && !data.isManager) return null;

  return (
    <section className="mx-auto max-w-xl space-y-3">
      <h2 className="font-semibold text-base">Pedidos online da loja</h2>
      {!hasOrders && (
        <p className="text-muted-foreground text-sm">
          Nenhum pedido para separar agora.
        </p>
      )}
      {data.orders.map((order) => (
        <OrderCard key={`${order.saleId}-${order.stage}`} order={order} />
      ))}
      {data.readyOrders.map((order) => (
        <Card key={order.saleId}>
          <CardContent className="flex items-center justify-between gap-2 p-4 text-sm">
            <div>
              <p className="font-medium">
                Pedido #{order.saleNumber}
                {order.customerFirstName ? ` · ${order.customerFirstName}` : ""}
              </p>
              <p className="text-muted-foreground text-xs">
                Conferido: aguardando retirada ou entrega
              </p>
            </div>
            <Button
              size="sm"
              disabled={deliver.isPending}
              onClick={() =>
                deliver.mutate(
                  { saleId: order.saleId },
                  {
                    onSuccess: () => toast.success("Pedido entregue"),
                    onError,
                  },
                )
              }
            >
              Entregue ao cliente
            </Button>
          </CardContent>
        </Card>
      ))}
      {data.isManager && <StoreOrderIndicators />}
    </section>
  );
}

function OrderCard({ order }: { order: PedidoDaFila }) {
  const claim = useClaimStoreOrder();
  const release = useReleaseStoreOrder();
  const [ownerReason, setOwnerReason] = useState("");
  const isPicking = order.stage === "SEPARACAO";
  const isMine = order.holder === "COMIGO";
  // O servidor decide; aqui só evita o clique que seria recusado e pede o motivo ao dono.
  const needsOwnerReason = !isPicking && order.wasPickedByMe;
  const pendingItems = order.items.filter((item) => !item.isDone).length;

  return (
    <Card>
      <CardContent className="space-y-3 p-4 text-sm">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="font-medium">
              Pedido #{order.saleNumber}
              {order.customerFirstName ? ` · ${order.customerFirstName}` : ""}
            </p>
            <p className="text-muted-foreground text-xs">
              {isPicking ? "Separar" : "Conferir"} {order.items.length}{" "}
              {order.items.length === 1 ? "item" : "itens"} · recebido às{" "}
              {timeOf(order.receivedAt)}
            </p>
          </div>
          <Badge variant={isMine ? "default" : "secondary"}>
            {order.holder === "NA_FILA"
              ? "Na fila"
              : isMine
                ? "Com você"
                : `Com ${order.holderFirstName ?? "outra pessoa"}`}
          </Badge>
        </div>

        {order.holder === "NA_FILA" && (
          <div className="space-y-2">
            {needsOwnerReason && (
              <Input
                placeholder="Você separou este pedido: por que vai conferir?"
                value={ownerReason}
                onChange={(event) => setOwnerReason(event.target.value)}
              />
            )}
            <Button
              className="w-full"
              disabled={claim.isPending}
              onClick={() =>
                claim.mutate(
                  {
                    saleId: order.saleId,
                    stage: order.stage,
                    reason: ownerReason.trim() || null,
                  },
                  {
                    onSuccess: () => toast.success("Pedido com você"),
                    onError,
                  },
                )
              }
            >
              {isPicking ? "Pegar pedido" : "Conferir pedido"}
            </Button>
          </div>
        )}

        {isMine && (
          <div className="space-y-2 border-t pt-2">
            {order.items.map((item) =>
              item.isDone ? (
                <p
                  key={item.taskId}
                  className="flex items-center gap-2 text-muted-foreground"
                >
                  <Check className="size-4" /> {item.productName}:{" "}
                  {(item.doneQuantity ?? 0).toLocaleString("pt-BR")} de{" "}
                  {item.quantity.toLocaleString("pt-BR")} {item.unit}
                </p>
              ) : (
                <ItemRow key={item.taskId} item={item} isPicking={isPicking} />
              ),
            )}
            {pendingItems === order.items.length && (
              <Button
                variant="ghost"
                size="sm"
                disabled={release.isPending}
                onClick={() =>
                  release.mutate(
                    { saleId: order.saleId, stage: order.stage },
                    {
                      onSuccess: () => toast.success("Pedido devolvido à fila"),
                      onError,
                    },
                  )
                }
              >
                Devolver à fila
              </Button>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function ItemRow({
  item,
  isPicking,
}: {
  item: PedidoDaFila["items"][number];
  isPicking: boolean;
}) {
  const pick = usePickStoreOrderItem();
  const check = useCheckStoreOrderItem();
  const [doneQuantity, setDoneQuantity] = useState(item.quantity);
  const [reason, setReason] = useState<MotivoDeFalta | "">("");
  const [notes, setNotes] = useState("");
  const [scannedBarcode, setScannedBarcode] = useState("");
  const isShort = doneQuantity < item.quantity;
  const isMissingReason = isShort && (isPicking ? !reason : !notes.trim());
  const isPending = pick.isPending || check.isPending;
  const onSuccess = () =>
    toast.success(isPicking ? "Item separado" : "Item conferido");

  const confirm = () => {
    if (isPicking) {
      pick.mutate(
        {
          taskId: item.taskId,
          doneQuantity,
          reason: isShort && reason ? reason : null,
          scannedBarcode: scannedBarcode.trim() || null,
        },
        { onSuccess, onError },
      );
      return;
    }
    check.mutate(
      { taskId: item.taskId, doneQuantity, notes: notes.trim() || null },
      { onSuccess, onError },
    );
  };

  return (
    <div className="space-y-2 rounded-md border p-2">
      <p className="font-medium">
        {item.productName}{" "}
        <span className="font-normal text-muted-foreground">
          · {item.quantity.toLocaleString("pt-BR")} {item.unit}
        </span>
      </p>
      {isPicking && item.barcode && (
        <Input
          inputMode="numeric"
          placeholder="Código de barras lido (opcional)"
          value={scannedBarcode}
          onChange={(event) => setScannedBarcode(event.target.value)}
        />
      )}
      <div className="flex gap-2">
        <Input
          type="number"
          min={0}
          max={item.quantity}
          value={doneQuantity}
          onChange={(event) => setDoneQuantity(Number(event.target.value))}
          aria-label={isPicking ? "Quantidade pega" : "Quantidade conferida"}
        />
        <Button disabled={isPending || isMissingReason} onClick={confirm}>
          Confirmar
        </Button>
      </div>
      {isShort && isPicking && (
        <Select
          value={reason}
          onValueChange={(value) => setReason(value as MotivoDeFalta)}
        >
          <SelectTrigger className="w-full">
            <SelectValue placeholder="Por que faltou? (obrigatório)" />
          </SelectTrigger>
          <SelectContent>
            {MOTIVOS_DE_FALTA.map((motivo) => (
              <SelectItem key={motivo} value={motivo}>
                {ROTULO_DO_MOTIVO[motivo]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      {isShort && !isPicking && (
        <Input
          placeholder="O que houve? (obrigatório)"
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
        />
      )}
    </div>
  );
}
