"use client";

import type React from "react";
import { useRef, useState } from "react";

// Arraste nativo do HTML (sem biblioteca): o card leva o id num MIME próprio,
// e só alvos que entendem esse MIME acendem. Durante o dragover o navegador
// só expõe os TIPOS, não o conteúdo — por isso a checagem de ciclo de pasta
// fica para o drop (e o servidor valida de novo).
const BOOK_MIME = "application/x-nerp-book";
const FOLDER_MIME = "application/x-nerp-book-folder";

export type DragItem = { kind: "book" | "folder"; id: string };

export function dragSourceProps(item: DragItem, label: string) {
  return {
    draggable: true,
    onDragStart: (e: React.DragEvent) => {
      e.dataTransfer.setData(
        item.kind === "book" ? BOOK_MIME : FOLDER_MIME,
        item.id,
      );
      e.dataTransfer.setData("text/plain", label);
      e.dataTransfer.effectAllowed = "move";
    },
  };
}

function readItem(dt: DataTransfer): DragItem | null {
  const book = dt.getData(BOOK_MIME);
  if (book) return { kind: "book", id: book };
  const folder = dt.getData(FOLDER_MIME);
  if (folder) return { kind: "folder", id: folder };
  return null;
}

function carriesItem(dt: DataTransfer) {
  return dt.types.includes(BOOK_MIME) || dt.types.includes(FOLDER_MIME);
}

// Alvo de soltura (cartão de pasta, nível do caminho). O contador de
// enter/leave evita o pisca-pisca quando o cursor passa pelos filhos do alvo.
export function useDropTarget(onDrop: (item: DragItem) => void) {
  const [isOver, setIsOver] = useState(false);
  const depth = useRef(0);

  const props = {
    onDragEnter: (e: React.DragEvent) => {
      if (!carriesItem(e.dataTransfer)) return;
      depth.current += 1;
      setIsOver(true);
    },
    onDragOver: (e: React.DragEvent) => {
      if (!carriesItem(e.dataTransfer)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
    },
    onDragLeave: (e: React.DragEvent) => {
      if (!carriesItem(e.dataTransfer)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (depth.current === 0) setIsOver(false);
    },
    onDrop: (e: React.DragEvent) => {
      depth.current = 0;
      setIsOver(false);
      const item = readItem(e.dataTransfer);
      if (!item) return;
      e.preventDefault();
      onDrop(item);
    },
  };

  return { isOver, props };
}
