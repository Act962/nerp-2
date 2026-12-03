"use client";

// Móvel em foco (specs/loja-3d-montar-loja.md, D-16): o móvel de frente, ocupando a tela, com cada espaço da prateleira
// clicável. Escolheu o produto, ele cai de cima até o lugar. Em cima, o que ele é, o modelo, o lado e a categoria do
// lado; módulos, prateleiras, pontas e cores na segunda linha. Tudo vai para o rascunho da loja.
import { Info, Search, Trash2, WandSparkles, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  FRUIT_ISLAND_KEY,
  hasGondolaShelves,
  MODEL_BY_KEY,
  modelsOf,
} from "../domain/catalogo-moveis";
import { PALETTE_ROLES, PIECES, type PieceRole } from "../domain/pecas";
import {
  DEFAULT_GONDOLA_ACCENT,
  DEFAULT_GONDOLA_COLOR,
  type DraftPiece,
  fitSlots,
  type PieceSlots,
} from "../domain/rascunho";
import { useSlotProducts } from "../hooks/use-store-builder";
import { type BuilderCategory, Stepper } from "./piece-toolbar";

type Side = "front" | "back";
type SlotRef = { level: number; position: number };

const NONE = "__none__";
const PRODUCT_COLORS = [
  "#e11d48",
  "#2563eb",
  "#16a34a",
  "#f97316",
  "#a855f7",
  "#0ea5e9",
  "#db2777",
  "#ca8a04",
  "#0d9488",
  "#7c3aed",
];
const colorOf = (id: string) =>
  PRODUCT_COLORS[
    [...id].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) % 9973, 7) %
      PRODUCT_COLORS.length
  ];
const formatPrice = (value: number) =>
  value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function DarkSelect({
  label,
  value,
  options,
  onChange,
  width = "w-40",
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  width?: string;
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
        {label}
      </span>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger
          className={cn(
            "h-8 border-white/15 bg-white/5 text-xs text-white",
            width,
          )}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent className="dark">
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function ProductFace({
  product,
  isDropping,
}: {
  product:
    | { id: string; name: string; price: number; imageUrl: string | null }
    | undefined;
  isDropping: boolean;
}) {
  if (!product)
    return <div className="h-14 w-[78%] animate-pulse rounded bg-white/10" />;
  return (
    <div
      className={cn(
        "flex w-full flex-col items-center",
        isDropping && "sb-drop",
      )}
    >
      {product.imageUrl ? (
        // biome-ignore lint/performance/noImgElement: foto do produto já servida pronta
        <img
          src={product.imageUrl}
          alt=""
          className="h-14 w-[86%] object-contain drop-shadow"
          onError={(event) => {
            event.currentTarget.style.display = "none";
          }}
        />
      ) : (
        <div
          className="flex h-14 w-[78%] items-center justify-center rounded-t-md rounded-b-sm px-1 text-center text-[9px] font-bold leading-tight text-white shadow-[inset_0_-8px_0_rgba(0,0,0,.15)]"
          style={{ backgroundColor: colorOf(product.id) }}
        >
          {product.name.slice(0, 28)}
        </div>
      )}
      <span className="mt-0.5 rounded-sm bg-white px-1 text-[9px] font-extrabold text-slate-900">
        {formatPrice(product.price)}
      </span>
    </div>
  );
}

export function PieceFocus({
  piece,
  categories,
  onChange,
  onChangeRole,
  initialSide = "front",
  initialSlot = null,
  onOpenProduct,
}: {
  piece: DraftPiece;
  categories: BuilderCategory[];
  onChange: (patch: Partial<DraftPiece>) => void;
  onChangeRole: (role: PieceRole, modelKey: string | null) => void;
  /** Lado aberto ao entrar (o que o avatar estava olhando). */
  initialSide?: Side;
  /** Espaço clicado na loja: abre já escolhido (vazio, com a lista de produtos; ocupado, com Trocar/Tirar). */
  initialSlot?: SlotRef | null;
  /** Ficha do produto (estoque, validade, foto, reposição), a mesma da Loja 3D da equipe. */
  onOpenProduct?: (productId: string) => void;
}) {
  const spec = PIECES[piece.role];
  const model = MODEL_BY_KEY.get(piece.modelKey ?? "");
  const isGondola = hasGondolaShelves(model);
  const isModular = model?.build === "gondola" || model?.build === "modular";
  const [side, setSide] = useState<Side>(initialSide);
  const initialProductId = initialSlot
    ? (piece.slots?.[initialSide]?.[initialSlot.level]?.[
        initialSlot.position
      ] ?? null)
    : null;
  const [target, setTarget] = useState<SlotRef | null>(
    initialSlot && !initialProductId ? initialSlot : null,
  );
  const [menuSlot, setMenuSlot] = useState<SlotRef | null>(
    initialSlot && initialProductId ? initialSlot : null,
  );
  // O espaço clicado na loja fica à vista (a prateleira pode ser mais larga que a tela).
  // biome-ignore lint/correctness/useExhaustiveDependencies: só ao abrir
  useEffect(() => {
    if (!initialSlot) return;
    document
      .querySelector(
        `[data-slot="${initialSide}-${initialSlot.level}-${initialSlot.position}"]`,
      )
      ?.scrollIntoView({ block: "center", inline: "center" });
  }, []);
  const [search, setSearch] = useState("");
  const [dropKey, setDropKey] = useState<string | null>(null);
  const [dragFrom, setDragFrom] = useState<SlotRef | null>(null);

  const slots = useMemo(() => fitSlots(piece.slots, piece), [piece]);
  const sideSlots = slots[side];
  const sideCategoryId =
    side === "front" ? piece.frontCategoryId : piece.backCategoryId;
  const sideCategory = categories.find(
    (category) => category.id === sideCategoryId,
  );
  const placedIds = useMemo(
    () => [
      ...new Set(
        [...slots.front, ...slots.back]
          .flat()
          .filter((id): id is string => !!id),
      ),
    ],
    [slots],
  );
  const placed = useSlotProducts(
    { categoryId: null, search: null, ids: placedIds },
    placedIds.length > 0,
  );
  const choices = useSlotProducts(
    { categoryId: sideCategoryId, search: search.trim() || null, ids: null },
    !!target || !!sideCategoryId,
  );
  const productById = useMemo(() => {
    const map = new Map<
      string,
      {
        id: string;
        name: string;
        price: number;
        imageUrl: string | null;
        stock: number;
      }
    >();
    for (const product of [...(placed.data ?? []), ...(choices.data ?? [])])
      map.set(product.id, product);
    return map;
  }, [placed.data, choices.data]);

  const filled = sideSlots.flat().filter(Boolean).length;
  const total = sideSlots.length * (sideSlots[0]?.length ?? 0);

  const writeSlots = (next: PieceSlots, drop?: SlotRef) => {
    onChange({ slots: next, slotsEdited: true });
    if (drop)
      setDropKey(`${side}-${drop.level}-${drop.position}-${Date.now()}`);
  };
  const setSlot = (ref: SlotRef, productId: string | null) => {
    const next: PieceSlots = {
      front: slots.front.map((level) => [...level]),
      back: slots.back.map((level) => [...level]),
    };
    next[side][ref.level][ref.position] = productId;
    writeSlots(next, productId ? ref : undefined);
  };
  const swap = (from: SlotRef, to: SlotRef) => {
    const next: PieceSlots = {
      front: slots.front.map((level) => [...level]),
      back: slots.back.map((level) => [...level]),
    };
    const moving = next[side][from.level][from.position];
    next[side][from.level][from.position] = next[side][to.level][to.position];
    next[side][to.level][to.position] = moving;
    writeSlots(next, to);
  };
  const fillRest = () => {
    const categoryProductIds = (choices.data ?? []).map(
      (product) => product.id,
    );
    // Ilha de hortifruti: a banca fica cheia, com as frutas da categoria repetidas pelos degraus.
    const isBanca =
      piece.modelKey === FRUIT_ISLAND_KEY && categoryProductIds.length > 0;
    const emptyCount = sideSlots.flat().filter((id) => !id).length;
    const pool = isBanca
      ? Array.from(
          { length: emptyCount },
          (_, index) => categoryProductIds[index % categoryProductIds.length],
        )
      : categoryProductIds.filter((id) => !sideSlots.flat().includes(id));
    if (!pool.length) return;
    const next: PieceSlots = {
      front: slots.front.map((level) => [...level]),
      back: slots.back.map((level) => [...level]),
    };
    let cursor = 0;
    for (
      let level = next[side].length - 1;
      level >= 0 && cursor < pool.length;
      level--
    )
      for (
        let position = 0;
        position < next[side][level].length && cursor < pool.length;
        position++
      )
        if (!next[side][level][position])
          next[side][level][position] = pool[cursor++];
    writeSlots(next);
  };

  const roleOptions = PALETTE_ROLES.filter(
    (role) => PIECES[role].hasProducts,
  ).map((role) => ({ value: role, label: PIECES[role].label }));
  const categoryOptions = [
    { value: NONE, label: "Sem categoria" },
    ...categories.map((category) => ({
      value: category.id,
      label: `${category.name} (${category.productCount})`,
    })),
  ];
  const structureColor = piece.color ?? DEFAULT_GONDOLA_COLOR;
  const railColor = piece.accent ?? DEFAULT_GONDOLA_ACCENT;
  const levelsTopDown = sideSlots.map(
    (_, index) => sideSlots.length - 1 - index,
  );

  return (
    <div className="dark absolute inset-0 z-30 flex flex-col bg-gradient-to-b from-slate-950/90 via-slate-900/85 to-slate-950/95 text-white backdrop-blur-[2px]">
      <style>{`
        @keyframes sb-drop { 0% { transform: translateY(-280px); opacity: 0 } 15% { opacity: 1 } 55% { transform: translateY(0) } 65% { transform: translateY(-14px) } 75% { transform: translateY(0) } 85% { transform: translateY(-4px) } 100% { transform: translateY(0) } }
        .sb-drop { animation: sb-drop .9s cubic-bezier(.3,0,.4,1) both }
      `}</style>

      <div className="space-y-2 border-b border-white/10 px-3 py-2.5">
        {/* Linha 1: voltar, nome e módulos. */}
        <div className="flex items-center gap-2">
          <input
            key={`${piece.draftId}-${piece.name}`}
            defaultValue={piece.name}
            aria-label="Nome do móvel"
            onBlur={(event) => {
              const name = event.target.value.trim();
              if (name && name !== piece.name) onChange({ name });
            }}
            className="min-w-0 flex-1 rounded-md bg-transparent px-1 py-1 text-base font-bold outline-none focus:bg-white/10"
          />
          {isModular && model && (
            <div className="shrink-0">
              <Stepper
                label="Módulos"
                value={Math.max(1, Math.round(piece.lengthM / model.lengthM))}
                min={1}
                max={30}
                onChange={(value) =>
                  onChange({ lengthM: value * model.lengthM })
                }
              />
            </div>
          )}
        </div>
        {/* Linha 2: o que é, modelo, lado e categoria lado a lado (duas colunas no celular). */}
        <div className="grid grid-cols-2 items-start gap-2 sm:flex sm:flex-wrap sm:items-end">
          <DarkSelect
            label="O que é"
            value={piece.role}
            options={roleOptions}
            width="w-full sm:w-40"
            onChange={(role) => onChangeRole(role as PieceRole, null)}
          />
          <DarkSelect
            label={
              spec.hasBack
                ? `Categoria ${side === "front" ? "da frente" : "do verso"}`
                : "Categoria"
            }
            value={sideCategoryId ?? NONE}
            options={categoryOptions}
            width="w-full sm:w-52"
            onChange={(value) => {
              const categoryId = value === NONE ? null : value;
              onChange(
                side === "front"
                  ? { frontCategoryId: categoryId }
                  : { backCategoryId: categoryId },
              );
            }}
          />
          {modelsOf(piece.role).length > 1 && (
            <DarkSelect
              label="Modelo"
              value={piece.modelKey ?? ""}
              options={modelsOf(piece.role).map((option) => ({
                value: option.key,
                label: option.label,
              }))}
              onChange={(modelKey) => onChangeRole(piece.role, modelKey)}
              width="w-full sm:w-48"
            />
          )}
          {spec.hasBack && (
            <div className="flex flex-col gap-0.5">
              <span className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
                Lado
              </span>
              <div className="flex h-9 w-full items-stretch overflow-hidden rounded-md border border-white/15 bg-white/5 p-0.5 sm:w-auto">
                {(["front", "back"] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => {
                      setSide(option);
                      setTarget(null);
                    }}
                    className={cn(
                      "flex h-full min-h-0 flex-1 items-center justify-center rounded px-3 py-0 text-xs leading-none font-semibold",
                      side === option
                        ? "bg-white text-slate-900"
                        : "text-slate-300",
                    )}
                  >
                    {option === "front" ? "Frente" : "Verso"}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
        {isGondola && model && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <Stepper
              label="Prateleiras"
              value={piece.shelves ?? 5}
              min={1}
              max={5}
              onChange={(shelves) => onChange({ shelves })}
            />
            <div className="flex items-center gap-2 text-[11px] text-slate-400">
              <label className="flex items-center gap-1">
                Estrutura
                <input
                  type="color"
                  value={structureColor}
                  onChange={(event) => onChange({ color: event.target.value })}
                  className="size-6 cursor-pointer rounded border-0 bg-transparent p-0"
                />
              </label>
              <label className="flex items-center gap-1">
                Régua
                <input
                  type="color"
                  value={railColor}
                  onChange={(event) => onChange({ accent: event.target.value })}
                  className="size-6 cursor-pointer rounded border-0 bg-transparent p-0"
                />
              </label>
            </div>
          </div>
        )}
      </div>

      <div
        className={cn(
          // Embaixo, folga para o contador de espaços não tapar a última prateleira.
          "relative min-h-0 flex-1 overflow-auto px-3 pt-6 pb-32 sm:pb-6",
          // Lista de produtos aberta: folga para o espaço escolhido não ficar atrás dela (embaixo no celular, à direita na tela grande).
          target && "pb-[58vh] sm:pr-[22rem] sm:pb-6",
        )}
      >
        <div className="mx-auto w-max min-w-full max-w-none">
          <div className="mx-auto w-max">
            <div
              className="flex h-9 items-center justify-center rounded-t-lg text-sm font-extrabold tracking-[0.2em]"
              style={{ backgroundColor: railColor }}
            >
              {(sideCategory?.name ?? piece.name).toUpperCase()}
            </div>
            <div
              className="relative px-2 pb-4"
              style={{
                borderLeft: `10px solid ${structureColor}`,
                borderRight: `10px solid ${structureColor}`,
                backgroundColor: "#262a35",
                backgroundImage:
                  "radial-gradient(rgba(0,0,0,.45) 1.4px, transparent 1.6px)",
                backgroundSize: "14px 14px",
              }}
            >
              {levelsTopDown.map((level) => (
                <div key={level} className="relative pt-3">
                  <div className="flex gap-1.5">
                    {sideSlots[level].map((productId, position) => {
                      const ref = { level, position };
                      const isTarget =
                        target?.level === level && target.position === position;
                      const isMenu =
                        menuSlot?.level === level &&
                        menuSlot.position === position;
                      const key = `${side}-${level}-${position}`;
                      return (
                        <div
                          key={key}
                          data-slot={key}
                          role="button"
                          tabIndex={0}
                          draggable={!!productId}
                          onDragStart={() => setDragFrom(ref)}
                          onDragOver={(event) => event.preventDefault()}
                          onDrop={() => {
                            if (dragFrom) swap(dragFrom, ref);
                            setDragFrom(null);
                          }}
                          onClick={() => {
                            if (productId) {
                              setMenuSlot(isMenu ? null : ref);
                              setTarget(null);
                            } else {
                              setTarget(ref);
                              setMenuSlot(null);
                            }
                          }}
                          onKeyDown={(event) => {
                            if (event.key === "Enter")
                              (event.currentTarget as HTMLElement).click();
                          }}
                          className={cn(
                            "relative flex h-[68px] w-[56px] shrink-0 items-end justify-center rounded-md sm:h-[86px] sm:w-[72px]",
                            !productId &&
                              "cursor-pointer border-2 border-dashed border-slate-500/60 hover:border-blue-400 hover:bg-blue-500/10",
                            isTarget &&
                              "border-yellow-400 bg-yellow-400/15 shadow-[0_0_0_3px_rgba(250,204,21,.25)]",
                            productId && "cursor-grab",
                            // Produto escolhido (clicado aqui ou na gôndola 3D): moldura amarela, para achar na hora.
                            isMenu &&
                              productId &&
                              "z-10 scale-110 rounded-lg ring-4 ring-yellow-400 ring-offset-2 ring-offset-slate-900 transition-transform",
                          )}
                        >
                          {productId ? (
                            <ProductFace
                              key={
                                dropKey?.startsWith(`${key}-`) ? dropKey : key
                              }
                              product={productById.get(productId)}
                              isDropping={!!dropKey?.startsWith(`${key}-`)}
                            />
                          ) : (
                            <span className="mb-5 text-xl text-slate-400 sm:mb-7 sm:text-2xl">
                              +
                            </span>
                          )}
                          {isMenu && productId && (
                            <div className="absolute -top-2 left-1/2 z-10 flex -translate-x-1/2 -translate-y-full gap-1 rounded-lg border border-white/15 bg-slate-900 p-1 text-[11px] shadow-xl">
                              <button
                                type="button"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  setTarget(ref);
                                  setMenuSlot(null);
                                }}
                                className="rounded px-2 py-1 hover:bg-white/10"
                              >
                                Trocar
                              </button>
                              <button
                                type="button"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  setSlot(ref, null);
                                  setMenuSlot(null);
                                }}
                                className="flex items-center gap-1 rounded px-2 py-1 text-red-300 hover:bg-white/10"
                              >
                                <Trash2 className="size-3" /> Tirar
                              </button>
                              {onOpenProduct && (
                                <button
                                  type="button"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    onOpenProduct(productId);
                                  }}
                                  className="flex items-center gap-1 rounded bg-emerald-600 px-2 py-1 font-semibold text-white hover:bg-emerald-500"
                                >
                                  <Info className="size-3" /> Detalhes
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-1 h-2 rounded-sm bg-gradient-to-b from-slate-200 to-slate-400" />
                  <div
                    className="h-1.5"
                    style={{ backgroundColor: railColor }}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="pointer-events-none absolute right-3 bottom-3 left-3 rounded-xl border border-white/10 bg-slate-900/95 px-3 py-2 text-xs sm:right-auto">
        <span className="text-slate-400">Espaços preenchidos</span>
        <b className="block text-base sm:text-lg">
          {filled} de {total}
        </b>
        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/10 sm:w-44">
          <div
            className="h-full bg-emerald-500"
            style={{ width: `${total ? (filled / total) * 100 : 0}%` }}
          />
        </div>
        {sideCategoryId && filled < total && (
          <button
            type="button"
            onClick={fillRest}
            className="pointer-events-auto mt-2 flex items-center gap-1.5 rounded-lg bg-blue-600 px-2.5 py-1.5 text-xs font-semibold"
          >
            <WandSparkles className="size-3.5" /> Preencher o resto pela
            categoria
          </button>
        )}
      </div>

      {target && (
        <div className="absolute inset-x-2 bottom-2 z-20 max-h-[55%] overflow-hidden rounded-2xl border border-white/10 bg-slate-900/98 shadow-2xl sm:inset-x-auto sm:right-3 sm:bottom-3 sm:w-80">
          <div className="flex items-center justify-between px-3 pt-3">
            <b className="text-sm">
              Prateleira {target.level + 1}, espaço {target.position + 1}
            </b>
            <button
              type="button"
              aria-label="Fechar"
              onClick={() => setTarget(null)}
              className="rounded p-1 hover:bg-white/10"
            >
              <X className="size-4" />
            </button>
          </div>
          <label className="mx-3 my-2 flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5">
            <Search className="size-3.5 text-slate-400" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={
                sideCategory
                  ? `Buscar em ${sideCategory.name}…`
                  : "Buscar produto…"
              }
              className="min-w-0 flex-1 bg-transparent text-xs outline-none placeholder:text-slate-500"
            />
          </label>
          <div className="max-h-72 overflow-y-auto px-2 pb-2">
            {(choices.data ?? []).length === 0 ? (
              <p className="p-3 text-center text-xs text-slate-400">
                {choices.isFetching
                  ? "Buscando…"
                  : "Nenhum produto. Escolha a categoria ou busque pelo nome."}
              </p>
            ) : (
              (choices.data ?? []).map((product) => {
                const isPlaced = sideSlots.flat().includes(product.id);
                return (
                  <button
                    key={product.id}
                    type="button"
                    onClick={() => {
                      setSlot(target, product.id);
                      setTarget(null);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-white/10"
                  >
                    <span
                      className="h-8 w-6 shrink-0 rounded"
                      style={{ backgroundColor: colorOf(product.id) }}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-medium">
                        {product.name}
                      </span>
                      <span
                        className={cn(
                          "block text-[11px]",
                          product.stock <= 0
                            ? "text-red-300"
                            : "text-slate-400",
                        )}
                      >
                        {formatPrice(product.price)} ·{" "}
                        {product.stock <= 0
                          ? "sem estoque"
                          : `estoque ${product.stock}`}
                        {isPlaced ? " · já está neste lado" : ""}
                      </span>
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
