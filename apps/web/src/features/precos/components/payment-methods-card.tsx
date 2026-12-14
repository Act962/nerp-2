"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PaymentMethod } from "@/generated/prisma/enums";
import { cn } from "@/lib/utils";
import { useClearOwnPrices, useUpdatePriceList } from "../hooks/use-precos";
import { PAYMENT_METHOD_LABELS } from "../payment-pricing";

const METHODS = Object.values(PaymentMethod);

const formatPercent = (value: number | null) =>
  value === null ? "" : String(value).replace(".", ",");

// Formas de pagamento que fazem o PDV cobrar por esta tabela, e o desconto da
// tabela inteira. Marcar uma forma aqui tira ela de outra tabela (o servidor
// garante): o operador não precisa desmarcar lá antes.
export function PaymentMethodsCard({
  priceListId,
  selected,
  discountPercent,
  ownPriceCount,
}: {
  priceListId: string;
  selected: PaymentMethod[];
  discountPercent: number | null;
  ownPriceCount: number;
}) {
  const update = useUpdatePriceList();
  const clearOwnPrices = useClearOwnPrices();
  const [draft, setDraft] = useState<string | null>(null);

  const toggle = (method: PaymentMethod, checked: boolean) => {
    const next = checked
      ? [...selected, method]
      : selected.filter((m) => m !== method);
    update.mutate({ id: priceListId, paymentMethods: next });
  };

  const savePercent = () => {
    if (draft === null) return;
    const text = draft.trim();
    const parsed = text === "" ? null : Number(text.replace(",", "."));
    setDraft(null);
    if (
      parsed !== null &&
      (!Number.isFinite(parsed) || parsed < 0 || parsed >= 100)
    )
      return;
    if (parsed === discountPercent) return;
    update.mutate({ id: priceListId, discountPercent: parsed });
  };

  const percentId = `desconto-${priceListId}`;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Usar no PDV quando o pagamento for</CardTitle>
        <p className="text-sm text-muted-foreground">
          Ex.: marque PIX e Débito na tabela "PIX/Débito" e Dinheiro na tabela
          "Espécie". No pagamento misto, cada forma leva o desconto da tabela
          dela só na parte paga nela.
        </p>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap gap-2">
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
        </div>

        <div className="flex flex-col gap-2 rounded-md border p-3">
          <Label htmlFor={percentId}>Desconto da tabela (%)</Label>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-32">
              <Input
                id={percentId}
                type="text"
                inputMode="decimal"
                placeholder="0"
                className="pr-7 text-right"
                value={draft ?? formatPercent(discountPercent)}
                onChange={(event) => {
                  const text = event.target.value;
                  if (/^\d*[.,]?\d*$/.test(text.trim())) setDraft(text);
                }}
                onBlur={savePercent}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    event.currentTarget.blur();
                  }
                }}
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
                %
              </span>
            </div>
            <p className="text-sm text-muted-foreground">
              Sobre o preço de venda de todos os produtos, nas formas marcadas
              acima.
            </p>
          </div>
          {ownPriceCount > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <span>
                {ownPriceCount}{" "}
                {ownPriceCount === 1
                  ? "produto tem preço próprio"
                  : "produtos têm preço próprio"}{" "}
                nesta tabela e não seguem o %.
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={clearOwnPrices.isPending}
                onClick={() => clearOwnPrices.mutate({ priceListId })}
              >
                Usar o % em todos
              </Button>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
