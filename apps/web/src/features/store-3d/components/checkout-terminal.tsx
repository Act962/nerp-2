"use client";

// Caixa da Loja 3D para o cliente: o operador pergunta num balão de fala e o cliente responde numa maquininha de cartão
// (itens e total na tela, opções nas teclas verdes e azuis). Usa a mesma lógica e as mesmas rotas do checkout do
// catálogo, conforme o modo da loja (Órbita, aprovação, cozinha ou pagamento online).
import { ArrowLeft, Circle, Loader2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { useCheckoutLogic } from "@/features/storefront/components/checkout/use-checkout-logic";
import { useCatalogHref } from "@/features/storefront/lib/catalog-base";
import {
  deliveryMethodsConfig,
  paymentMethodsConfig,
} from "@/features/storefront/types/payments";
import type { PaymentMethod } from "@/generated/prisma/enums";
import { currencyFormatter, formatBRL } from "@/utils/currency-formatter";
import { phoneMask } from "@/utils/format-phone";

type Step =
  | "delivery"
  | "address"
  | "payment"
  | "identify"
  | "login"
  | "confirm";

type AddressParts = Record<
  "street" | "number" | "district" | "reference",
  string
>;
const EMPTY_ADDRESS: AddressParts = {
  street: "",
  number: "",
  district: "",
  reference: "",
};
/** Campos do endereço na tela da maquininha; Rua e Nº dividem a linha. */
const ADDRESS_FIELDS: {
  key: keyof AddressParts;
  label: string;
  isRequired: boolean;
  span: string;
  autoComplete?: string;
}[] = [
  {
    key: "street",
    label: "Rua",
    isRequired: true,
    span: "col-span-2",
    autoComplete: "address-line1",
  },
  { key: "number", label: "Nº", isRequired: true, span: "col-span-1" },
  {
    key: "district",
    label: "Bairro",
    isRequired: true,
    span: "col-span-3",
    autoComplete: "address-level3",
  },
  {
    key: "reference",
    label: "Ponto de referência",
    isRequired: false,
    span: "col-span-3",
  },
];

/** O endereço num texto só, como o checkout do catálogo recebe. */
function addressTextOf(parts: AddressParts) {
  const reference = parts.reference.trim();
  return `${parts.street.trim()}, ${parts.number.trim()} - ${parts.district.trim()}${
    reference ? `. Ponto de referência: ${reference}` : ""
  }`;
}

/** Formas de pagamento que a maquininha oferece, nesta ordem; as outras só entram se a loja não aceitar nenhuma destas. */
const MACHINE_PAYMENTS: readonly PaymentMethod[] = ["PIX", "CREDITO", "DEBITO"];

function labelOf(config: Record<string, { label: string }>, key: string) {
  return config[key]?.label ?? key;
}

export function CheckoutTerminal({
  subdomain,
  onClose,
}: {
  subdomain: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const signInHref = useCatalogHref("/sign-in");
  const logic = useCheckoutLogic(subdomain);
  const {
    deliveryMethod,
    setDeliveryMethod,
    paymentMethod,
    setPaymentMethod,
    setAddress,
    setObservations,
    availableDeliveryMethods = [],
    availablePaymentMethods = [],
    cartItems = [],
    total,
    user,
    isApprovalMode,
    isOrbitaMode,
    isKitchenMode,
    guestName,
    setGuestName,
    guestPhone,
    setGuestPhone,
    onCheckout,
    isCheckoutPending,
  } = logic;
  const [stepIndex, setStepIndex] = useState(0);
  const [warning, setWarning] = useState<string | null>(null);
  const [addressParts, setAddressParts] = useState<AddressParts>(EMPTY_ADDRESS);

  const needsIdentify = isOrbitaMode || (isApprovalMode && !user);
  const needsLogin =
    !user && !isOrbitaMode && !isApprovalMode && !isKitchenMode;
  const steps: Step[] = [
    ...(availableDeliveryMethods.length > 1 ? (["delivery"] as const) : []),
    ...(deliveryMethod === "DELIVERY_HOME" ? (["address"] as const) : []),
    ...(availablePaymentMethods.length ? (["payment"] as const) : []),
    ...(needsIdentify ? (["identify"] as const) : []),
    ...(needsLogin ? (["login"] as const) : ["confirm" as const]),
  ];
  const step = steps[Math.min(stepIndex, steps.length - 1)];
  const machinePayments = availablePaymentMethods.filter((method) =>
    MACHINE_PAYMENTS.includes(method),
  );
  const paymentOptions = machinePayments.length
    ? MACHINE_PAYMENTS.filter((method) => machinePayments.includes(method))
    : availablePaymentMethods;
  const isEmpty = cartItems.length === 0;

  const next = () => {
    setWarning(null);
    setStepIndex((index) => Math.min(index + 1, steps.length - 1));
  };
  const back = () => {
    setWarning(null);
    if (stepIndex === 0) onClose();
    else setStepIndex((index) => index - 1);
  };
  const isIdentifyValid = () => {
    const phoneDigits = guestPhone.replace(/\D/g, "");
    if (!user && !guestName.trim()) return "Preciso do seu nome.";
    if (isOrbitaMode && (phoneDigits.length < 10 || phoneDigits.length > 11))
      return "Informe o WhatsApp com DDD.";
    return null;
  };
  const confirm = () => {
    if (step === "address") {
      const missing = ADDRESS_FIELDS.find(
        (field) => field.isRequired && !addressParts[field.key].trim(),
      );
      if (missing) return setWarning(`Preencha o campo ${missing.label}.`);
      setAddress(addressTextOf(addressParts));
      return next();
    }
    if (step === "identify") {
      const problem = isIdentifyValid();
      if (problem) return setWarning(problem);
      return next();
    }
    if (step === "login") return router.push(signInHref);
    if (step === "confirm") return onCheckout();
  };

  const speech = isEmpty
    ? "Seu carrinho está vazio. Pegue os produtos nas prateleiras e volte aqui."
    : isCheckoutPending
      ? "Só um instante, estou fechando seu pedido..."
      : {
          delivery: "Oi! Vai levar agora ou quer que a gente entregue?",
          address: "Qual o endereço da entrega?",
          payment: "Qual a forma de pagamento?",
          identify: user
            ? "Qual o seu WhatsApp? Mando por lá a confirmação."
            : "Para quem é o pedido? Me diga seu nome e WhatsApp.",
          login: "Para pagar, entre na sua conta da loja. É rapidinho.",
          confirm: `Fechou em ${formatBRL(total ?? 0)}. Posso confirmar?`,
        }[step];

  return (
    <>
      {/* Degradê escuro atrás da fala: o balão se destaca sobre a loja; termina antes da cabeça do operador. */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 h-[24%] bg-gradient-to-b from-black/80 via-black/55 to-transparent" />
      <div className="pointer-events-none absolute top-[11%] right-3 left-3 z-30 flex justify-end md:left-auto md:w-96">
        <div className="relative max-w-[82%] rounded-2xl bg-white px-4 py-3 text-base font-semibold text-slate-900 shadow-2xl md:max-w-full">
          {speech}
          <span className="absolute -bottom-2 right-[12%] size-4 rotate-45 bg-white" />
        </div>
      </div>
      <div className="absolute top-[22%] bottom-[19%] left-3 z-30 flex w-[min(72vw,420px)] flex-col rounded-[28px] bg-[#35c24a] p-3 shadow-2xl md:w-[420px]">
        <div className="mx-auto mb-2 h-1.5 w-16 rounded-full bg-black/20" />
        <div className="flex min-h-0 flex-1 flex-col rounded-xl border-4 border-neutral-900 bg-white text-slate-900">
          <div className="min-h-0 flex-1 overflow-y-auto px-3 pt-2 text-xs leading-tight">
            {cartItems.map((item) => (
              <div key={item.id} className="flex justify-between gap-2 py-0.5">
                <span className="truncate">
                  {item.quantity}× {item.name}
                </span>
                <span className="whitespace-nowrap">
                  {currencyFormatter(item.salePrice * item.quantity)}
                </span>
              </div>
            ))}
          </div>
          <div className="mx-2.5 mt-1 flex items-baseline justify-between border-t border-dashed border-slate-300 py-1.5">
            <span className="text-xs font-semibold">Total</span>
            <span className="text-lg font-bold">{formatBRL(total ?? 0)}</span>
          </div>
          {!isEmpty && step === "address" && (
            <div className="px-3 pb-3">
              <div className="grid grid-cols-3 gap-1.5">
                {ADDRESS_FIELDS.map((field) => (
                  <input
                    key={field.key}
                    value={addressParts[field.key]}
                    onChange={(event) => {
                      setWarning(null);
                      setAddressParts((parts) => ({
                        ...parts,
                        [field.key]: event.target.value,
                      }));
                    }}
                    placeholder={
                      field.isRequired
                        ? field.label
                        : `${field.label} (opcional)`
                    }
                    aria-label={field.label}
                    autoComplete={field.autoComplete}
                    inputMode={field.key === "number" ? "numeric" : undefined}
                    className={`${field.span} w-full rounded-md border border-slate-300 px-2 py-2 text-sm`}
                  />
                ))}
              </div>
            </div>
          )}
          {!isEmpty && step === "identify" && (
            <div className="space-y-1.5 px-2.5 pb-2.5">
              {!user && (
                <input
                  value={guestName}
                  onChange={(event) => setGuestName(event.target.value)}
                  placeholder="Seu nome"
                  autoComplete="name"
                  className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                />
              )}
              <input
                value={guestPhone}
                onChange={(event) =>
                  setGuestPhone(phoneMask(event.target.value))
                }
                placeholder={
                  isOrbitaMode ? "WhatsApp com DDD" : "Telefone (opcional)"
                }
                autoComplete="tel-national"
                inputMode="tel"
                maxLength={15}
                className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
              />
            </div>
          )}
          {!isEmpty && step === "confirm" && (
            <p className="px-2.5 pb-2 text-[11px] text-slate-500">
              {labelOf(deliveryMethodsConfig, deliveryMethod)}
              {paymentMethod
                ? ` · ${labelOf(paymentMethodsConfig, paymentMethod)}`
                : ""}
            </p>
          )}
          {warning && (
            <p className="px-2.5 pb-2 text-xs font-medium text-red-600">
              {warning}
            </p>
          )}
        </div>

        {!isEmpty && (
          <div className="mt-2.5 space-y-2 rounded-xl bg-neutral-900 p-2">
            {step === "delivery" &&
              availableDeliveryMethods.map((method, index) => (
                <MachineKey
                  key={method}
                  tone={index === 0 ? "green" : "blue"}
                  onClick={() => {
                    setDeliveryMethod(method);
                    setStepIndex(1);
                  }}
                >
                  {method === "PICKUP_STORE"
                    ? "Retirada"
                    : method === "DELIVERY_HOME"
                      ? "Entrega"
                      : labelOf(deliveryMethodsConfig, method)}
                </MachineKey>
              ))}
            {step === "payment" &&
              paymentOptions.map((method) => (
                <MachineKey
                  key={method}
                  tone={method === "PIX" ? "green" : "blue"}
                  onClick={() => {
                    setPaymentMethod(method);
                    // As rotas do checkout não recebem a forma de pagamento: ela vai na observação do pedido.
                    setObservations(
                      `Forma de pagamento: ${labelOf(paymentMethodsConfig, method)}`,
                    );
                    next();
                  }}
                >
                  {method === "PIX"
                    ? "Pagar com PIX"
                    : `Pagar com ${labelOf(paymentMethodsConfig, method).toLowerCase()}`}
                </MachineKey>
              ))}
            {(step === "address" || step === "identify") && (
              <MachineKey tone="green" onClick={confirm}>
                Continuar
              </MachineKey>
            )}
            {step === "login" && (
              <MachineKey tone="blue" onClick={confirm}>
                Entrar na conta
              </MachineKey>
            )}
            {step === "confirm" && (
              <MachineKey
                tone="green"
                onClick={confirm}
                isDisabled={isCheckoutPending}
              >
                {isCheckoutPending ? (
                  <Loader2 className="mx-auto size-5 animate-spin" />
                ) : (
                  "Confirmar pedido"
                )}
              </MachineKey>
            )}
          </div>
        )}

        <div className="mt-2 grid grid-cols-3 gap-2">
          <button
            type="button"
            aria-label="Sair do caixa"
            onClick={onClose}
            className="flex h-10 items-center justify-center rounded-lg bg-neutral-900 shadow-[0_3px_0_rgba(0,0,0,0.45)] active:translate-y-0.5"
          >
            <X className="size-5 text-red-500" strokeWidth={3} />
          </button>
          <button
            type="button"
            aria-label="Voltar"
            onClick={back}
            className="flex h-10 items-center justify-center rounded-lg bg-neutral-900 shadow-[0_3px_0_rgba(0,0,0,0.45)] active:translate-y-0.5"
          >
            <ArrowLeft className="size-5 text-yellow-400" strokeWidth={3} />
          </button>
          <button
            type="button"
            aria-label="Confirmar"
            onClick={confirm}
            disabled={
              isEmpty ||
              isCheckoutPending ||
              step === "delivery" ||
              step === "payment"
            }
            className="flex h-10 items-center justify-center rounded-lg bg-neutral-900 shadow-[0_3px_0_rgba(0,0,0,0.45)] active:translate-y-0.5 disabled:opacity-50"
          >
            <Circle className="size-5 text-emerald-400" strokeWidth={3} />
          </button>
        </div>
      </div>
    </>
  );
}

function MachineKey({
  tone,
  onClick,
  isDisabled,
  children,
}: {
  tone: "green" | "blue";
  onClick: () => void;
  isDisabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={isDisabled}
      className={`block w-full rounded-lg py-2.5 text-sm font-bold text-white shadow-[0_3px_0_rgba(0,0,0,0.45)] active:translate-y-0.5 disabled:opacity-60 ${
        tone === "green" ? "bg-emerald-500" : "bg-blue-600"
      }`}
    >
      {children}
    </button>
  );
}
