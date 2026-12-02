"use client";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { BookStatus } from "@/generated/prisma/enums";
import { constructUrl } from "@/hooks/use-construct-url";
import {
  DownloadIcon,
  FolderInputIcon,
  FolderSearchIcon,
  MoreVerticalIcon,
  PencilIcon,
  StarIcon,
  StarOffIcon,
  Trash2Icon,
} from "lucide-react";
import Link from "next/link";

export interface BookMenuActions {
  onMove: (bookId: string) => void;
  onToggleStar: (bookId: string, starred: boolean) => void;
  onDelete: (bookId: string) => void;
  // Só na busca e em "Com estrela", onde o book está fora da pasta dele.
  onShowInLocation?: (bookId: string) => void;
}

export function BookActionsMenu({
  book,
  actions,
  showPdf = true,
}: {
  book: {
    id: string;
    name: string;
    status: BookStatus;
    pdfKey: string | null;
    starred: boolean;
  };
  actions: BookMenuActions;
  showPdf?: boolean;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-7 shrink-0"
          aria-label={`Ações do book ${book.name}`}
        >
          <MoreVerticalIcon className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuItem asChild>
          <Link href={`/books/${book.id}`}>
            <PencilIcon className="size-4" />
            Abrir
          </Link>
        </DropdownMenuItem>
        {showPdf && book.status === "READY" && book.pdfKey && (
          <DropdownMenuItem asChild>
            <a
              href={constructUrl(book.pdfKey)}
              target="_blank"
              rel="noreferrer"
            >
              <DownloadIcon className="size-4" />
              Baixar PDF
            </a>
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => actions.onMove(book.id)}>
          <FolderInputIcon className="size-4" />
          Mover para…
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => actions.onToggleStar(book.id, !book.starred)}
        >
          {book.starred ? (
            <>
              <StarOffIcon className="size-4" />
              Remover estrela
            </>
          ) : (
            <>
              <StarIcon className="size-4" />
              Adicionar estrela
            </>
          )}
        </DropdownMenuItem>
        {actions.onShowInLocation && (
          <DropdownMenuItem onClick={() => actions.onShowInLocation?.(book.id)}>
            <FolderSearchIcon className="size-4" />
            Mostrar no local
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          onClick={() => actions.onDelete(book.id)}
        >
          <Trash2Icon className="size-4" />
          Excluir
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function StarToggle({
  starred,
  onToggle,
  className,
}: {
  starred: boolean;
  onToggle: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onToggle();
      }}
      aria-pressed={starred}
      aria-label={starred ? "Remover estrela" : "Adicionar estrela"}
      title={starred ? "Remover estrela" : "Adicionar estrela"}
      className={className}
    >
      <StarIcon
        className={starred ? "size-4 fill-amber-400 text-amber-400" : "size-4"}
      />
    </button>
  );
}
