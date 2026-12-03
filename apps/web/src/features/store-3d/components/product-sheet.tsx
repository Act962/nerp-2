"use client";

// Popover do produto na Loja 3D (specs/loja-3d.md, RF-12): preço, validade, informações, colocar no carrinho e
// finalizar a compra (vai ao carrinho do catálogo). Esgotado não entra no carrinho (RF-7). A quantidade escolhida
// vale também para o produto que já está no carrinho: soma, diminui ou tira (zero).
import { Ban, Minus, Plus, ShoppingCart, Star, X } from "lucide-react";
import { useState } from "react";
import type { LojaProduto } from "../domain/loja-v1";

const formatPrice = (value: number) =>
  value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function ProductSheet({
  product,
  cartQuantity,
  onSetQuantity,
  onCheckout,
  onClose,
}: {
  product: LojaProduto;
  /** Quantas unidades já estão no carrinho (0 = não está). */
  cartQuantity: number;
  /** Deixa o carrinho com `quantity` unidades do produto (0 tira). */
  onSetQuantity: (quantity: number) => void;
  onCheckout: () => void;
  onClose: () => void;
}) {
  const isInCart = cartQuantity > 0;
  const [quantity, setQuantity] = useState(isInCart ? cartQuantity : 1);
  const isUnchanged = isInCart && quantity === cartQuantity;
  const confirmLabel = !isInCart
    ? "Colocar no carrinho"
    : quantity === 0
      ? "Tirar do carrinho"
      : isUnchanged
        ? "No carrinho"
        : "Atualizar carrinho";
  return (
    <div
      className="fixed inset-x-0 bottom-0 z-30 p-3 sm:inset-auto sm:right-4 sm:bottom-4 sm:w-96"
      role="dialog"
      aria-label={product.name}
    >
      <div className="rounded-2xl bg-white p-4 text-slate-900 shadow-2xl">
        <div className="flex gap-3">
          {product.imageUrl ? (
            // biome-ignore lint/performance/noImgElement: foto do produto do catálogo, já servida pronta
            <img
              src={product.imageUrl}
              alt=""
              className="size-20 shrink-0 rounded-lg bg-slate-100 object-contain"
            />
          ) : (
            <div className="size-20 shrink-0 rounded-lg bg-slate-100" />
          )}
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <p className="font-semibold leading-tight">{product.name}</p>
              <button
                type="button"
                aria-label="Fechar"
                onClick={onClose}
                className="-mt-1 -mr-1 rounded-full p-1.5 hover:bg-slate-100"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              {product.price !== null ? (
                <>
                  <span
                    className={`text-xl font-bold ${product.hasOffer ? "text-emerald-600" : ""}`}
                  >
                    {formatPrice(product.price)}
                  </span>
                  {product.listPrice !== null && (
                    <span className="text-sm text-slate-400 line-through">
                      {formatPrice(product.listPrice)}
                    </span>
                  )}
                  <span className="text-xs text-slate-500">
                    / {product.unit.toLowerCase()}
                  </span>
                </>
              ) : (
                <span className="text-sm text-slate-500">
                  Preço sob consulta
                </span>
              )}
            </div>
            {product.hasOffer && (
              <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-700">
                <Star className="size-3 fill-current" /> Oferta
              </p>
            )}
          </div>
        </div>
        {product.expiresAt && (
          <p className="mt-3 text-xs text-slate-500">
            Validade: {new Date(product.expiresAt).toLocaleDateString("pt-BR")}
          </p>
        )}
        {product.description && (
          <p className="mt-2 line-clamp-4 text-sm text-slate-600">
            {product.description}
          </p>
        )}
        {product.isSoldOut ? (
          <p className="mt-4 flex items-center justify-center gap-2 rounded-xl bg-red-50 py-3 text-sm font-semibold text-red-600">
            <Ban className="size-4" /> Esgotado no momento
          </p>
        ) : (
          <>
            <div className="mt-4 flex items-center justify-between gap-3">
              <span className="text-sm text-slate-600">
                {isInCart
                  ? `No carrinho: ${cartQuantity} ${cartQuantity === 1 ? "unidade" : "unidades"}`
                  : "Quantidade"}
              </span>
              <div className="flex items-center rounded-xl border border-slate-200">
                <button
                  type="button"
                  aria-label="Diminuir"
                  onClick={() =>
                    setQuantity((current) =>
                      Math.max(isInCart ? 0 : 1, current - 1),
                    )
                  }
                  className="p-3 disabled:opacity-40"
                  disabled={quantity <= (isInCart ? 0 : 1)}
                >
                  <Minus className="size-4" />
                </button>
                <span className="w-8 text-center font-semibold tabular-nums">
                  {quantity}
                </span>
                <button
                  type="button"
                  aria-label="Aumentar"
                  onClick={() => setQuantity((current) => current + 1)}
                  className="p-3"
                >
                  <Plus className="size-4" />
                </button>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onSetQuantity(quantity)}
                disabled={isUnchanged}
                className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 py-3 text-sm font-semibold disabled:opacity-60"
              >
                <ShoppingCart className="size-4" /> {confirmLabel}
              </button>
              <button
                type="button"
                onClick={onCheckout}
                className="rounded-xl bg-emerald-600 py-3 text-sm font-semibold text-white"
              >
                Finalizar compra
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
