"use client";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { GalpaoV1 as WarehouseSnapshot } from "@/features/wms/domain/galpao-v1";
import { useState } from "react";
import { toast } from "sonner";
import { useRegisterOccurrence } from "../hooks/use-wms";
import {
  firstAreaSlot,
  OCCURRENCE_ORIGIN_LABELS,
  OCCURRENCE_TYPE_LABELS,
} from "../lib/occurrences";

type RegistrableType = Exclude<
  keyof typeof OCCURRENCE_TYPE_LABELS,
  "DEVOLUCAO"
>;
type RegistrableOrigin = Exclude<
  keyof typeof OCCURRENCE_ORIGIN_LABELS,
  "CLIENTE"
>;
const REGISTRABLE_TYPES: RegistrableType[] = [
  "AVARIA",
  "VENCIDO",
  "BLOQUEIO",
  "QUARENTENA",
];
const REGISTRABLE_ORIGINS: RegistrableOrigin[] = [
  "RECEBIMENTO",
  "ARMAZENAGEM",
  "SEPARACAO",
  "TRANSPORTE",
  "INVENTARIO",
];

/** Área para onde cada tipo vai: avaria e quarentena para Avarias, vencido para Vencidos; bloqueio fica no lugar. */
const AREA_OF_TYPE: Partial<Record<RegistrableType, RegExp>> = {
  AVARIA: /avaria/i,
  QUARENTENA: /avaria/i,
  VENCIDO: /vencid/i,
};

export interface OccurrenceTarget {
  itemId: string;
  productName: string;
  address: string;
  /** Quantidade do lote ainda sem ocorrência aberta. */
  freeQuantity: number;
  defaultType?: RegistrableType;
}

// Registrar ocorrência num lote (spec wms-p1-ocorrencias): bloqueia a quantidade sem mexer no saldo físico e, se a
// planta tem a área, leva o lote para Avarias ou Vencidos no mesmo passo.
export function OccurrenceFormDialog({
  target,
  snapshot,
  onClose,
}: {
  target: OccurrenceTarget;
  snapshot: WarehouseSnapshot;
  onClose: () => void;
}) {
  const register = useRegisterOccurrence();
  const [type, setType] = useState<RegistrableType>(
    target.defaultType ?? "AVARIA",
  );
  const [origin, setOrigin] = useState<RegistrableOrigin>("ARMAZENAGEM");
  const [quantity, setQuantity] = useState(target.freeQuantity);
  const [reason, setReason] = useState("");
  const [shouldMove, setShouldMove] = useState(true);
  const areaPattern = AREA_OF_TYPE[type];
  const areaSlot = areaPattern ? firstAreaSlot(snapshot, areaPattern) : null;
  const isMoving =
    shouldMove && !!areaSlot && areaSlot.address !== target.address;

  const submit = () =>
    register.mutate(
      {
        itemId: target.itemId,
        type,
        origin,
        quantity,
        reason: reason.trim(),
        moveToShelfId: isMoving ? areaSlot.shelfId : null,
      },
      {
        onSuccess: () => {
          toast.success(
            `Ocorrência registrada: ${quantity.toLocaleString("pt-BR")} bloqueado(s)`,
          );
          onClose();
        },
        onError: (error) => toast.error(error.message),
      },
    );

  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Registrar ocorrência</DialogTitle>
          <DialogDescription>
            {target.productName} · {target.address}. A quantidade sai do
            disponível; o saldo físico só muda se o descarte for aprovado.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-2">
              <Label>Tipo</Label>
              <Select
                value={type}
                onValueChange={(value) => setType(value as RegistrableType)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {REGISTRABLE_TYPES.map((option) => (
                    <SelectItem key={option} value={option}>
                      {OCCURRENCE_TYPE_LABELS[option]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label>Onde foi achado</Label>
              <Select
                value={origin}
                onValueChange={(value) => setOrigin(value as RegistrableOrigin)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {REGISTRABLE_ORIGINS.map((option) => (
                    <SelectItem key={option} value={option}>
                      {OCCURRENCE_ORIGIN_LABELS[option]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid gap-2">
            <Label>
              Quantidade (até {target.freeQuantity.toLocaleString("pt-BR")})
            </Label>
            <Input
              type="number"
              min={1}
              max={target.freeQuantity}
              value={quantity}
              onChange={(event) => setQuantity(Number(event.target.value))}
            />
          </div>
          <div className="grid gap-2">
            <Label>Motivo</Label>
            <Textarea
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Ex.: 12 caixas amassadas na descarga"
            />
          </div>
          {areaSlot && areaSlot.address !== target.address && (
            <div className="flex items-center gap-2">
              <Checkbox
                id="occurrence-move-to-area"
                checked={shouldMove}
                onCheckedChange={(checked) => setShouldMove(checked === true)}
              />
              <Label htmlFor="occurrence-move-to-area" className="font-normal">
                Levar para {areaSlot.address}
              </Label>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            disabled={
              register.isPending ||
              reason.trim().length < 3 ||
              quantity <= 0 ||
              quantity > target.freeQuantity
            }
            onClick={submit}
          >
            Registrar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
