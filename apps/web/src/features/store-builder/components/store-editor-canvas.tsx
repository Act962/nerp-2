"use client";

// Cena do editor 3D (só no navegador: carregado com `next/dynamic` e `ssr: false`). Liga o motor ao rascunho da tela e
// posiciona a barra flutuante em cima do móvel escolhido.
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { AvatarLook } from "@/features/station/lib/avatar-look";
import type { DraftPiece } from "../domain/rascunho";
import {
  type EditorFacade,
  type EditorView,
  type PiecePatch,
  type ShelfFocus,
  type SlotRef,
  StoreEditorEngine,
  type WalkCamera,
} from "../engine/store-editor-engine";
import type { SlotProductInfo } from "../engine/editor-slot-products";

export interface StoreEditorApi {
  viewCenter: () => { x: number; y: number };
  /** Joystick da vista "andar": y para frente, x gira (-1 a 1). */
  setMoveInput: (x: number, y: number) => void;
}

export interface StoreEditorCanvasProps {
  widthM: number;
  heightM: number;
  /** Nome, cores e pé-direito da fachada (fica na parede da entrada). */
  facade: EditorFacade | null;
  pieces: DraftPiece[];
  selectedId: string | null;
  /** Outros móveis escolhidos com Shift+clique. */
  extraIds: readonly string[];
  onExtraSelection: (draftIds: string[]) => void;
  onChangeMany: (
    changes: {
      draftId: string;
      centerX: number;
      centerY: number;
      rotation: number;
    }[],
  ) => void;
  view: EditorView;
  /** Avatar que anda pela loja na vista "andar". */
  look: AvatarLook | null;
  walkCamera: WalkCamera;
  /** Nome e foto dos produtos escolhidos nos espaços, para desenhar nas prateleiras. */
  products: readonly SlotProductInfo[];
  onSelect: (draftId: string | null) => void;
  onChange: (draftId: string, patch: PiecePatch) => void;
  /** Clique sem arrastar num móvel. */
  onActivate: (draftId: string, slot?: SlotRef) => void;
  /** Andando, o avatar parou de frente para um móvel com produtos (`null` ao sair). */
  onShelfFocus: (focus: ShelfFocus | null) => void;
  /** Móvel em foco: a câmera vai até a frente (ou o verso) dele. */
  focusId: string | null;
  /** A barra do móvel escolhido; a cena decide onde ela fica. */
  /** Nome do móvel escolhido (em cima dele) e os ícones (na lateral; em linha no celular). */
  toolbar: {
    title: ReactNode;
    renderActions: (isRow: boolean) => ReactNode;
  } | null;
  /** Para a tela saber onde pôr o móvel novo (o meio do que está à vista) e mandar o joystick. */
  onEngine?: (api: StoreEditorApi | null) => void;
}

export default function StoreEditorCanvas({
  widthM,
  heightM,
  facade,
  pieces,
  selectedId,
  extraIds,
  onExtraSelection,
  onChangeMany,
  view,
  look,
  walkCamera,
  products,
  onSelect,
  onChange,
  onActivate,
  onShelfFocus,
  focusId,
  toolbar,
  onEngine,
}: StoreEditorCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<StoreEditorEngine | null>(null);
  const callbacksRef = useRef({
    onSelect,
    onChange,
    onActivate,
    onShelfFocus,
    onExtraSelection,
    onChangeMany,
  });
  callbacksRef.current = {
    onSelect,
    onChange,
    onActivate,
    onShelfFocus,
    onExtraSelection,
    onChangeMany,
  };
  const selectedRef = useRef(selectedId);
  selectedRef.current = selectedId;
  const [anchor, setAnchor] = useState<{ x: number; y: number } | null>(null);
  const [sideAnchor, setSideAnchor] = useState<{ x: number; y: number } | null>(
    null,
  );
  const [isNarrow, setIsNarrow] = useState(false);

  // O motor nasce uma vez; o resto chega pelos efeitos abaixo.
  // biome-ignore lint/correctness/useExhaustiveDependencies: o motor é criado uma vez por tela
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const engine = new StoreEditorEngine(container, {
      onSelect: (draftId) => callbacksRef.current.onSelect(draftId),
      onExtraSelection: (draftIds) =>
        callbacksRef.current.onExtraSelection(draftIds),
      onChangeMany: (changes) => callbacksRef.current.onChangeMany(changes),
      onActivate: (draftId, slot) =>
        callbacksRef.current.onActivate(draftId, slot),
      onShelfFocus: (focus) => callbacksRef.current.onShelfFocus(focus),
      onChange: (draftId, patch, isFinal) => {
        if (isFinal) callbacksRef.current.onChange(draftId, patch);
      },
      onFrame: () => {
        // O construtor do motor já chama isto (no primeiro `resize`), antes de `engine` existir.
        const current = selectedRef.current;
        const active = engineRef.current;
        setAnchor(current && active ? active.anchorOf(current) : null);
        setSideAnchor(current && active ? active.sideAnchorOf(current) : null);
        setIsNarrow(container.clientWidth < 640);
      },
    });
    engineRef.current = engine;
    onEngine?.({
      viewCenter: () => engine.viewCenter(),
      setMoveInput: (x, y) => engine.setMoveInput(x, y),
    });
    return () => {
      onEngine?.(null);
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    engineRef.current?.setStore(widthM, heightM);
  }, [widthM, heightM]);

  useEffect(() => {
    engineRef.current?.setFacade(facade);
  }, [facade]);

  useEffect(() => {
    engineRef.current?.setPieces(pieces);
  }, [pieces]);

  useEffect(() => {
    engineRef.current?.setSelected(selectedId);
  }, [selectedId]);

  useEffect(() => {
    engineRef.current?.setExtraSelected(extraIds);
  }, [extraIds]);

  useEffect(() => {
    engineRef.current?.setView(view);
  }, [view]);

  useEffect(() => {
    if (look) engineRef.current?.setLook(look);
  }, [look]);

  useEffect(() => {
    engineRef.current?.setWalkCamera(walkCamera);
  }, [walkCamera]);

  useEffect(() => {
    if (products.length) engineRef.current?.setProducts(products);
  }, [products]);

  useEffect(() => {
    if (focusId) engineRef.current?.focusOn(focusId);
    else engineRef.current?.leaveFocus();
  }, [focusId]);

  const containerWidth = containerRef.current?.clientWidth ?? 0;
  const containerHeight = containerRef.current?.clientHeight ?? 0;
  return (
    <div className="relative size-full overflow-hidden">
      <div ref={containerRef} className="absolute inset-0" />
      {selectedId && toolbar && !focusId && isNarrow && (
        <div className="absolute inset-x-2 bottom-20 z-20 flex flex-col items-center gap-1.5">
          {toolbar.title}
          {toolbar.renderActions(true)}
        </div>
      )}
      {selectedId && toolbar && !focusId && !isNarrow && anchor && (
        <div
          className="absolute z-20 -translate-x-1/2 -translate-y-full pb-1"
          style={{
            left: Math.min(Math.max(anchor.x, 80), containerWidth - 80),
            top: Math.max(anchor.y, 56),
          }}
        >
          {toolbar.title}
        </div>
      )}
      {selectedId && toolbar && !focusId && !isNarrow && (
        <div
          className={
            sideAnchor
              ? "absolute z-20 -translate-y-1/2"
              : "absolute right-3 top-16 z-20"
          }
          style={
            sideAnchor
              ? {
                  left: Math.min(sideAnchor.x + 16, containerWidth - 300),
                  top: Math.min(
                    Math.max(sideAnchor.y, 180),
                    containerHeight - 180,
                  ),
                }
              : undefined
          }
        >
          {toolbar.renderActions(false)}
        </div>
      )}
    </div>
  );
}
