"use client";

// Busca de produto na Loja 3D: abre a barra do cabeçalho do catálogo (cor do tema, nome da loja, sacola e "O que você
// procura?"). Tocou no produto achado, o avatar vai até a prateleira dele.
import { ArrowLeft, Handbag, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  isHexValido,
  TEMA_PADRAO_CATALOGO,
  tintaSobre,
} from "@/features/storefront/lib/cores";
import type { LojaProduto, LojaV1 } from "../domain/loja-v1";

const MAX_RESULTS = 30;

const normalize = (text: string) =>
  text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const formatPrice = (value: number) =>
  value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function StoreSearchBar({
  loja,
  cartCount,
  onPick,
  onOpenCart,
  onClose,
}: {
  loja: LojaV1;
  cartCount: number;
  onPick: (product: LojaProduto) => void;
  onOpenCart: () => void;
  onClose: () => void;
}) {
  const [term, setTerm] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  // A busca abre pelo botão de busca: o teclado já vem aberto.
  useEffect(() => inputRef.current?.focus(), []);
  const theme = isHexValido(loja.catalog.themeColor)
    ? loja.catalog.themeColor!
    : TEMA_PADRAO_CATALOGO;
  const ink = tintaSobre(theme);
  const results = useMemo(() => {
    const wanted = normalize(term.trim());
    if (wanted.length < 2) return [];
    return Object.values(loja.products)
      .filter((product) => normalize(product.name).includes(wanted))
      .slice(0, MAX_RESULTS);
  }, [loja.products, term]);

  return (
    <div
      className="fixed inset-x-0 top-0 z-40"
      role="dialog"
      aria-label="Buscar produto na loja"
    >
      <div
        className="px-4 pt-3 pb-4 shadow-lg"
        style={{ backgroundColor: theme, color: ink }}
      >
        <div className="mb-3 flex items-center gap-3">
          <button
            type="button"
            aria-label="Fechar a busca"
            onClick={onClose}
            className="-ml-1 rounded-full p-1.5"
          >
            <ArrowLeft className="size-5" />
          </button>
          {loja.catalog.logoUrl ? (
            // biome-ignore lint/performance/noImgElement: logo do catálogo, já servida pronta
            <img
              src={loja.catalog.logoUrl}
              alt=""
              className="size-8 rounded-full bg-white object-contain"
            />
          ) : (
            <span className="text-lg">{loja.catalog.name.slice(0, 2)}</span>
          )}
          <span className="min-w-0 flex-1 truncate text-lg font-bold">
            {loja.catalog.name}
          </span>
          <button
            type="button"
            aria-label="Abrir o carrinho"
            onClick={onOpenCart}
            className="relative flex size-11 items-center justify-center rounded-full bg-white shadow"
          >
            <Handbag className="size-5" style={{ color: theme }} />
            {cartCount > 0 && (
              <span className="absolute -top-1 -right-1 flex size-5 items-center justify-center rounded-full bg-blue-600 text-[10px] font-bold text-white">
                {cartCount}
              </span>
            )}
          </button>
        </div>
        <label className="flex items-center gap-3 rounded-full bg-white px-4 py-3 text-slate-900">
          <Search className="size-5 text-slate-400" />
          <input
            ref={inputRef}
            value={term}
            onChange={(event) => setTerm(event.target.value)}
            placeholder="O que você procura?"
            className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-slate-400"
          />
        </label>
      </div>
      {term.trim().length >= 2 && (
        <div className="mx-3 mt-2 max-h-[60dvh] overflow-y-auto rounded-2xl bg-white text-slate-900 shadow-xl">
          {results.length === 0 ? (
            <p className="p-4 text-center text-sm text-slate-500">
              Nenhum produto com esse nome nas prateleiras desta loja.
            </p>
          ) : (
            results.map((product) => (
              <button
                key={product.id}
                type="button"
                onClick={() => onPick(product)}
                className="flex w-full items-center gap-3 border-b px-4 py-3 text-left last:border-b-0"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">
                    {product.name}
                  </span>
                  <span className="block text-xs text-slate-500">
                    {product.isSoldOut
                      ? "Esgotado"
                      : "Toque para ir até a prateleira"}
                  </span>
                </span>
                {product.price !== null && (
                  <span className="text-sm font-semibold">
                    {formatPrice(product.price)}
                  </span>
                )}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
