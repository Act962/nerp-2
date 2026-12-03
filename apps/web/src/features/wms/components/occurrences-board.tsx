"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import type { OccurrenceView } from "@/features/wms/adapters/nativo/ocorrencias-leitura";
import { Undo2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import {
  useApproveDiscard,
  useCancelOccurrence,
  useOccurrences,
  useRecoverOccurrence,
  useRegisterReturn,
  useRequestDiscard,
  useWarehouse,
  useWmsProductSearch,
} from "../hooks/use-wms";
import {
  firstAreaSlot,
  formatMoney,
  OCCURRENCE_ORIGIN_LABELS,
  OCCURRENCE_STATUS_LABELS,
  OCCURRENCE_TYPE_COLORS,
  OCCURRENCE_TYPE_LABELS,
} from "../lib/occurrences";

type StatusTab = "OPEN" | "DESCARTADA" | "RECUPERADA" | "CANCELADA";
const TAB_LABELS: Record<StatusTab, string> = {
  OPEN: "Abertas",
  DESCARTADA: "Descartadas",
  RECUPERADA: "Recuperadas",
  CANCELADA: "Canceladas",
};

// Ocorrências do galpão (spec wms-p1-ocorrencias): o que está bloqueado, o que espera aprovação e o histórico de
// perdas. Quem registrou não aprova a própria perda; o servidor confere de novo.
export function OccurrencesBoard({ warehouseId }: { warehouseId: string }) {
  const [tab, setTab] = useState<StatusTab>("OPEN");
  const { data, isLoading } = useOccurrences(warehouseId, tab);
  const [decision, setDecision] = useState<{
    occurrence: OccurrenceView;
    kind: "discard" | "recover";
  } | null>(null);
  const [isRegisteringReturn, setIsRegisteringReturn] = useState(false);
  const requestDiscard = useRequestDiscard();
  const cancel = useCancelOccurrence();

  const occurrences = data?.occurrences ?? [];
  const blockedCost =
    tab === "OPEN"
      ? occurrences.reduce(
          (total, occurrence) => total + occurrence.totalCost,
          0,
        )
      : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs value={tab} onValueChange={(value) => setTab(value as StatusTab)}>
          <TabsList>
            {(Object.keys(TAB_LABELS) as StatusTab[]).map((key) => (
              <TabsTrigger key={key} value={key}>
                {TAB_LABELS[key]}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <div className="flex items-center gap-2">
          {blockedCost !== null && (
            <Badge variant="outline">
              Bloqueado agora: {formatMoney(blockedCost)}
            </Badge>
          )}
          {data && (
            <Badge variant="outline">
              Perdas aprovadas no mês: {formatMoney(data.discardedThisMonth)}
            </Badge>
          )}
          <Button
            variant="outline"
            onClick={() => setIsRegisteringReturn(true)}
          >
            <Undo2 /> Registrar devolução
          </Button>
        </div>
      </div>

      {isLoading && <Spinner />}
      {!isLoading && occurrences.length === 0 && (
        <p className="text-muted-foreground text-sm">
          Nenhuma ocorrência aqui.
        </p>
      )}
      <div className="grid gap-2">
        {occurrences.map((occurrence) => {
          const isOwn = occurrence.reportedById === data?.access.userId;
          const canDecideThis =
            !!data?.access.canDecide && (!isOwn || data.access.hasFullAccess);
          const isOpen =
            occurrence.status === "BLOQUEADA" ||
            occurrence.status === "AGUARDANDO_APROVACAO";
          return (
            <Card key={occurrence.id}>
              <CardContent className="flex flex-wrap items-start justify-between gap-3 p-4 text-sm">
                <div className="space-y-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <Badge
                      style={{
                        backgroundColor:
                          OCCURRENCE_TYPE_COLORS[occurrence.type],
                        color: "white",
                      }}
                    >
                      {OCCURRENCE_TYPE_LABELS[occurrence.type]}
                    </Badge>
                    <span className="font-medium">
                      {occurrence.productName}
                    </span>
                    <span className="text-muted-foreground">
                      {occurrence.quantity.toLocaleString("pt-BR")}{" "}
                      {occurrence.unit} · {formatMoney(occurrence.totalCost)}
                    </span>
                  </p>
                  <p className="text-muted-foreground text-xs">
                    {OCCURRENCE_ORIGIN_LABELS[occurrence.origin]}
                    {occurrence.address ? ` · ${occurrence.address}` : ""}
                    {occurrence.lot ? ` · lote ${occurrence.lot}` : ""}
                    {occurrence.saleNumber
                      ? ` · pedido #${occurrence.saleNumber}`
                      : ""}
                  </p>
                  <p className="text-xs">“{occurrence.reason}”</p>
                  <p className="text-muted-foreground text-xs">
                    Registrada por {occurrence.reportedByName ?? "?"} em{" "}
                    {new Date(occurrence.reportedAt).toLocaleString("pt-BR")}
                    {occurrence.decidedAt &&
                      ` · ${OCCURRENCE_STATUS_LABELS[occurrence.status].toLowerCase()} por ${occurrence.decidedByName ?? "?"} em ${new Date(occurrence.decidedAt).toLocaleString("pt-BR")}`}
                    {occurrence.decisionNote
                      ? ` · “${occurrence.decisionNote}”`
                      : ""}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary">
                    {OCCURRENCE_STATUS_LABELS[occurrence.status]}
                  </Badge>
                  {occurrence.status === "BLOQUEADA" && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={requestDiscard.isPending}
                      onClick={() =>
                        requestDiscard.mutate(
                          { occurrenceId: occurrence.id },
                          { onError: (error) => toast.error(error.message) },
                        )
                      }
                    >
                      Pedir descarte
                    </Button>
                  )}
                  {occurrence.status === "AGUARDANDO_APROVACAO" && (
                    <Button
                      size="sm"
                      variant="destructive"
                      disabled={!canDecideThis}
                      title={
                        canDecideThis
                          ? undefined
                          : isOwn
                            ? "Quem registrou não aprova a própria perda"
                            : "Sem permissão para aprovar perda"
                      }
                      onClick={() =>
                        setDecision({ occurrence, kind: "discard" })
                      }
                    >
                      Aprovar descarte
                    </Button>
                  )}
                  {isOpen && (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={!canDecideThis}
                      onClick={() =>
                        setDecision({ occurrence, kind: "recover" })
                      }
                    >
                      Recuperar
                    </Button>
                  )}
                  {isOpen && (isOwn || data?.access.canDecide) && (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={cancel.isPending}
                      onClick={() =>
                        cancel.mutate(
                          { occurrenceId: occurrence.id },
                          { onError: (error) => toast.error(error.message) },
                        )
                      }
                    >
                      Cancelar
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {decision && (
        <DecisionDialog
          occurrence={decision.occurrence}
          kind={decision.kind}
          onClose={() => setDecision(null)}
        />
      )}
      {isRegisteringReturn && (
        <ReturnDialog
          warehouseId={warehouseId}
          onClose={() => setIsRegisteringReturn(false)}
        />
      )}
    </div>
  );
}

function DecisionDialog({
  occurrence,
  kind,
  onClose,
}: {
  occurrence: OccurrenceView;
  kind: "discard" | "recover";
  onClose: () => void;
}) {
  const approve = useApproveDiscard();
  const recover = useRecoverOccurrence();
  const [note, setNote] = useState("");
  const isDiscard = kind === "discard";
  const callbacks = {
    onSuccess: () => {
      toast.success(
        isDiscard
          ? "Descarte aprovado: saldo baixado"
          : "Mercadoria recuperada",
      );
      onClose();
    },
    onError: (error: Error) => toast.error(error.message),
  };
  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {isDiscard ? "Aprovar descarte" : "Recuperar mercadoria"}
          </DialogTitle>
          <DialogDescription>
            {occurrence.productName} ·{" "}
            {occurrence.quantity.toLocaleString("pt-BR")} {occurrence.unit} ·{" "}
            {formatMoney(occurrence.totalCost)}.{" "}
            {isDiscard
              ? "O saldo físico baixa essa quantidade e a perda fica registrada com o seu nome."
              : "A quantidade volta ao disponível, sem mexer no saldo."}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          <Label>
            {isDiscard ? "Motivo do descarte (obrigatório)" : "Observação"}
          </Label>
          <Textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Voltar
          </Button>
          <Button
            variant={isDiscard ? "destructive" : "default"}
            disabled={
              (isDiscard && note.trim().length < 3) ||
              approve.isPending ||
              recover.isPending
            }
            onClick={() =>
              isDiscard
                ? approve.mutate(
                    { occurrenceId: occurrence.id, note: note.trim() },
                    callbacks,
                  )
                : recover.mutate(
                    {
                      occurrenceId: occurrence.id,
                      note: note.trim() || undefined,
                    },
                    callbacks,
                  )
            }
          >
            {isDiscard ? "Aprovar descarte" : "Recuperar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Devolução de cliente: volta ao saldo físico e entra bloqueada na área de Avarias, até a inspeção. */
function ReturnDialog({
  warehouseId,
  onClose,
}: {
  warehouseId: string;
  onClose: () => void;
}) {
  const warehouse = useWarehouse(warehouseId);
  const registerReturn = useRegisterReturn();
  const [query, setQuery] = useState("");
  const [product, setProduct] = useState<{ id: string; name: string } | null>(
    null,
  );
  const [quantity, setQuantity] = useState(1);
  const [reason, setReason] = useState("");
  const search = useWmsProductSearch(product ? "" : query);
  const slot = warehouse.data ? firstAreaSlot(warehouse.data, /avaria/i) : null;

  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Registrar devolução de cliente</DialogTitle>
          <DialogDescription>
            A mercadoria volta ao saldo físico e fica bloqueada{" "}
            {slot ? `em ${slot.address}` : "na área de Avarias"} até a inspeção.
          </DialogDescription>
        </DialogHeader>
        {!slot && warehouse.data && (
          <p className="text-destructive text-sm">
            A planta não tem a área de Avarias com vagas. Crie em "Áreas do
            processo".
          </p>
        )}
        <div className="grid gap-3">
          <div className="grid gap-2">
            <Label>Produto</Label>
            <Input
              value={product ? product.name : query}
              onChange={(event) => {
                setProduct(null);
                setQuery(event.target.value);
              }}
              placeholder="Nome ou código de barras"
            />
            {!product &&
              (search.data?.products ?? [])
                .slice(0, 6)
                .map((option: { id: string; name: string }) => (
                  <button
                    key={option.id}
                    type="button"
                    className="hover:bg-muted rounded px-2 py-1 text-left text-sm"
                    onClick={() => setProduct(option)}
                  >
                    {option.name}
                  </button>
                ))}
          </div>
          <div className="grid gap-2">
            <Label>Quantidade</Label>
            <Input
              type="number"
              min={1}
              value={quantity}
              onChange={(event) => setQuantity(Number(event.target.value))}
            />
          </div>
          <div className="grid gap-2">
            <Label>Motivo</Label>
            <Textarea
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Ex.: cliente devolveu com embalagem violada"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            disabled={
              !product ||
              !slot ||
              quantity <= 0 ||
              reason.trim().length < 3 ||
              registerReturn.isPending
            }
            onClick={() =>
              product &&
              slot &&
              registerReturn.mutate(
                {
                  productId: product.id,
                  quantity,
                  shelfId: slot.shelfId,
                  reason: reason.trim(),
                },
                {
                  onSuccess: () => {
                    toast.success(
                      "Devolução registrada e bloqueada para inspeção",
                    );
                    onClose();
                  },
                  onError: (error) => toast.error(error.message),
                },
              )
            }
          >
            Registrar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
