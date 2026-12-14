"use client";

import { type ComponentProps, useState } from "react";
import { Input } from "@/components/ui/input";

type DraftNumberInputProps = Omit<
  ComponentProps<typeof Input>,
  "value" | "onChange" | "type" | "inputMode"
> & {
  value: number;
  onValueChange: (value: number) => void;
};

const PARTIAL_NUMBER = /^\d*[.,]?\d*$/;

function parseDecimal(text: string): number | null {
  if (text === "" || text === "." || text === ",") return null;
  const parsed = Number(text.replace(",", "."));
  return Number.isFinite(parsed) ? parsed : null;
}

// Campo numérico do carrinho. Ligado direto ao número, apagar tudo virava 0 e
// o próximo dígito saía "01". E `type="number"` devolve vazio no meio de
// "0," ou "1.": o operador digita vírgula e o valor se perdia. O texto
// digitado fica num rascunho; o carrinho só recebe o que já é um número.
export function DraftNumberInput({
  value,
  onValueChange,
  onBlur,
  ...props
}: DraftNumberInputProps) {
  const [draft, setDraft] = useState<string | null>(null);

  return (
    <Input
      {...props}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      // Fora da digitação, mostra o valor do carrinho: ele muda por fora
      // (leitor, balança, preço por forma de pagamento).
      value={draft ?? String(value).replace(".", ",")}
      onChange={(event) => {
        const text = event.target.value.trim();
        if (!PARTIAL_NUMBER.test(text)) return;
        setDraft(text);
        const parsed = parseDecimal(text);
        if (parsed !== null) onValueChange(parsed);
      }}
      onBlur={(event) => {
        setDraft(null);
        onBlur?.(event);
      }}
    />
  );
}
