"use client";

// Carrinho da Loja 3D (specs/loja-3d.md, RF-13): o cupom no estilo da pré-visualização de cupons, com os itens que o
// cliente colocou. O carrinho é o mesmo do catálogo; "Finalizar compra" leva ao carrinho de lá.
import { Minus, Plus, X } from "lucide-react";
import { ReceiptRender } from "@/features/receipt-designer/components/receipt-render";
import type { ReceiptSaleData } from "@/features/receipt-designer/lib/types";
import { presetBlocks } from "@/features/receipt-designer/lib/presets";
import type { LojaV1 } from "../domain/loja-v1";

const BLOCKS = presetBlocks("ORCAMENTO");

export function CartReceipt({
  loja,
  items,
  onSetQuantity,
  onCheckout,
  onClose,
}: {
  loja: LojaV1;
  items: { productId: string; quantity: string }[];
  /** Nova quantidade do item (0 tira do carrinho); o total do cupom se refaz pelo carrinho. */
  onSetQuantity: (productId: string, quantity: number) => void;
  onCheckout: () => void;
  onClose: () => void;
}) {
  const known = items.flatMap((item) => {
    const product = loja.products[item.productId];
    const quantity = Number(item.quantity) || 1;
    return product
      ? [
          {
            productId: item.productId,
            name: product.name,
            quantity,
            unitPrice: product.price ?? 0,
            total: (product.price ?? 0) * quantity,
          },
        ]
      : [];
  });
  // Item colocado pela vitrine e que não está nesta loja: conta, mas o preço fica para o carrinho do catálogo.
  const otherCount = items.length - known.length;
  const total = known.reduce((sum, item) => sum + item.total, 0);
  const data: ReceiptSaleData = {
    org: { name: loja.catalog.name, logoUrl: loja.catalog.logoUrl },
    sale: { number: "LOJA 3D", date: new Date().toISOString() },
    items: known.map(({ productId: _productId, ...item }) => item),
    subtotal: total,
    discount: 0,
    total,
    payments: [],
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-black/60 p-3 sm:items-center"
      role="dialog"
      aria-label="Seu carrinho"
    >
      <div className="flex max-h-[85dvh] w-full max-w-sm flex-col rounded-2xl bg-white text-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b p-3">
          <p className="font-semibold">Seu carrinho</p>
          <button
            type="button"
            aria-label="Fechar o carrinho"
            onClick={onClose}
            className="rounded-full p-1.5 hover:bg-slate-100"
          >
            <X className="size-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto bg-slate-100 p-2">
          {items.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">
              O carrinho está vazio. Toque num produto da prateleira.
            </p>
          ) : (
            <div className="w-full bg-white px-4 py-3 shadow">
              <ReceiptRender
                blocks={BLOCKS}
                data={data}
                paper="MM80"
                className="!w-full"
                renderItemActions={(itemIndex) => {
                  const item = known[itemIndex];
                  return (
                    <span className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={
                          item.quantity > 1
                            ? `Tirar uma unidade de ${item.name}`
                            : `Tirar ${item.name} do carrinho`
                        }
                        onClick={() =>
                          onSetQuantity(item.productId, item.quantity - 1)
                        }
                        className="flex size-6 items-center justify-center rounded-full border border-red-500 text-red-600 active:bg-red-50"
                      >
                        <Minus className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Mais uma unidade de ${item.name}`}
                        onClick={() =>
                          onSetQuantity(item.productId, item.quantity + 1)
                        }
                        className="flex size-6 items-center justify-center rounded-full border border-emerald-600 text-emerald-600 active:bg-emerald-50"
                      >
                        <Plus className="size-3.5" />
                      </button>
                    </span>
                  );
                }}
              />
            </div>
          )}
          {otherCount > 0 && (
            <p className="mt-2 text-center text-xs text-slate-500">
              + {otherCount} item(ns) colocado(s) pelo catálogo.
            </p>
          )}
        </div>
        <div className="border-t p-3">
          <button
            type="button"
            disabled={items.length === 0}
            onClick={onCheckout}
            className="w-full rounded-xl bg-emerald-600 py-3 text-sm font-semibold text-white disabled:opacity-50"
          >
            Finalizar compra
          </button>
        </div>
      </div>
    </div>
  );
}
