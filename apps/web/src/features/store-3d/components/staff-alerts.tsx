"use client";

// Alertas do repositor na Loja 3D (specs/loja-3d-equipe.md, RF-2): rupturas e produtos perto da ruptura na prateleira.
// Tocou, o avatar vai até a prateleira do produto.
import { X } from "lucide-react";
import type { LojaProduto, LojaV1 } from "../domain/loja-v1";

export function staffAlertsOf(loja: LojaV1): LojaProduto[] {
  return Object.values(loja.products)
    .filter((product) => product.isSoldOut || product.staff?.isNearRupture)
    .sort(
      (first, second) =>
        Number(second.isSoldOut) - Number(first.isSoldOut) ||
        first.name.localeCompare(second.name, "pt-BR"),
    );
}

export function StaffAlerts({
  alerts,
  onPick,
  onClose,
}: {
  alerts: LojaProduto[];
  onPick: (product: LojaProduto) => void;
  onClose: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-black/60 p-3 sm:items-center"
      role="dialog"
      aria-label="Alertas de reposição"
    >
      <div className="flex max-h-[80dvh] w-full max-w-md flex-col rounded-2xl bg-white text-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b p-3">
          <div>
            <p className="font-semibold">Alertas de reposição</p>
            <p className="text-xs text-slate-500">
              Toque para ir até a prateleira.
            </p>
          </div>
          <button
            type="button"
            aria-label="Fechar os alertas"
            onClick={onClose}
            className="rounded-full p-1.5 hover:bg-slate-100"
          >
            <X className="size-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {alerts.length === 0 ? (
            <p className="p-6 text-center text-sm text-slate-500">
              Nenhuma ruptura nas prateleiras. 🎉
            </p>
          ) : (
            alerts.map((product) => (
              <button
                key={product.id}
                type="button"
                onClick={() => onPick(product)}
                className="flex w-full items-center gap-3 border-b px-4 py-3 text-left last:border-b-0"
              >
                <span
                  className={`size-3 shrink-0 rounded-full ${product.isSoldOut ? "bg-red-500" : "bg-amber-400"}`}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">
                    {product.name}
                  </span>
                  <span className="block text-xs text-slate-500">
                    {product.isSoldOut ? "Ruptura" : "Perto da ruptura"} ·
                    estoque {product.staff?.stock ?? 0} / mínimo{" "}
                    {product.staff?.minStock ?? 0}
                    {product.staff?.location
                      ? ` · ${product.staff.location}`
                      : ""}
                  </span>
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
