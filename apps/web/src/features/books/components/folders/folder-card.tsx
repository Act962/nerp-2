"use client";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { MoreVerticalIcon } from "lucide-react";
import type { BookFolderRow } from "../../hooks/use-book-explorer";
import { type DragItem, dragSourceProps, useDropTarget } from "./drag-and-drop";
import { FolderIcon } from "./folder-icon";
import { type FolderActions, FolderMenuItems } from "./folder-menu";

export function FolderCard({
  folder,
  subtitle,
  actions,
  onDropItem,
}: {
  folder: BookFolderRow;
  subtitle: string;
  actions: FolderActions;
  onDropItem: (item: DragItem, folder: BookFolderRow) => void;
}) {
  const drop = useDropTarget((item) => onDropItem(item, folder));

  return (
    <div
      {...dragSourceProps({ kind: "folder", id: folder.id }, folder.name)}
      {...drop.props}
      className={cn(
        "group flex items-center gap-3 rounded-xl border border-transparent bg-muted/60 py-2.5 pl-3.5 pr-1.5 transition-colors hover:bg-muted",
        drop.isOver && "border-primary bg-primary/10 ring-4 ring-primary/20",
      )}
    >
      <button
        type="button"
        onClick={() => actions.open(folder.id)}
        className="flex min-w-0 flex-1 items-center gap-3 text-left outline-none"
      >
        <FolderIcon color={folder.color} />
        <span className="min-w-0">
          <span className="block truncate font-medium text-sm">
            {folder.name}
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            {subtitle}
          </span>
        </span>
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="size-8 shrink-0 rounded-full"
            aria-label={`Ações da pasta ${folder.name}`}
          >
            <MoreVerticalIcon className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <FolderMenuItems folder={folder} actions={actions} variant="card" />
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
