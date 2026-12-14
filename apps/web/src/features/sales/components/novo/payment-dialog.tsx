"use client";

import type React from "react";

import { useEffect, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import {
  Banknote,
  CreditCard,
  QrCode,
  Loader2,
  Receipt,
  FileText,
  Printer,
  ArrowLeftRight,
  UserPlus,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { PaymentMethod } from "@/generated/prisma/enums";
import {
  amountToCover,
  coveredByPayment,
  mixedRemaining,
  mixedTolerance,
} from "@/features/precos/mixed-payment-discount";

export type SalePaymentInput = {
  method: PaymentMethod;
  amount: number;
  /** Só no misto: desconto da tabela da forma sobre a parte paga nela. */
  discountPercent?: number;
};

interface PaymentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  total: number;
  customerName: string | null;
  paymentMethod: PaymentMethod;
  setPaymentMethod: (paymentMethod: PaymentMethod) => void;
  // Abre o dialog de "Selecionar Cliente" a partir daqui — sem fechar este
  // popup. O SelectCustomerDialog vive no pai (create-sale), então o pai é
  // que aciona o `setCustomerDialogOpen(true)`.
  onSelectCustomer?: () => void;
  // Avisa o PDV de qual forma deve precificar o carrinho: a forma escolhida
  // enquanto o diálogo está aberto em forma única; null fechado ou no misto.
  onPricingMethodChange?: (method: PaymentMethod | null) => void;
  // Carrinho sendo re-precificado pela troca de forma: o total ainda vai
  // mudar, então confirmar agora seria recusado pelo servidor.
  repricing?: boolean;
  /** % da tabela de cada forma sobre o carrinho: teto do desconto no misto. */
  methodDiscounts?: Partial<Record<PaymentMethod, number>>;
  onConfirm: (data: {
    payments: SalePaymentInput[];
    paymentMethod: PaymentMethod;
    amountPaid: number;
    change: number;
    generateInvoice: boolean;
    printReceipt: boolean;
  }) => void;
}

const PAYMENT_METHODS: {
  id: PaymentMethod;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: "DINHEIRO", label: "Dinheiro", icon: Banknote },
  { id: "CREDITO", label: "Crédito", icon: CreditCard },
  { id: "DEBITO", label: "Débito", icon: CreditCard },
  { id: "PIX", label: "PIX", icon: QrCode },
  { id: "BOLETO", label: "Boleto", icon: FileText },
  {
    id: "TRANSFERENCIA",
    label: "Transferência Bancária",
    icon: ArrowLeftRight,
  },
  { id: "OUTROS", label: "Outros", icon: ArrowLeftRight },
];

const formatCurrency = (value: number) =>
  value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function PaymentDialog({
  open,
  onOpenChange,
  total,
  customerName,
  onConfirm,
  onSelectCustomer,
  paymentMethod,
  setPaymentMethod,
  onPricingMethodChange,
  repricing = false,
  methodDiscounts = {},
}: PaymentDialogProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [amountPaid, setAmountPaid] = useState("");
  const [generateInvoice, setGenerateInvoice] = useState(false);
  const [printReceipt, setPrintReceipt] = useState(true);
  // Modo misto: distribui o total entre várias formas (ex.: 200 no cartão + 300
  // no PIX). Guarda o valor digitado por forma.
  const [mixed, setMixed] = useState(false);
  const [amounts, setAmounts] = useState<
    Partial<Record<PaymentMethod, string>>
  >({});
  // % digitado pelo operador; sem digitar vale o da tabela. Nunca passa dele.
  const [percents, setPercents] = useState<
    Partial<Record<PaymentMethod, string>>
  >({});
  const tablePercent = (method: PaymentMethod) => methodDiscounts[method] ?? 0;
  const percentOf = (method: PaymentMethod) => {
    const typed = percents[method];
    if (typed === undefined) return tablePercent(method);
    const parsed = Number.parseFloat(typed.replace(",", "."));
    if (!Number.isFinite(parsed)) return 0;
    return Math.min(Math.max(parsed, 0), tablePercent(method));
  };

  const paid = Number.parseFloat(amountPaid) || 0;
  const change = paymentMethod === "DINHEIRO" ? Math.max(0, paid - total) : 0;

  const mixedPayments: SalePaymentInput[] = PAYMENT_METHODS.map((method) => {
    const discountPercent = percentOf(method.id);
    return {
      method: method.id,
      amount: Number.parseFloat(amounts[method.id] ?? "") || 0,
      ...(discountPercent > 0 ? { discountPercent } : {}),
    };
  }).filter((payment) => payment.amount > 0);
  const mixedPaid = mixedPayments.reduce((sum, p) => sum + p.amount, 0);
  const remaining = mixedRemaining(total, mixedPayments);
  const mixedDiscount = Math.max(0, total - remaining - mixedPaid);

  const canFinish =
    !repricing &&
    (mixed
      ? mixedPayments.length > 0 &&
        Math.abs(remaining) <= mixedTolerance(mixedPayments.length)
      : paymentMethod === "DINHEIRO"
        ? paid >= total
        : true);

  useEffect(() => {
    onPricingMethodChange?.(open && !mixed ? paymentMethod : null);
  }, [open, mixed, paymentMethod, onPricingMethodChange]);

  const formRef = useRef<HTMLFormElement>(null);

  // Atalhos dentro do diálogo: dígitos 1..N escolhem a forma (forma única) e
  // Enter confirma. Só valem fora de um campo de texto, para não atrapalhar a
  // digitação de valores.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      const inInput =
        target instanceof HTMLElement &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA");
      if (inInput) return;
      if (event.key === "Enter" && canFinish) {
        event.preventDefault();
        formRef.current?.requestSubmit();
        return;
      }
      if (mixed) return;
      const digit = Number.parseInt(event.key, 10);
      if (
        !Number.isNaN(digit) &&
        digit >= 1 &&
        digit <= PAYMENT_METHODS.length
      ) {
        event.preventDefault();
        setPaymentMethod(PAYMENT_METHODS[digit - 1].id);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, mixed, canFinish, setPaymentMethod]);

  const reset = () => {
    setAmountPaid("");
    setGenerateInvoice(false);
    setPrintReceipt(true);
    setMixed(false);
    setAmounts({});
    setPercents({});
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canFinish) return;
    setIsLoading(true);

    if (mixed) {
      // A forma predominante (maior valor) vira o resumo rápido da venda.
      const dominant = [...mixedPayments].sort(
        (a, b) => b.amount - a.amount,
      )[0];
      onConfirm({
        payments: mixedPayments,
        paymentMethod: dominant?.method ?? paymentMethod,
        amountPaid: mixedPaid,
        change: 0,
        generateInvoice,
        printReceipt,
      });
    } else {
      onConfirm({
        payments: [{ method: paymentMethod, amount: total }],
        paymentMethod,
        amountPaid: paymentMethod === "DINHEIRO" ? paid : total,
        change,
        generateInvoice,
        printReceipt,
      });
    }

    setIsLoading(false);
    reset();
    onOpenChange(false);
  };

  const quickAmounts = [50, 100, 200, 500];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-jornada="pdv-pagamento"
        className="max-h-[95vh] gap-3 overflow-y-auto sm:max-w-2xl"
      >
        <DialogHeader className="space-y-1">
          <DialogTitle>Finalizar Venda</DialogTitle>
          <DialogDescription asChild>
            {customerName ? (
              <span>Cliente: {customerName}</span>
            ) : (
              <span className="flex items-center gap-2">
                <span>Venda sem cliente identificado</span>
                {onSelectCustomer && (
                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    className="h-auto p-0 text-xs"
                    onClick={onSelectCustomer}
                  >
                    <UserPlus className="mr-1 h-3 w-3" />
                    Adicionar cliente
                  </Button>
                )}
              </span>
            )}
          </DialogDescription>
        </DialogHeader>
        <form ref={formRef} onSubmit={handleSubmit}>
          <div className="space-y-3">
            {/* Total + toggle misto lado a lado — economiza altura. */}
            <div className="grid grid-cols-[1fr_auto] items-center gap-3">
              <div className="rounded-lg border bg-primary/5 px-4 py-2">
                <p className="text-xs text-muted-foreground">Total a Pagar</p>
                <p className="text-2xl font-bold text-primary">
                  {formatCurrency(total)}
                </p>
              </div>
              <div className="flex items-center gap-2 rounded-lg border px-3 py-2">
                <Switch id="mixed" checked={mixed} onCheckedChange={setMixed} />
                <Label htmlFor="mixed" className="cursor-pointer text-sm">
                  Pagto. misto
                </Label>
              </div>
            </div>

            {mixed ? (
              <div className="space-y-3">
                <Label>Distribua o valor por forma</Label>
                <div className="space-y-2">
                  {PAYMENT_METHODS.map((method) => (
                    <div key={method.id} className="flex items-center gap-2">
                      <span className="flex w-40 items-center gap-2 text-sm">
                        <method.icon className="h-4 w-4 text-muted-foreground" />
                        {method.label}
                      </span>
                      <div className="relative w-20 shrink-0">
                        <Input
                          type="text"
                          inputMode="decimal"
                          aria-label={`Desconto em ${method.label} (%)`}
                          title={
                            tablePercent(method.id) > 0
                              ? `Até ${tablePercent(method.id).toLocaleString("pt-BR")}% pela tabela`
                              : "Sem desconto na tabela desta forma"
                          }
                          disabled={tablePercent(method.id) <= 0}
                          className="pr-6 text-right"
                          value={
                            percents[method.id] ??
                            String(tablePercent(method.id)).replace(".", ",")
                          }
                          onChange={(event) => {
                            const text = event.target.value.trim();
                            if (!/^\d*[.,]?\d*$/.test(text)) return;
                            setPercents((current) => ({
                              ...current,
                              [method.id]: text,
                            }));
                          }}
                          onBlur={() =>
                            // Acima do teto volta para o da tabela.
                            setPercents((current) => ({
                              ...current,
                              [method.id]: String(percentOf(method.id)).replace(
                                ".",
                                ",",
                              ),
                            }))
                          }
                        />
                        <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                          %
                        </span>
                      </div>
                      <div className="relative flex-1">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                          R$
                        </span>
                        <Input
                          type="number"
                          step="0.01"
                          min="0"
                          inputMode="decimal"
                          placeholder="0,00"
                          className="pl-9"
                          value={amounts[method.id] ?? ""}
                          onChange={(event) =>
                            setAmounts((current) => ({
                              ...current,
                              [method.id]: event.target.value,
                            }))
                          }
                          // Entrar num campo vazio já traz o que falta, com o
                          // desconto desta forma; selecionado, para trocar.
                          onFocus={(event) => {
                            const field = event.currentTarget;
                            const typed =
                              Number.parseFloat(amounts[method.id] ?? "") || 0;
                            if (
                              typed <= 0 &&
                              remaining > mixedTolerance(mixedPayments.length)
                            ) {
                              setAmounts((current) => ({
                                ...current,
                                [method.id]: String(
                                  amountToCover(
                                    remaining,
                                    percentOf(method.id),
                                  ),
                                ),
                              }));
                            }
                            requestAnimationFrame(() => field.select());
                          }}
                        />
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={remaining <= 0}
                        onClick={() =>
                          setAmounts((current) => {
                            const currentAmount =
                              Number.parseFloat(current[method.id] ?? "") || 0;
                            const percent = percentOf(method.id);
                            // Esta forma passa a cobrir o que ela já cobria
                            // mais o que falta, já com o desconto dela.
                            const toCover =
                              coveredByPayment(currentAmount, percent) +
                              remaining;
                            return {
                              ...current,
                              [method.id]: String(
                                amountToCover(toCover, percent),
                              ),
                            };
                          })
                        }
                      >
                        Restante
                      </Button>
                    </div>
                  ))}
                </div>
                <div className="space-y-1 rounded-lg border p-3 text-sm">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Total pago</span>
                    <span className="font-medium tabular-nums">
                      {formatCurrency(mixedPaid)}
                    </span>
                  </div>
                  {mixedDiscount >= 0.01 && (
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">
                        Desconto por forma
                      </span>
                      <span className="font-medium tabular-nums text-success">
                        − {formatCurrency(mixedDiscount)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">
                      {remaining >= 0 ? "Falta pagar" : "Excedente"}
                    </span>
                    <span
                      className={cn(
                        "font-semibold tabular-nums",
                        Math.abs(remaining) <=
                          mixedTolerance(mixedPayments.length)
                          ? "text-success"
                          : "text-destructive",
                      )}
                    >
                      {formatCurrency(
                        Math.abs(remaining) <=
                          mixedTolerance(mixedPayments.length)
                          ? 0
                          : Math.abs(remaining),
                      )}
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <>
                {/* Forma única */}
                <div className="space-y-3">
                  <Label>Forma de Pagamento</Label>
                  <RadioGroup
                    value={paymentMethod}
                    onValueChange={(value) =>
                      setPaymentMethod(value as PaymentMethod)
                    }
                    className="grid grid-cols-3 gap-2"
                  >
                    {PAYMENT_METHODS.map((method, index) => (
                      <div key={method.id}>
                        <RadioGroupItem
                          value={method.id}
                          id={method.id}
                          className="peer sr-only"
                        />
                        <Label
                          htmlFor={method.id}
                          className={cn(
                            "flex items-center justify-center gap-2 rounded-lg border-2 border-muted bg-popover p-3 cursor-pointer transition-all hover:bg-accent",
                            paymentMethod === method.id &&
                              "border-primary bg-primary/5",
                          )}
                        >
                          <kbd className="flex size-5 shrink-0 items-center justify-center rounded border bg-muted font-mono text-[10px]">
                            {index + 1}
                          </kbd>
                          <method.icon
                            className={cn(
                              "h-4 w-4",
                              paymentMethod === method.id && "text-primary",
                            )}
                          />
                          <span className="text-sm font-medium">
                            {method.label}
                          </span>
                        </Label>
                      </div>
                    ))}
                  </RadioGroup>
                </div>

                {/* Valor recebido (só dinheiro) */}
                {paymentMethod === "DINHEIRO" && (
                  <div className="space-y-3">
                    <Label htmlFor="amountPaid">Valor Recebido</Label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">
                        R$
                      </span>
                      <Input
                        id="amountPaid"
                        type="number"
                        step="0.01"
                        // `min` era o total da venda, e isso quebrava duas
                        // coisas: o `step` de 1 centavo passava a se ancorar
                        // nele (total quebrado => "104,00 inválido"), e digitar
                        // "1" a caminho de "104" já era valor inválido. Quem
                        // barra troco insuficiente é o `canFinish`, abaixo.
                        min={0}
                        placeholder="0,00"
                        className="pl-10 text-lg"
                        value={amountPaid}
                        onChange={(e) => setAmountPaid(e.target.value)}
                        autoFocus
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {quickAmounts.map((amount) => (
                        <Button
                          key={amount}
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setAmountPaid(String(amount))}
                        >
                          {formatCurrency(amount)}
                        </Button>
                      ))}
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setAmountPaid(String(total))}
                      >
                        Valor exato
                      </Button>
                    </div>

                    {paid >= total && (
                      <div className="rounded-lg border bg-success/10 p-3 text-center">
                        <p className="text-sm text-muted-foreground">Troco</p>
                        <p className="text-xl font-bold text-success">
                          {formatCurrency(change)}
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            <Separator />

            {/* Options lado a lado — economiza altura. */}
            <div className="grid grid-cols-2 gap-2">
              <label
                htmlFor="generateInvoice"
                className="flex cursor-pointer items-center gap-2 rounded-lg border p-2 text-sm hover:bg-accent"
              >
                <Checkbox
                  id="generateInvoice"
                  checked={generateInvoice}
                  onCheckedChange={(checked) =>
                    setGenerateInvoice(checked as boolean)
                  }
                />
                <FileText className="h-4 w-4" />
                Gerar Nota Fiscal (NF-e)
              </label>
              <label
                htmlFor="printReceipt"
                className="flex cursor-pointer items-center gap-2 rounded-lg border p-2 text-sm hover:bg-accent"
              >
                <Checkbox
                  id="printReceipt"
                  checked={printReceipt}
                  onCheckedChange={(checked) =>
                    setPrintReceipt(checked as boolean)
                  }
                />
                <Printer className="h-4 w-4" />
                Imprimir Cupom
              </label>
            </div>
          </div>

          <DialogFooter className="mt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={isLoading || !canFinish}
              className="gap-2"
            >
              {isLoading || repricing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Receipt className="h-4 w-4" />
              )}
              Confirmar Pagamento
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
