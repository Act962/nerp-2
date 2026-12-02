"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { PaymentMethod } from "@/generated/prisma/enums";
import { cn } from "@/lib/utils";
import { useUpdatePriceList } from "../hooks/use-precos";
import { PAYMENT_METHOD_LABELS } from "../payment-pricing";

const METHODS = Object.values(PaymentMethod);

// Formas de pagamento que fazem o PDV cobrar por esta tabela. Marcar uma forma
// aqui tira ela de outra tabela (o servidor garante): o operador não precisa
// desmarcar lá antes.
export function PaymentMethodsCard({
  priceListId,
  selected,
}: {
  priceListId: string;
  selected: PaymentMethod[];
}) {
  const update = useUpdatePriceList();

  const toggle = (method: PaymentMethod, checked: boolean) => {
    const next = checked
      ? [...selected, method]
      : selected.filter((m) => m !== method);
    update.mutate({ id: priceListId, paymentMethods: next });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Usar no PDV quando o pagamento for</CardTitle>
        <p className="text-sm text-muted-foreground">
          Ex.: marque PIX e Débito na tabela "PIX/Débito" e Dinheiro na tabela
          "Espécie". Vale para venda paga numa forma só, sem cliente com tabela
          própria. Pagamento misto usa o preço normal.
        </p>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        {METHODS.map((method) => {
          const checked = selected.includes(method);
          const id = `pm-${priceListId}-${method}`;
          return (
            <label
              key={method}
              htmlFor={id}
              className={cn(
                "flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-accent",
                checked && "border-primary bg-accent",
              )}
            >
              <Checkbox
                id={id}
                checked={checked}
                disabled={update.isPending}
                onCheckedChange={(v) => toggle(method, v === true)}
              />
              {PAYMENT_METHOD_LABELS[method]}
            </label>
          );
        })}
      </CardContent>
    </Card>
  );
}
