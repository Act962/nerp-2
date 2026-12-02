"use client";

import type { BookStatus } from "@/generated/prisma/enums";
import { cn } from "@/lib/utils";
import { FolderIcon, Send } from "lucide-react";
import Link from "next/link";
import { formatPeriod } from "../lib/book-format";
import {
  DEFAULT_COVER_BACKGROUND,
  buildDefaultCoverLayout,
} from "../lib/cover-layout";
import {
  BookActionsMenu,
  type BookMenuActions,
  StarToggle,
} from "./book-actions-menu";
import { BookStatusBadge } from "./book-status-badge";
import { dragSourceProps } from "./folders/drag-and-drop";
import { LayoutPreview } from "./templates/layout-preview";

interface BookCard {
  id: string;
  name: string;
  periodMonth: number;
  periodYear: number;
  status: BookStatus;
  pdfKey: string | null;
  sentAt: string | null;
  supplierName: string | null;
  itemsCount: number;
  rejectedCount: number;
  coverLayout: unknown;
  coverBackground: unknown;
  organizationLogo: string | null;
  supplierLogo: string | null;
  starred: boolean;
  folderId: string | null;
}

export function BooksGrid({
  books,
  actions,
  locationOf,
}: {
  books: BookCard[];
  actions: BookMenuActions;
  // Presente na busca e em "Com estrela": mostra a pasta de cada book.
  locationOf?: (folderId: string | null) => string;
}) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {books.map((book) => (
        <div
          key={book.id}
          {...dragSourceProps({ kind: "book", id: book.id }, book.name)}
          className="group relative flex cursor-grab flex-col overflow-hidden rounded-xl border bg-card shadow-sm transition-shadow hover:shadow-md active:cursor-grabbing"
        >
          <Link
            href={`/books/${book.id}`}
            draggable={false}
            className="block border-b bg-muted"
          >
            <LayoutPreview
              layout={
                Array.isArray(book.coverLayout)
                  ? book.coverLayout
                  : buildDefaultCoverLayout()
              }
              background={book.coverBackground ?? DEFAULT_COVER_BACKGROUND}
              variableValues={{
                nomeBook: book.name,
                periodo: formatPeriod(book.periodMonth, book.periodYear),
                industria: book.supplierName,
              }}
              logos={{
                organization: book.organizationLogo,
                supplier: book.supplierLogo,
              }}
            />
          </Link>
          <StarToggle
            starred={book.starred}
            onToggle={() => actions.onToggleStar(book.id, !book.starred)}
            className={cn(
              "absolute left-2 top-2 grid size-8 place-items-center rounded-full bg-black/55 text-white transition-opacity hover:bg-black/70 focus-visible:opacity-100",
              book.starred
                ? "opacity-100"
                : // Sem hover (toque) a estrela fica sempre à vista, para não
                  // ser um alvo invisível em cima da capa.
                  "[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100",
            )}
          />

          <div className="flex flex-1 flex-col gap-2 p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <Link
                  href={`/books/${book.id}`}
                  draggable={false}
                  className="line-clamp-1 font-medium hover:underline"
                >
                  {book.name}
                </Link>
                <p className="text-xs text-muted-foreground">
                  {book.supplierName ?? "Geral"} ·{" "}
                  {formatPeriod(book.periodMonth, book.periodYear)}
                </p>
                {locationOf && (
                  <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                    <FolderIcon className="size-3.5 shrink-0" />
                    <span className="truncate">
                      {locationOf(book.folderId)}
                    </span>
                  </p>
                )}
              </div>
              <BookActionsMenu book={book} actions={actions} />
            </div>

            <div className="mt-auto flex flex-wrap items-center gap-1.5">
              <BookStatusBadge status={book.status} />
              {book.sentAt && (
                <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-emerald-700">
                  <Send className="size-3" /> Enviado
                </span>
              )}
              <span className="text-xs text-muted-foreground">
                {book.itemsCount} foto(s)
              </span>
              {book.rejectedCount > 0 && (
                <span className="text-xs font-medium text-red-600">
                  {book.rejectedCount} reprov.
                </span>
              )}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
