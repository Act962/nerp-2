"use client";

// "Montar loja" em 3D (specs/loja-3d-montar-loja.md, D-11 a D-14): a loja vista de cima ou em perspectiva, com móveis
// reais do catálogo. Tudo o que se mexe fica num rascunho (guardado no aparelho para não se perder) e só vale para a
// Loja 3D e para o planograma depois de "Salvar alterações e publicar".
import { useIsMutating } from "@tanstack/react-query";
import {
  ArrowLeft,
  Box,
  Camera,
  Eye,
  Footprints,
  LayoutTemplate,
  MoreHorizontal,
  Map as MapIcon,
  Ruler,
  Undo2,
  Upload,
  WandSparkles,
} from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import type { AvatarLook } from "@/features/station/lib/avatar-look";
import { NeonJoystick } from "@/features/store-3d/components/neon-joystick";
import { readVisitorLook } from "@/features/store-3d/lib/store-preferences";
import { cn } from "@/lib/utils";
import {
  defaultModelOf,
  hasGondolaShelves,
  MODEL_BY_KEY,
  modelsOf,
} from "../domain/catalogo-moveis";
import {
  centerOf,
  createsOverlap,
  freeSpotFor,
  overlapPairs,
  rotateAround,
} from "../domain/colisao";
import {
  PALETTE_ROLES,
  PIECES,
  type PieceRole,
  STORE_SIZES_M,
} from "../domain/pecas";
import {
  DEFAULT_BLOCK_HEIGHT_M,
  DEFAULT_GONDOLA_ACCENT,
  DEFAULT_GONDOLA_COLOR,
  DEFAULT_SHELVES,
  type DraftPiece,
  endCapPiecesFor,
  newDraftId,
  newPiece,
  STANDARD_STORE,
  splitEndCaps,
  standardStorePieces,
} from "../domain/rascunho";
import type {
  EditorView,
  ShelfFocus,
  SlotRef,
  WalkCamera,
} from "../engine/store-editor-engine";
import {
  useFillStore,
  usePublishStore,
  useSetStoreSize,
  useSlotProducts,
  useStoreBuilder,
} from "../hooks/use-store-builder";
import { StaffProductSheet } from "@/features/store-3d/components/staff-product-sheet";
import { useStaffProduct } from "@/features/store-3d/hooks/use-store-3d-staff";
import { PieceFocus } from "./piece-focus";
import {
  type BuilderCategory,
  PieceActions,
  PieceNameTag,
} from "./piece-toolbar";
import type { StoreEditorApi } from "./store-editor-canvas";

/** Ângulos da câmera na vista "andar", na ordem em que o botão alterna. */
const WALK_CAMERAS: { key: WalkCamera; label: string; hint: string }[] = [
  { key: "behind", label: "Atrás", hint: "Atrás do avatar" },
  { key: "close", label: "Perto", hint: "Por cima do ombro" },
  { key: "high", label: "De cima", hint: "De cima, com a loja em volta" },
  { key: "avatar", label: "Olhos", hint: "Pelos olhos do avatar" },
];

const VIEW_OPTIONS: { key: EditorView; label: string; icon: typeof Eye }[] = [
  { key: "3d", label: "3D", icon: Eye },
  { key: "planta", label: "Planta", icon: MapIcon },
  { key: "andar", label: "Andar", icon: Footprints },
];

const StoreEditorCanvas = dynamic(() => import("./store-editor-canvas"), {
  ssr: false,
  loading: () => (
    <div className="flex size-full items-center justify-center">
      <Spinner />
    </div>
  ),
});

interface Draft {
  baseUpdatedAt: string;
  pieces: DraftPiece[];
  deletedIds: string[];
  isDirty: boolean;
}

const draftKeyOf = (floorPlanId: string) =>
  `store-builder-draft:${floorPlanId}`;

function readSavedDraft(floorPlanId: string): Draft | null {
  try {
    const raw = localStorage.getItem(draftKeyOf(floorPlanId));
    if (!raw) return null;
    const saved = JSON.parse(raw) as Draft;
    // Rascunho guardado por uma versão anterior da tela: completa os campos que vieram depois (publicar exige todos).
    return {
      ...saved,
      deletedIds: saved.deletedIds ?? [],
      pieces: saved.pieces.map((piece) => ({
        ...piece,
        slots: piece.slots ?? null,
        slotsEdited: piece.slotsEdited ?? false,
        productCount: piece.productCount ?? 0,
        heightM: piece.heightM ?? null,
        groupId: piece.groupId ?? null,
      })),
    };
  } catch {
    return null;
  }
}

function SizeForm({
  current,
  isSaving,
  onSubmit,
}: {
  current: { widthM: number; heightM: number } | null;
  isSaving: boolean;
  onSubmit: (widthM: number, heightM: number) => void;
}) {
  const [width, setWidth] = useState(
    String(current?.widthM ?? STANDARD_STORE.widthM),
  );
  const [height, setHeight] = useState(
    String(current?.heightM ?? STANDARD_STORE.heightM),
  );
  const parsedWidth = Number(width.replace(",", "."));
  const parsedHeight = Number(height.replace(",", "."));
  const isValid =
    parsedWidth >= 5 &&
    parsedWidth <= 300 &&
    parsedHeight >= 5 &&
    parsedHeight <= 300;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        {[{ label: "Padrão", ...STANDARD_STORE }, ...STORE_SIZES_M]
          .slice(0, 3)
          .map((size) => (
            <button
              key={size.label}
              type="button"
              onClick={() => {
                setWidth(String(size.widthM));
                setHeight(String(size.heightM));
              }}
              className={cn(
                "rounded-xl border p-3 text-left transition-colors",
                parsedWidth === size.widthM && parsedHeight === size.heightM
                  ? "border-primary bg-primary/5"
                  : "hover:bg-muted",
              )}
            >
              <p className="text-sm font-semibold">{size.label}</p>
              <p className="text-xs text-muted-foreground">
                {size.widthM} × {size.heightM} m
              </p>
            </button>
          ))}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label
          htmlFor="store-width"
          className="space-y-1 text-xs text-muted-foreground"
        >
          Largura (m)
          <Input
            id="store-width"
            inputMode="decimal"
            value={width}
            onChange={(event) => setWidth(event.target.value)}
          />
        </label>
        <label
          htmlFor="store-depth"
          className="space-y-1 text-xs text-muted-foreground"
        >
          Fundo (m)
          <Input
            id="store-depth"
            inputMode="decimal"
            value={height}
            onChange={(event) => setHeight(event.target.value)}
          />
        </label>
      </div>
      <Button
        className="w-full"
        disabled={!isValid || isSaving}
        onClick={() => onSubmit(parsedWidth, parsedHeight)}
      >
        {isSaving ? "Salvando…" : "Salvar tamanho"}
      </Button>
    </div>
  );
}

function Palette({
  onAdd,
}: {
  onAdd: (role: PieceRole, modelKey?: string) => void;
}) {
  const [openRole, setOpenRole] = useState<PieceRole | null>(null);
  return (
    <div className="flex max-w-full gap-1.5 overflow-x-auto rounded-2xl border bg-background/95 p-1.5 shadow-lg backdrop-blur [scrollbar-width:none]">
      {PALETTE_ROLES.map((role) => {
        const models = modelsOf(role);
        const chip = (
          <span
            className="h-3 w-5 shrink-0 rounded-sm"
            style={{ backgroundColor: PIECES[role].color }}
          />
        );
        if (models.length <= 1)
          return (
            <button
              key={role}
              type="button"
              onClick={() => onAdd(role)}
              className="flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium hover:bg-muted"
            >
              {chip}
              {PIECES[role].short}
            </button>
          );
        return (
          <Popover
            key={role}
            open={openRole === role}
            onOpenChange={(isOpen) => setOpenRole(isOpen ? role : null)}
          >
            <PopoverTrigger asChild>
              <button
                type="button"
                className="flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium hover:bg-muted"
              >
                {chip}
                {PIECES[role].short}
              </button>
            </PopoverTrigger>
            <PopoverContent side="top" className="w-64 p-1">
              <p className="px-2 py-1.5 text-xs text-muted-foreground">
                Escolha o modelo
              </p>
              {models.map((model) => (
                <button
                  key={model.key}
                  type="button"
                  onClick={() => {
                    setOpenRole(null);
                    onAdd(role, model.key);
                  }}
                  className="flex w-full flex-col rounded-lg px-2 py-1.5 text-left hover:bg-muted"
                >
                  <span className="text-sm">{model.label}</span>
                  <span className="text-[11px] text-muted-foreground">
                    {model.build === "static" || model.build === "drawn"
                      ? `${model.lengthM.toLocaleString("pt-BR")} m`
                      : "por módulo de 1 m"}{" "}
                    · {model.author}
                  </span>
                </button>
              ))}
            </PopoverContent>
          </Popover>
        );
      })}
    </div>
  );
}

/** Campos que mudam o lugar ou o tamanho do móvel no chão (os que podem fazer um móvel entrar em outro). */
const GEOMETRY_KEYS = new Set<keyof DraftPiece>([
  "centerX",
  "centerY",
  "rotation",
  "lengthM",
  "depthM",
]);

/** Quantos passos o "Desfazer" guarda. */
const UNDO_LIMIT = 50;

export function StoreBuilder({ storeId }: { storeId: string }) {
  const { data, isPending, error } = useStoreBuilder(storeId);
  const setSize = useSetStoreSize();
  const publish = usePublishStore();
  const fillStore = useFillStore();
  const pendingWrites = useIsMutating();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  /** Outros móveis escolhidos com Shift+clique: andam juntos e podem virar um grupo. */
  const [extraIds, setExtraIds] = useState<string[]>([]);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [view, setView] = useState<EditorView>("3d");
  const [walkCamera, setWalkCamera] = useState<WalkCamera>("behind");
  const [shelfFocus, setShelfFocus] = useState<ShelfFocus | null>(null);
  const [focusSide, setFocusSide] = useState<"front" | "back">("front");
  const [focusSlot, setFocusSlot] = useState<SlotRef | null>(null);
  // Ficha do produto (a mesma da Loja 3D da equipe): o repositor confere estoque, validade e troca a foto. Busca só o
  // produto clicado.
  const [sheetProductId, setSheetProductId] = useState<string | null>(null);
  const sheetProduct = useStaffProduct(storeId, sheetProductId);
  const [look, setLook] = useState<AvatarLook | null>(null);
  const [isSizeOpen, setIsSizeOpen] = useState(false);
  const pendingTemplate = useRef(false);
  const engineApi = useRef<StoreEditorApi | null>(null);
  const isWalking = view === "andar";

  // O avatar de quem monta a loja: o mesmo visual do visitante da Loja 3D, guardado só no aparelho.
  useEffect(() => {
    setLook(readVisitorLook(`montar:${storeId}`));
  }, [storeId]);

  const floorPlan = data?.floorPlan ?? null;
  const facade = data?.facade ?? null;
  const categories: BuilderCategory[] = data?.categories ?? [];

  // Rascunho nasce da versão publicada (ou volta do aparelho, se a versão for a mesma).
  // biome-ignore lint/correctness/useExhaustiveDependencies: o rascunho só recomeça quando a versão publicada muda
  useEffect(() => {
    if (!data?.floorPlan) return;
    clearHistory();
    const base = data.floorPlan.updatedAt;
    // Gôndola publicada com as pontas antigas (desenhadas junto): as pontas viram móveis próprios no rascunho.
    const split = splitEndCaps(
      data.pieces.map((piece) => ({ ...piece, draftId: piece.id })),
    );
    const published = split.pieces;
    if (pendingTemplate.current) {
      pendingTemplate.current = false;
      setDraft({
        baseUpdatedAt: base,
        pieces: [...published, ...standardStorePieces()],
        deletedIds: [],
        isDirty: true,
      });
      return;
    }
    const saved = readSavedDraft(data.floorPlan.id);
    if (saved?.isDirty && saved.baseUpdatedAt === base) {
      // Peça publicada que o rascunho guardado não conhece (ex.: paredes, que passaram a ser editáveis) entra junto.
      const known = new Set([
        ...saved.pieces.map((piece) => piece.id),
        ...saved.deletedIds,
      ]);
      setDraft({
        ...saved,
        pieces: [
          ...saved.pieces,
          ...published.filter((piece) => !known.has(piece.id)),
        ],
      });
      toast.info(
        "Rascunho recuperado: as alterações que você não publicou voltaram.",
      );
      return;
    }
    setDraft({
      baseUpdatedAt: base,
      pieces: published,
      deletedIds: [],
      isDirty: split.changed,
    });
    if (split.changed)
      toast.info(
        "As pontas das gôndolas agora são móveis próprios. Publique para gravar.",
      );
  }, [data?.floorPlan?.id, data?.floorPlan?.updatedAt]);

  useEffect(() => {
    if (!floorPlan || !draft) return;
    try {
      if (draft.isDirty)
        localStorage.setItem(draftKeyOf(floorPlan.id), JSON.stringify(draft));
      else localStorage.removeItem(draftKeyOf(floorPlan.id));
    } catch {
      // Sem armazenamento (aba anônima): o rascunho vale só enquanto a tela estiver aberta.
    }
  }, [draft, floorPlan]);

  const isDirty = draft?.isDirty ?? false;
  useEffect(() => {
    if (!isDirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isDirty]);

  // Desfazer: cada alteração guarda o rascunho de antes (até UNDO_LIMIT passos). Publicar, descartar ou recarregar a
  // planta zera a pilha.
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const historyRef = useRef<Draft[]>([]);
  const [undoCount, setUndoCount] = useState(0);
  const clearHistory = useCallback(() => {
    historyRef.current = [];
    setUndoCount(0);
  }, []);
  const editPieces = useCallback((change: (draft: Draft) => Partial<Draft>) => {
    const current = draftRef.current;
    if (!current) return;
    historyRef.current = [
      ...historyRef.current.slice(-(UNDO_LIMIT - 1)),
      current,
    ];
    const next = { ...current, ...change(current), isDirty: true };
    draftRef.current = next;
    setUndoCount(historyRef.current.length);
    setDraft(next);
  }, []);
  const undo = useCallback(() => {
    const previous = historyRef.current.pop();
    if (!previous) return;
    draftRef.current = previous;
    setUndoCount(historyRef.current.length);
    setDraft(previous);
    // O móvel escolhido pode ter sido criado no passo desfeito.
    setSelectedId((selectedId) =>
      previous.pieces.some((piece) => piece.draftId === selectedId)
        ? selectedId
        : null,
    );
  }, []);
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.shiftKey) return;
      if (event.key.toLowerCase() !== "z") return;
      const target = event.target as HTMLElement | null;
      // Dentro de um campo, o Ctrl+Z é do texto.
      if (target?.closest("input, textarea, select, [contenteditable=true]"))
        return;
      event.preventDefault();
      undo();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [undo]);

  const updatePiece = useCallback(
    (draftId: string, patch: Partial<DraftPiece>) => {
      // Alteração que não muda nada (o motor reenvia a posição ao soltar) não vira passo do "Desfazer".
      const target = draftRef.current?.pieces.find(
        (piece) => piece.draftId === draftId,
      );
      const keys = Object.keys(patch) as (keyof DraftPiece)[];
      if (!target || keys.every((key) => target[key] === patch[key])) return;
      // Mudança de medida, giro ou lugar que faria o móvel entrar em outro não vale.
      if (keys.some((key) => GEOMETRY_KEYS.has(key))) {
        const all = draftRef.current?.pieces ?? [];
        if (
          createsOverlap(
            [{ ...target, ...patch }],
            all,
            overlapPairs([target], all),
          )
        ) {
          toast.error("Não cabe: o móvel entraria em outro.");
          return;
        }
      }
      editPieces((current) => ({
        pieces: current.pieces.map((piece) =>
          piece.draftId === draftId ? { ...piece, ...patch } : piece,
        ),
      }));
    },
    [editPieces],
  );

  /** Vários móveis arrastados ou girados juntos: um passo só no rascunho. */
  const changePieces = useCallback(
    (
      changes: {
        draftId: string;
        centerX: number;
        centerY: number;
        rotation: number;
      }[],
    ) => {
      const changeById = new Map(
        changes.map(({ draftId, ...change }) => [draftId, change]),
      );
      editPieces((current) => ({
        pieces: current.pieces.map((piece) => {
          const change = changeById.get(piece.draftId);
          return change ? { ...piece, ...change } : piece;
        }),
      }));
    },
    [editPieces],
  );

  /** O móvel e os que andam com ele: os escolhidos com Shift e os do mesmo grupo. */
  const setOf = (piece: DraftPiece): DraftPiece[] => {
    const all = draftRef.current?.pieces ?? [];
    const chosen = new Set([piece.draftId]);
    if (piece.draftId === selectedId) for (const id of extraIds) chosen.add(id);
    const groups = new Set(
      all
        .filter((item) => chosen.has(item.draftId) && item.groupId)
        .map((item) => item.groupId),
    );
    return all.filter(
      (item) =>
        item.role !== "ENTRADA" &&
        (chosen.has(item.draftId) ||
          (item.groupId !== null && groups.has(item.groupId))),
    );
  };

  /** Gira 90° o móvel, ou o conjunto inteiro em torno do meio dele; não gira se for bater em outro móvel. */
  const rotatePiece = (piece: DraftPiece) => {
    const all = draftRef.current?.pieces ?? [];
    const moving = setOf(piece);
    const rotated = rotateAround(moving, centerOf(moving), 90);
    if (createsOverlap(rotated, all, overlapPairs(moving, all))) {
      toast.error("Sem espaço para girar: encostaria em outro móvel.");
      return;
    }
    changePieces(rotated);
  };

  /** Junta num grupo os móveis escolhidos (e os grupos de que eles já faziam parte). */
  const groupSelected = () => {
    if (!selectedId || extraIds.length === 0) return;
    const chosen = new Set([selectedId, ...extraIds]);
    const groupId = newDraftId();
    editPieces((current) => {
      const oldGroups = new Set(
        current.pieces
          .filter((piece) => chosen.has(piece.draftId) && piece.groupId)
          .map((piece) => piece.groupId),
      );
      return {
        pieces: current.pieces.map((piece) =>
          chosen.has(piece.draftId) ||
          (piece.groupId && oldGroups.has(piece.groupId))
            ? { ...piece, groupId }
            : piece,
        ),
      };
    });
    setExtraIds([]);
    toast.success("Móveis agrupados: arraste um e todos vão juntos.");
  };

  const ungroup = (groupId: string) =>
    editPieces((current) => ({
      pieces: current.pieces.map((piece) =>
        piece.groupId === groupId ? { ...piece, groupId: null } : piece,
      ),
    }));

  const changeRole = (
    piece: DraftPiece,
    role: PieceRole,
    modelKey: string | null,
  ) => {
    const model =
      (modelKey && MODEL_BY_KEY.get(modelKey)) || defaultModelOf(role);
    const spec = PIECES[role];
    const isModular = model?.build === "gondola" || model?.build === "modular";
    const previousModel = MODEL_BY_KEY.get(piece.modelKey ?? "");
    const modules =
      previousModel && previousModel.build !== "static"
        ? Math.max(1, Math.round(piece.lengthM / previousModel.lengthM))
        : 3;
    updatePiece(piece.draftId, {
      role,
      modelKey: model?.key ?? null,
      lengthM: model
        ? isModular
          ? modules * model.lengthM
          : model.lengthM
        : spec.defaultLengthM,
      depthM: model?.depthM ?? spec.depthM,
      shelves: hasGondolaShelves(model)
        ? (piece.shelves ?? DEFAULT_SHELVES)
        : null,
      color: hasGondolaShelves(model)
        ? (piece.color ?? DEFAULT_GONDOLA_COLOR)
        : role === "BLOCO"
          ? piece.color
          : null,
      accent: hasGondolaShelves(model)
        ? (piece.accent ?? DEFAULT_GONDOLA_ACCENT)
        : null,
      heightM:
        role === "BLOCO" ? (piece.heightM ?? DEFAULT_BLOCK_HEIGHT_M) : null,
      endCaps: false,
      frontCategoryId: spec.hasProducts ? piece.frontCategoryId : null,
      backCategoryId: spec.hasBack ? piece.backCategoryId : null,
    });
  };

  const addPiece = (role: PieceRole, modelKey?: string) => {
    if (!floorPlan || !draft) return;
    const center = engineApi.current?.viewCenter() ?? {
      x: floorPlan.widthM / 2,
      y: floorPlan.heightM / 2,
    };
    const sameRole = draft.pieces.filter((piece) => piece.role === role).length;
    const created = newPiece(role, {
      modelKey,
      name: `${PIECES[role].short} ${String(sameRole + 1).padStart(2, "0")}`,
      centerX: center.x,
      centerY: center.y,
    });
    // Nasce no lugar livre mais perto do meio da tela, sem entrar em outro móvel.
    const [piece] = freeSpotFor([created], draft.pieces, floorPlan) ?? [];
    if (!piece) {
      toast.error("Não há espaço livre na loja para mais um móvel.");
      return;
    }
    editPieces((current) => ({ pieces: [...current.pieces, piece] }));
    setExtraIds([]);
    setSelectedId(piece.draftId);
  };

  /** As duas pontas da gôndola como móveis próprios, encostadas nela; a primeira já fica escolhida. */
  const addEndCaps = (gondola: DraftPiece) => {
    const caps = endCapPiecesFor(gondola);
    editPieces((current) => ({ pieces: [...current.pieces, ...caps] }));
    setSelectedId(caps[0].draftId);
  };

  /** Duplica o móvel, ou o conjunto inteiro (seleção com Shift ou grupo), no lugar livre mais perto. */
  const duplicatePiece = (piece: DraftPiece) => {
    if (!floorPlan || !draft) return;
    const originals = setOf(piece);
    const isSet = originals.length > 1;
    const groupId = isSet ? newDraftId() : null;
    const copies: DraftPiece[] = originals.map((original) => ({
      ...original,
      id: null,
      draftId: newDraftId(),
      name: `${original.name} (cópia)`.slice(0, 60),
      // Começa a procura logo abaixo do original.
      centerY: original.centerY + (isSet ? 0 : original.depthM + 0.25),
      groupId,
      productCount: 0,
      // A cópia leva os produtos da original espaço a espaço.
      slotsEdited: !!original.slots,
    }));
    const placed = freeSpotFor(copies, draft.pieces, floorPlan);
    if (!placed) {
      toast.error("Não há espaço livre na loja para a cópia.");
      return;
    }
    editPieces((current) => ({ pieces: [...current.pieces, ...placed] }));
    const main =
      placed[originals.findIndex((item) => item.draftId === piece.draftId)] ??
      placed[0];
    setExtraIds([]);
    setSelectedId(main.draftId);
  };

  const removePiece = (piece: DraftPiece) => {
    if (
      piece.productCount > 0 &&
      !window.confirm(
        `Tirar "${piece.name}"? Os ${piece.productCount} produtos dela saem das prateleiras quando você publicar.`,
      )
    )
      return;
    editPieces((current) => ({
      pieces: current.pieces.filter((item) => item.draftId !== piece.draftId),
      deletedIds: piece.id
        ? [...current.deletedIds, piece.id]
        : current.deletedIds,
    }));
    setSelectedId(null);
  };

  const discard = () => {
    if (
      !data?.floorPlan ||
      !window.confirm("Descartar as alterações que você ainda não publicou?")
    )
      return;
    setDraft({
      baseUpdatedAt: data.floorPlan.updatedAt,
      pieces: data.pieces.map((piece) => ({ ...piece, draftId: piece.id })),
      deletedIds: [],
      isDirty: false,
    });
    clearHistory();
    setSelectedId(null);
  };

  const publishDraft = () => {
    if (!floorPlan || !draft) return;
    publish.mutate(
      {
        floorPlanId: floorPlan.id,
        baseUpdatedAt: draft.baseUpdatedAt,
        pieces: draft.pieces.map(
          ({ productCount: _productCount, ...piece }) => ({
            ...piece,
            // Móvel vindo de um rascunho antigo pode não ter estes campos; o servidor exige os dois.
            slots: piece.slots ?? null,
            slotsEdited: piece.slotsEdited ?? false,
            heightM: piece.heightM ?? null,
            groupId: piece.groupId ?? null,
          }),
        ),
        deletedIds: draft.deletedIds,
      },
      {
        onSuccess: (result) => {
          try {
            localStorage.removeItem(draftKeyOf(floorPlan.id));
          } catch {
            // nada a limpar
          }
          setSelectedId(null);
          toast.success(
            result.montadas
              ? `Loja publicada. ${result.montadas} móvel(is) com produtos novos nas prateleiras.`
              : "Loja publicada.",
          );
        },
        onError: (mutationError) => toast.error(mutationError.message),
      },
    );
  };

  const createStandard = () => {
    pendingTemplate.current = true;
    setSize.mutate(
      { storeId, ...STANDARD_STORE },
      {
        onError: (mutationError) => {
          pendingTemplate.current = false;
          toast.error(mutationError.message);
        },
      },
    );
  };

  const applyTemplate = () => {
    if (!floorPlan) return;
    const isStandardSize =
      floorPlan.widthM === STANDARD_STORE.widthM &&
      floorPlan.heightM === STANDARD_STORE.heightM;
    if (!isStandardSize) {
      pendingTemplate.current = true;
      setSize.mutate({ storeId, ...STANDARD_STORE });
      return;
    }
    editPieces((current) => ({
      pieces: [...current.pieces, ...standardStorePieces()],
    }));
  };

  // Produtos de todos os espaços escolhidos, para o 3D desenhar nas prateleiras.
  const slotProductIds = useMemo(() => {
    const ids = new Set<string>();
    for (const piece of draft?.pieces ?? [])
      for (const rows of [piece.slots?.front, piece.slots?.back])
        for (const row of rows ?? [])
          for (const productId of row) if (productId) ids.add(productId);
    return [...ids].sort();
  }, [draft?.pieces]);
  const slotProducts = useSlotProducts(
    { categoryId: null, search: null, ids: slotProductIds },
    slotProductIds.length > 0,
  );
  const sceneProducts = useMemo(
    () => slotProducts.data ?? [],
    [slotProducts.data],
  );
  if (isPending)
    return (
      <div className="flex h-dvh items-center justify-center">
        <Spinner />
      </div>
    );
  if (error || !data)
    return (
      <p className="p-6 text-sm text-muted-foreground">
        {error?.message ?? "Loja não encontrada."}
      </p>
    );

  if (!floorPlan)
    return (
      <div className="mx-auto min-h-dvh w-full max-w-3xl space-y-6 overflow-y-auto p-4 sm:p-8">
        <div className="flex items-center gap-2">
          <Button asChild variant="ghost" size="icon">
            <Link href={`/lojas/${storeId}`} aria-label="Voltar para a loja">
              <ArrowLeft className="size-4" />
            </Link>
          </Button>
          <div>
            <h1 className="text-xl font-semibold">Montar {data.store.name}</h1>
            <p className="text-sm text-muted-foreground">
              Comece por uma loja pronta e ajuste do seu jeito.
            </p>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <button
            type="button"
            disabled={setSize.isPending}
            onClick={createStandard}
            className="space-y-2 rounded-2xl border-2 border-primary bg-primary/5 p-5 text-left transition-colors hover:bg-primary/10 disabled:opacity-60"
          >
            <LayoutTemplate className="size-6 text-primary" />
            <p className="font-semibold">Loja padrão de varejo</p>
            <p className="text-sm text-muted-foreground">
              10 m × 30 m, já com gôndolas de parede e duplas, geladeiras,
              balcões de atendimento, freezers, ilha e caixas. Você move, troca
              e apaga o que quiser.
            </p>
            <p className="text-sm font-semibold text-primary">
              {setSize.isPending ? "Criando…" : "Criar loja padrão →"}
            </p>
          </button>
          <div className="space-y-3 rounded-2xl border p-5">
            <Ruler className="size-6 text-muted-foreground" />
            <p className="font-semibold">Do meu tamanho, vazia</p>
            <SizeForm
              current={null}
              isSaving={setSize.isPending}
              onSubmit={(widthM, heightM) =>
                setSize.mutate(
                  { storeId, widthM, heightM },
                  {
                    onError: (mutationError) =>
                      toast.error(mutationError.message),
                  },
                )
              }
            />
          </div>
        </div>
      </div>
    );

  const pieces = draft?.pieces ?? [];
  const selected = pieces.find((piece) => piece.draftId === selectedId) ?? null;
  const focused = pieces.find((piece) => piece.draftId === focusId) ?? null;
  const shelfFocusPiece = shelfFocus
    ? (pieces.find((piece) => piece.draftId === shelfFocus.draftId) ?? null)
    : null;
  const shelfFocusCategoryId = shelfFocusPiece
    ? shelfFocus?.side === "back"
      ? shelfFocusPiece.backCategoryId
      : shelfFocusPiece.frontCategoryId
    : null;
  const shelfFocusRows = shelfFocusPiece?.slots
    ? shelfFocus?.side === "back"
      ? shelfFocusPiece.slots.back
      : shelfFocusPiece.slots.front
    : null;
  // Com espaços escolhidos, conta o que está neles (rascunho); senão, o que já foi publicado.
  const shelfFocusCount = shelfFocusRows?.some((row) => row.some(Boolean))
    ? shelfFocusRows.flat().filter(Boolean).length
    : (shelfFocusPiece?.productCount ?? 0);
  const shelfFocusCategory =
    categories.find((category) => category.id === shelfFocusCategoryId) ?? null;
  const hasFurniture = pieces.some((piece) => piece.role !== "ENTRADA");
  const changeCount =
    (draft?.deletedIds.length ?? 0) +
    pieces.filter((piece) => !piece.id).length;

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-background">
      {/* No celular, duas linhas: a loja em cima; vistas, loja 3D, publicar e o menu embaixo, com espaço para o dedo. */}
      <header className="flex flex-wrap items-center gap-1.5 border-b px-2 py-1.5 sm:flex-nowrap sm:gap-2 sm:px-3">
        <Button asChild variant="ghost" size="icon" className="size-9 shrink-0">
          <Link href={`/lojas/${storeId}`} aria-label="Voltar para a loja">
            <ArrowLeft className="size-4" />
          </Link>
        </Button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold leading-tight">
            {data.store.name}
          </p>
          <p
            className={cn(
              "truncate text-[11px]",
              isDirty ? "text-amber-600" : "text-emerald-600",
            )}
          >
            {isDirty
              ? `● Rascunho${changeCount ? ` · ${changeCount} mudança(s)` : ""}`
              : "● Publicado"}
          </p>
        </div>
        {/* Linha de botões: no celular, todos com 44 px (a altura mínima de toque do globals.css vale para todo botão)
            e os de ícone quadrados; na tela grande, 36 px. */}
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <div className="flex h-11 flex-1 shrink-0 items-stretch overflow-hidden rounded-lg border sm:h-9 sm:flex-none sm:p-0.5">
            {VIEW_OPTIONS.map((option) => (
              <button
                key={option.key}
                type="button"
                aria-label={`Vista ${option.label}`}
                aria-pressed={view === option.key}
                // Com as prateleiras de um móvel abertas, escolher uma vista volta para a loja.
                onClick={() => {
                  setFocusId(null);
                  setView(option.key);
                }}
                className={cn(
                  "flex h-full min-h-0 flex-1 items-center justify-center gap-1 px-2 text-xs font-medium sm:flex-none sm:rounded-md",
                  view === option.key
                    ? "bg-foreground text-background"
                    : "text-muted-foreground",
                )}
              >
                <option.icon className="size-4 sm:size-3.5" />
                <span className="hidden min-[430px]:inline sm:hidden md:inline">
                  {option.label}
                </span>
              </button>
            ))}
          </div>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-11 shrink-0 sm:size-9"
            aria-label="Desfazer"
            title="Desfazer (Ctrl+Z)"
            disabled={undoCount === 0}
            onClick={undo}
          >
            <Undo2 className="size-4" />
          </Button>
          <Button
            asChild
            variant="outline"
            size="sm"
            className="size-11 shrink-0 px-0 sm:h-9 sm:w-auto sm:px-2.5"
          >
            <Link href={`/loja-3d/${storeId}`} aria-label="Abrir loja 3D">
              <Box className="size-4" />
              <span className="hidden sm:inline">Abrir loja 3D</span>
            </Link>
          </Button>
          <Button
            size="sm"
            className="h-11 shrink-0 px-4 sm:h-9 sm:px-2.5"
            disabled={!isDirty || publish.isPending}
            onClick={publishDraft}
          >
            <Upload className="size-4" />
            <span className="md:hidden">
              {publish.isPending ? "…" : "Publicar"}
            </span>
            <span className="hidden md:inline">
              {publish.isPending
                ? "Publicando…"
                : "Salvar alterações e publicar"}
            </span>
          </Button>
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                size="icon"
                className="size-11 shrink-0 sm:size-9"
                aria-label="Mais opções"
              >
                <MoreHorizontal className="size-4" />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-60 p-1">
              {[
                {
                  label: "Tamanho da loja",
                  icon: Ruler,
                  disabled: isDirty,
                  hint: isDirty ? "Publique ou descarte antes" : undefined,
                  onClick: () => setIsSizeOpen(true),
                },
                ...(!hasFurniture
                  ? [
                      {
                        label: "Loja padrão (10 × 30 m)",
                        icon: LayoutTemplate,
                        disabled: false,
                        hint: undefined,
                        onClick: applyTemplate,
                      },
                    ]
                  : []),
                {
                  label: "Preencher os vazios pela categoria",
                  icon: WandSparkles,
                  disabled: isDirty || pendingWrites > 0,
                  hint: isDirty ? "Publique antes" : undefined,
                  onClick: () =>
                    fillStore.mutate(
                      { floorPlanId: floorPlan.id },
                      {
                        onSuccess: (result) =>
                          toast[result.gondolas ? "success" : "info"](
                            result.gondolas
                              ? `${result.gondolas} móvel(is) preenchido(s) com ${result.produtos} produto(s).`
                              : "Todos os móveis já têm produtos.",
                          ),
                        onError: (mutationError) =>
                          toast.error(mutationError.message),
                      },
                    ),
                },
                ...(isDirty
                  ? [
                      {
                        label: "Descartar alterações",
                        icon: Undo2,
                        disabled: false,
                        hint: undefined,
                        onClick: discard,
                      },
                    ]
                  : []),
              ].map((item) => (
                <button
                  key={item.label}
                  type="button"
                  disabled={item.disabled}
                  onClick={item.onClick}
                  className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-muted disabled:opacity-50"
                >
                  <item.icon className="size-4 text-muted-foreground" />
                  <span className="flex-1">{item.label}</span>
                  {item.hint && (
                    <span className="text-[10px] text-muted-foreground">
                      {item.hint}
                    </span>
                  )}
                </button>
              ))}
            </PopoverContent>
          </Popover>
        </div>
      </header>

      <div className="relative min-h-0 flex-1">
        <StoreEditorCanvas
          widthM={floorPlan.widthM}
          heightM={floorPlan.heightM}
          facade={facade}
          pieces={pieces}
          selectedId={selectedId}
          extraIds={extraIds}
          onExtraSelection={setExtraIds}
          onChangeMany={changePieces}
          view={view}
          look={look}
          walkCamera={walkCamera}
          products={sceneProducts}
          onSelect={setSelectedId}
          onChange={updatePiece}
          focusId={focused ? focusId : null}
          // Tocar no móvel só escolhe: as prateleiras e produtos abrem pelo ícone ao lado dele.
          onActivate={(draftId, slot) => {
            setSelectedId(draftId);
            // Clique num produto da gôndola: abre a edição dela com o produto em destaque.
            if (slot) {
              setFocusSide(slot.side);
              setFocusSlot(slot);
              setFocusId(draftId);
              const clicked = pieces.find((piece) => piece.draftId === draftId);
              const productId =
                clicked?.slots?.[slot.side]?.[slot.level]?.[slot.position];
              if (productId) setSheetProductId(productId);
            }
          }}
          onShelfFocus={setShelfFocus}
          onEngine={(api) => {
            engineApi.current = api;
          }}
          toolbar={
            selected
              ? {
                  title: (
                    <PieceNameTag
                      piece={selected}
                      onChange={(patch) => updatePiece(selected.draftId, patch)}
                    />
                  ),
                  renderActions: (isRow) => (
                    <PieceActions
                      piece={selected}
                      isRow={isRow}
                      onChange={(patch) => updatePiece(selected.draftId, patch)}
                      onChangeRole={(role, modelKey) =>
                        changeRole(selected, role, modelKey)
                      }
                      onDuplicate={() => duplicatePiece(selected)}
                      onDelete={() => removePiece(selected)}
                      onClose={() => setSelectedId(null)}
                      onRotate={() => rotatePiece(selected)}
                      onOpenFocus={() => {
                        setFocusSide(
                          shelfFocus?.draftId === selected.draftId
                            ? shelfFocus.side
                            : "front",
                        );
                        setFocusSlot(null);
                        setFocusId(selected.draftId);
                      }}
                      onAddEndCaps={() => addEndCaps(selected)}
                      selectedCount={1 + extraIds.length}
                      onGroup={groupSelected}
                      onUngroup={
                        selected.groupId
                          ? () => ungroup(selected.groupId as string)
                          : undefined
                      }
                    />
                  ),
                }
              : null
          }
        />
        {focused ? (
          <PieceFocus
            piece={focused}
            categories={categories}
            onChange={(patch) => updatePiece(focused.draftId, patch)}
            onChangeRole={(role, modelKey) =>
              changeRole(focused, role, modelKey)
            }
            initialSide={focusSide}
            initialSlot={focusSlot}
            onOpenProduct={setSheetProductId}
          />
        ) : isWalking ? (
          <>
            <div className="absolute bottom-4 left-4 z-20">
              <NeonJoystick
                onMove={(x, y) => engineApi.current?.setMoveInput(x, y)}
              />
            </div>
            <Button
              type="button"
              variant="secondary"
              className="absolute right-4 bottom-6 z-20 h-12 gap-2 rounded-full px-4 shadow-lg"
              aria-label="Trocar o ângulo da câmera"
              title={
                WALK_CAMERAS.find((option) => option.key === walkCamera)?.hint
              }
              onClick={() => {
                const index = WALK_CAMERAS.findIndex(
                  (option) => option.key === walkCamera,
                );
                setWalkCamera(
                  WALK_CAMERAS[(index + 1) % WALK_CAMERAS.length].key,
                );
              }}
            >
              <Camera className="size-5" />
              <span className="text-xs font-medium">
                {
                  WALK_CAMERAS.find((option) => option.key === walkCamera)
                    ?.label
                }
              </span>
            </Button>
            {shelfFocusPiece && (
              <div className="absolute inset-x-0 top-14 z-20 flex justify-center px-3 sm:top-3">
                <div className="flex max-w-full items-center gap-3 rounded-xl bg-slate-900/90 px-3 py-2 text-white shadow-lg">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">
                      {shelfFocusPiece.name} ·{" "}
                      {shelfFocus?.side === "back" ? "Verso" : "Frente"}
                    </p>
                    <p className="truncate text-xs text-slate-300">
                      {shelfFocusCategory?.name ?? "Sem categoria"} ·{" "}
                      {shelfFocusCount} produto(s)
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    className="shrink-0"
                    onClick={() => {
                      setFocusSide(shelfFocus?.side ?? "front");
                      setFocusSlot(null);
                      setFocusId(shelfFocusPiece.draftId);
                    }}
                  >
                    Ver produtos
                  </Button>
                </div>
              </div>
            )}
            {!selected && (
              <p className="pointer-events-none absolute left-3 top-3 rounded-lg bg-background/80 px-2.5 py-1.5 text-xs text-muted-foreground shadow">
                Joystick anda · arraste a tela para olhar · clique no chão ou
                numa prateleira para ir até lá
              </p>
            )}
          </>
        ) : (
          <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center px-3">
            <div className="pointer-events-auto max-w-full">
              <Palette onAdd={addPiece} />
            </div>
          </div>
        )}
        {!selected && !focused && !isWalking && (
          <p className="pointer-events-none absolute left-3 top-3 hidden rounded-lg bg-background/80 px-2.5 py-1.5 text-xs text-muted-foreground shadow sm:block">
            Clique num móvel para editar · arraste para mover · bolas nas pontas
            esticam · anel gira · Shift+clique escolhe vários para mover juntos
            ou agrupar
          </p>
        )}
      </div>

      <Dialog open={isSizeOpen} onOpenChange={setIsSizeOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tamanho do salão</DialogTitle>
          </DialogHeader>
          <SizeForm
            current={floorPlan}
            isSaving={setSize.isPending}
            onSubmit={(widthM, heightM) => {
              setSize.mutate(
                { storeId, widthM, heightM },
                {
                  onSuccess: () => setIsSizeOpen(false),
                  onError: (mutationError) =>
                    toast.error(mutationError.message),
                },
              );
            }}
          />
        </DialogContent>
      </Dialog>
      {sheetProductId && (
        <ProductSheetFor
          storeId={storeId}
          query={sheetProduct}
          onClose={() => setSheetProductId(null)}
        />
      )}
    </div>
  );
}

/** A ficha do produto clicado (estoque da loja, validade, localização); enquanto carrega, um aviso no mesmo lugar. */
function ProductSheetFor({
  storeId,
  query,
  onClose,
}: {
  storeId: string;
  query: ReturnType<typeof useStaffProduct>;
  onClose: () => void;
}) {
  const product = query.data;
  if (product)
    return (
      <StaffProductSheet
        storeId={storeId}
        product={product}
        onClose={onClose}
      />
    );
  const message = query.isLoading
    ? "Abrindo a ficha do produto…"
    : "Não foi possível abrir a ficha deste produto.";
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 p-3 sm:inset-auto sm:right-4 sm:bottom-4 sm:w-[26rem]">
      <div className="flex items-center justify-between gap-3 rounded-2xl bg-white p-4 text-sm text-slate-700 shadow-2xl">
        <span>{message}</span>
        <Button type="button" variant="ghost" size="sm" onClick={onClose}>
          Fechar
        </Button>
      </div>
    </div>
  );
}
