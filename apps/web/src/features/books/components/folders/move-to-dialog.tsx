"use client";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { CheckIcon, FolderPlusIcon, HomeIcon } from "lucide-react";
import { useState } from "react";
import type { BookFolderRow } from "../../hooks/use-book-explorer";
import { flattenTree, subtreeIds } from "../../lib/book-folders";
import { FolderFormDialog } from "./folder-form-dialog";
import { FolderIcon } from "./folder-icon";

export type MoveTarget =
  | { kind: "book"; id: string; name: string; folderId: string | null }
  | { kind: "folder"; id: string; name: string; folderId: string | null };

// "Mover para…": árvore de pastas para escolher o destino sem arrastar
// (e no celular, onde não há arraste). Pasta sendo movida não pode ir para
// dentro dela mesma nem de uma descendente — esses destinos ficam desligados.
export function MoveToDialog({
  target,
  folders,
  onOpenChange,
  onConfirm,
}: {
  target: MoveTarget | null;
  folders: BookFolderRow[];
  onOpenChange: (open: boolean) => void;
  onConfirm: (destinationId: string | null, destinationName: string) => void;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  // Reinicia a seleção no próprio render em que o alvo muda — num efeito, o
  // primeiro quadro mostraria o destino escolhido para o item anterior.
  const [selectedFor, setSelectedFor] = useState<MoveTarget | null>(null);
  if (target !== selectedFor) {
    setSelectedFor(target);
    if (target) setSelected(target.folderId);
  }

  const blocked =
    target?.kind === "folder" ? subtreeIds(folders, target.id) : new Set();
  const tree = flattenTree(folders);
  const nameOf = (id: string | null) =>
    id ? (folders.find((f) => f.id === id)?.name ?? "Books") : "Books";
  const currentName = nameOf(target?.folderId ?? null);

  const row = (
    id: string | null,
    label: React.ReactNode,
    depth: number,
    disabled = false,
  ) => {
    const isSelected = selected === id;
    const isHere = target?.folderId === id;
    return (
      <button
        key={id ?? "__root__"}
        type="button"
        disabled={disabled}
        onClick={() => setSelected(id)}
        onDoubleClick={() => {
          if (!disabled && !isHere) onConfirm(id, nameOf(id));
        }}
        style={{ paddingLeft: `${0.625 + depth * 1.25}rem` }}
        className={cn(
          "flex w-full items-center gap-2 rounded-md py-2 pr-2.5 text-left text-sm transition-colors hover:bg-muted disabled:pointer-events-none disabled:opacity-40",
          isSelected && "bg-primary/10 text-primary hover:bg-primary/15",
        )}
      >
        {label}
        <span className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
          {isHere && "local atual"}
          {isSelected && <CheckIcon className="size-4 text-primary" />}
        </span>
      </button>
    );
  };

  return (
    <>
      <Dialog open={!!target} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="line-clamp-1">
              Mover “{target?.name}”
            </DialogTitle>
            <DialogDescription>
              Local atual: <strong>{currentName}</strong>
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-80 overflow-y-auto rounded-md border p-1">
            {row(
              null,
              <>
                <HomeIcon className="size-4 text-muted-foreground" />
                Books
              </>,
              0,
            )}
            {tree.map(({ folder, depth }) =>
              row(
                folder.id,
                <>
                  <FolderIcon color={folder.color} className="size-4" />
                  <span className="truncate">{folder.name}</span>
                </>,
                depth + 1,
                blocked.has(folder.id),
              ),
            )}
          </div>
          <DialogFooter className="sm:justify-between">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setCreating(true)}
            >
              <FolderPlusIcon className="size-4" />
              Nova pasta aqui
            </Button>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                disabled={selected === target?.folderId}
                onClick={() => onConfirm(selected, nameOf(selected))}
              >
                Mover
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <FolderFormDialog
        open={creating}
        onOpenChange={setCreating}
        parentId={selected}
        onCreated={(id) => setSelected(id)}
      />
    </>
  );
}
