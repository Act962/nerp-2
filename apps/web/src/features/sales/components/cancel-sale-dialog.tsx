"use client";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { currencyFormatter } from "@/utils/currency-formatter";
import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import { useCancelSale } from "../hooks/use-sales";

const cancelSaleSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, "Informe o motivo do cancelamento")
    .max(500, "Use no máximo 500 caracteres"),
});

type CancelSaleForm = z.infer<typeof cancelSaleSchema>;

export type SaleToCancel = {
  id: string;
  saleNumber: number;
  total: number;
};

export function CancelSaleDialog({
  sale,
  onOpenChange,
}: {
  sale: SaleToCancel | null;
  onOpenChange: (open: boolean) => void;
}) {
  const cancelSale = useCancelSale();
  const form = useForm<CancelSaleForm>({
    resolver: zodResolver(cancelSaleSchema),
    defaultValues: { reason: "" },
  });

  const close = (open: boolean) => {
    if (!open) form.reset();
    onOpenChange(open);
  };

  const onSubmit = (values: CancelSaleForm) => {
    if (!sale) return;
    cancelSale.mutate(
      { saleId: sale.id, reason: values.reason },
      { onSuccess: () => close(false) },
    );
  };

  return (
    <Dialog open={!!sale} onOpenChange={close}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Cancelar venda #{sale?.saleNumber}</DialogTitle>
          <DialogDescription>
            {sale ? currencyFormatter(sale.total) : ""} volta para o estoque e
            sai do caixa e do Financeiro. A venda continua na lista como
            cancelada, com seu nome, a data e a hora.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={form.handleSubmit(onSubmit)}>
          <FieldGroup>
            <Controller
              name="reason"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field>
                  <FieldLabel htmlFor={field.name}>Motivo</FieldLabel>
                  <Textarea
                    {...field}
                    id={field.name}
                    aria-invalid={fieldState.invalid}
                    placeholder="Ex.: venda de teste, cliente desistiu"
                    disabled={cancelSale.isPending}
                    autoFocus
                  />
                  {fieldState.error && (
                    <FieldError errors={[fieldState.error]} />
                  )}
                </Field>
              )}
            />
          </FieldGroup>
          <DialogFooter className="mt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => close(false)}
              disabled={cancelSale.isPending}
            >
              Voltar
            </Button>
            <Button
              type="submit"
              variant="destructive"
              disabled={cancelSale.isPending}
            >
              {cancelSale.isPending && <Spinner />}
              Cancelar venda
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
