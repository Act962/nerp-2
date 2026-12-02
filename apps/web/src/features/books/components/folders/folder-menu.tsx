"use client";

import {
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu";
import {
  CheckIcon,
  FolderInputIcon,
  FolderOpenIcon,
  FolderPlusIcon,
  PaletteIcon,
  PencilIcon,
  Trash2Icon,
} from "lucide-react";
import type { BookFolderRow } from "../../hooks/use-book-explorer";
import { FOLDER_COLORS, type FolderColor } from "../../lib/book-folders";
import { FOLDER_COLOR_LABEL, FolderIcon } from "./folder-icon";

export interface FolderActions {
  open: (id: string | null) => void;
  createIn: (parentId: string | null) => void;
  rename: (folder: BookFolderRow) => void;
  setColor: (folder: BookFolderRow, color: FolderColor) => void;
  move: (folder: BookFolderRow) => void;
  remove: (folder: BookFolderRow) => void;
}

// Itens do menu de uma pasta — o mesmo no ⋮ do cartão e no ▾ do caminho.
export function FolderMenuItems({
  folder,
  actions,
  variant,
}: {
  folder: BookFolderRow;
  actions: FolderActions;
  variant: "card" | "current";
}) {
  return (
    <>
      {variant === "card" ? (
        <DropdownMenuItem onClick={() => actions.open(folder.id)}>
          <FolderOpenIcon className="size-4" />
          Abrir
        </DropdownMenuItem>
      ) : (
        <DropdownMenuItem onClick={() => actions.createIn(folder.id)}>
          <FolderPlusIcon className="size-4" />
          Nova subpasta
        </DropdownMenuItem>
      )}
      <DropdownMenuSeparator />
      <DropdownMenuItem onClick={() => actions.rename(folder)}>
        <PencilIcon className="size-4" />
        Renomear
      </DropdownMenuItem>
      <DropdownMenuSub>
        <DropdownMenuSubTrigger>
          <PaletteIcon className="size-4" />
          Cor da pasta
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent>
          {FOLDER_COLORS.map((color) => (
            <DropdownMenuItem
              key={color}
              onClick={() => actions.setColor(folder, color)}
            >
              <FolderIcon color={color} className="size-4" />
              {FOLDER_COLOR_LABEL[color]}
              {(folder.color ?? "gray") === color && (
                <CheckIcon className="ml-auto size-4" />
              )}
            </DropdownMenuItem>
          ))}
        </DropdownMenuSubContent>
      </DropdownMenuSub>
      <DropdownMenuItem onClick={() => actions.move(folder)}>
        <FolderInputIcon className="size-4" />
        Mover para…
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem
        variant="destructive"
        onClick={() => actions.remove(folder)}
      >
        <Trash2Icon className="size-4" />
        Excluir pasta
      </DropdownMenuItem>
    </>
  );
}
