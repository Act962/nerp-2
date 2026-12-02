"use client";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  FolderPlusIcon,
} from "lucide-react";
import type { BookFolderRow } from "../../hooks/use-book-explorer";
import { type DragItem, useDropTarget } from "./drag-and-drop";
import { type FolderActions, FolderMenuItems } from "./folder-menu";

// Um nível do caminho: clicável e alvo de soltura (arrastar um book até
// "Books" o leva para a raiz).
function Crumb({
  folderId,
  label,
  actions,
  onDropItem,
}: {
  folderId: string | null;
  label: string;
  actions: FolderActions;
  onDropItem: (item: DragItem, folderId: string | null, name: string) => void;
}) {
  const drop = useDropTarget((item) => onDropItem(item, folderId, label));
  return (
    <button
      type="button"
      {...drop.props}
      onClick={() => actions.open(folderId)}
      className={cn(
        "max-w-48 truncate rounded-lg px-2 py-0.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
        drop.isOver && "bg-primary/10 text-primary ring-2 ring-primary",
      )}
    >
      {label}
    </button>
  );
}

export function FolderBreadcrumb({
  path,
  title,
  actions,
  onDropItem,
}: {
  path: BookFolderRow[];
  // Na busca e em "Com estrela" o título substitui o caminho.
  title?: string;
  actions: FolderActions;
  onDropItem: (item: DragItem, folderId: string | null, name: string) => void;
}) {
  const current = path.at(-1);
  const ancestors = title ? [] : path.slice(0, -1);

  return (
    <nav
      aria-label="Caminho da pasta"
      className="flex min-w-0 items-center gap-0.5 text-xl"
    >
      {(title || current) && (
        <>
          <Crumb
            folderId={null}
            label="Books"
            actions={actions}
            onDropItem={onDropItem}
          />
          <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />
        </>
      )}
      {ancestors.map((folder) => (
        <span key={folder.id} className="flex min-w-0 items-center gap-0.5">
          <Crumb
            folderId={folder.id}
            label={folder.name}
            actions={actions}
            onDropItem={onDropItem}
          />
          <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />
        </span>
      ))}
      {title ? (
        <span className="truncate px-2 py-0.5">{title}</span>
      ) : (
        <DropdownMenu>
          <DropdownMenuTrigger className="flex min-w-0 items-center gap-1 rounded-lg px-2 py-0.5 outline-none transition-colors hover:bg-muted">
            <span className="truncate">{current?.name ?? "Books"}</span>
            <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-52">
            {current ? (
              <FolderMenuItems
                folder={current}
                actions={actions}
                variant="current"
              />
            ) : (
              <DropdownMenuItem onClick={() => actions.createIn(null)}>
                <FolderPlusIcon className="size-4" />
                Nova pasta
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </nav>
  );
}
