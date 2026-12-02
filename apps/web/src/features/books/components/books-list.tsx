"use client";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { constructUrl } from "@/hooks/use-construct-url";
import { cn } from "@/lib/utils";
import {
  DownloadIcon,
  FolderIcon as FolderLineIcon,
  FolderPlusIcon,
  LayoutGrid,
  List as ListIcon,
  SearchIcon,
  Send,
  StarIcon,
  XIcon,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import type { BookExplorer, BookFolderRow } from "../hooks/use-book-explorer";
import {
  useMoveBookFolder,
  useMoveBooks,
  useToggleBookStar,
  useUpdateBookFolder,
} from "../hooks/use-books";
import { formatPeriod } from "../lib/book-format";
import {
  childrenOf,
  countBooksInSubtree,
  wouldCreateCycle,
} from "../lib/book-folders";
import {
  BookActionsMenu,
  type BookMenuActions,
  StarToggle,
} from "./book-actions-menu";
import { BookStatusBadge } from "./book-status-badge";
import { BooksGrid } from "./books-grid";
import type { BookFilter } from "./books-screen";
import { DeleteBookDialog } from "./delete-book-dialog";
import { DeleteFolderDialog } from "./folders/delete-folder-dialog";
import { type DragItem, dragSourceProps } from "./folders/drag-and-drop";
import { FolderBreadcrumb } from "./folders/folder-breadcrumb";
import { FolderCard } from "./folders/folder-card";
import { FolderFormDialog } from "./folders/folder-form-dialog";
import type { FolderActions } from "./folders/folder-menu";
import { type MoveTarget, MoveToDialog } from "./folders/move-to-dialog";

const FILTER_LABEL: Record<BookFilter, string> = {
  complete: "books completos",
  incomplete: "books incompletos",
  sent: "books enviados",
};

// Mesmas definições do painel (src/app/router/book/dashboard.ts): completo é
// ter páginas e todas aprovadas; enviado é ter sentAt.
function matchesFilter(
  book: { itemsCount: number; approvedCount: number; sentAt: string | null },
  filter: BookFilter,
) {
  if (filter === "sent") return book.sentAt !== null;
  const isComplete =
    book.itemsCount > 0 && book.approvedCount === book.itemsCount;
  return filter === "complete" ? isComplete : !isComplete;
}

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

interface BooksListProps {
  explorer: BookExplorer;
  filter: BookFilter | null;
  onClearFilter: () => void;
  // Filtros Data/Indústria/Loja controlados pela tela (compartilhados com os
  // indicadores do painel).
  periodFilter: string;
  onPeriodChange: (v: string) => void;
  supplierFilter: string;
  onSupplierChange: (v: string) => void;
  storeFilter: string;
  onStoreChange: (v: string) => void;
}

const ALL = "__all__";

export function BooksList({
  explorer,
  filter,
  onClearFilter,
  periodFilter,
  onPeriodChange,
  supplierFilter,
  onSupplierChange,
  storeFilter,
  onStoreChange,
}: BooksListProps) {
  const { allBooks, allFolders, isLoading, mode } = explorer;
  const [selectedId, setSelectedId] = useState("");
  const [openDelete, setOpenDelete] = useState(false);
  const [view, setView] = useState<"grid" | "list">("grid");

  const [creatingIn, setCreatingIn] = useState<string | null | undefined>(
    undefined,
  );
  const [renaming, setRenaming] = useState<BookFolderRow | null>(null);
  const [moveTarget, setMoveTarget] = useState<MoveTarget | null>(null);
  const [deleting, setDeleting] = useState<BookFolderRow | null>(null);

  const moveBooks = useMoveBooks();
  const moveFolder = useMoveBookFolder();
  const updateFolder = useUpdateBookFolder();
  const toggleStar = useToggleBookStar();

  // Opções derivadas de TODOS os books (distintas, ordenadas), para o filtro
  // não mudar de opções ao trocar de pasta. Período usa a chave "ano-mês"
  // pra ordenar cronologicamente e rotula com formatPeriod.
  const periods = [
    ...new Map(
      allBooks.map((b) => [
        `${b.periodYear}-${String(b.periodMonth).padStart(2, "0")}`,
        { month: b.periodMonth, year: b.periodYear },
      ]),
    ),
  ].sort(([a], [b]) => b.localeCompare(a));
  const suppliers = [
    ...new Set(
      allBooks
        .map((b) => b.supplierName)
        .filter((name): name is string => Boolean(name)),
    ),
  ].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const stores = [...new Set(allBooks.flatMap((b) => b.storeNames))].sort(
    (a, b) => a.localeCompare(b, "pt-BR"),
  );

  const books = explorer.books.filter((book) => {
    if (filter && !matchesFilter(book, filter)) return false;
    if (
      periodFilter !== ALL &&
      `${book.periodYear}-${String(book.periodMonth).padStart(2, "0")}` !==
        periodFilter
    )
      return false;
    if (supplierFilter !== ALL && book.supplierName !== supplierFilter)
      return false;
    if (storeFilter !== ALL && !book.storeNames.includes(storeFilter))
      return false;
    return true;
  });

  const hasExtraFilters =
    periodFilter !== ALL || supplierFilter !== ALL || storeFilter !== ALL;

  const folderName = (id: string | null) =>
    id ? (allFolders.find((f) => f.id === id)?.name ?? "Books") : "Books";

  const folderSubtitle = (folder: BookFolderRow) => {
    if (mode === "search") return explorer.locationOf(folder.parentId);
    const subfolders = childrenOf(allFolders, folder.id).length;
    const booksCount = countBooksInSubtree(allFolders, allBooks, folder.id);
    return [
      subfolders > 0 && plural(subfolders, "pasta", "pastas"),
      plural(booksCount, "book", "books"),
    ]
      .filter(Boolean)
      .join(" · ");
  };

  const dropInto = (
    item: DragItem,
    destinationId: string | null,
    destinationName: string,
  ) => {
    if (item.kind === "book") {
      moveBooks.move(
        { bookIds: [item.id], folderId: destinationId },
        destinationName,
      );
      return;
    }
    // Soltar a pasta nela mesma é só um arraste desistido: sem aviso.
    if (item.id === destinationId) return;
    if (wouldCreateCycle(allFolders, item.id, destinationId)) {
      toast.error("Não dá para mover a pasta para dentro dela mesma");
      return;
    }
    moveFolder.move({ id: item.id, parentId: destinationId }, destinationName);
  };

  const folderActions: FolderActions = {
    open: explorer.openFolder,
    createIn: (parentId) => setCreatingIn(parentId),
    rename: setRenaming,
    setColor: (folder, color) => updateFolder.mutate({ id: folder.id, color }),
    move: (folder) =>
      setMoveTarget({
        kind: "folder",
        id: folder.id,
        name: folder.name,
        folderId: folder.parentId,
      }),
    remove: setDeleting,
  };

  const bookActions: BookMenuActions = {
    onMove: (bookId) => {
      const book = allBooks.find((b) => b.id === bookId);
      if (book)
        setMoveTarget({
          kind: "book",
          id: book.id,
          name: book.name,
          folderId: book.folderId,
        });
    },
    onToggleStar: (bookId, starred) => toggleStar.mutate({ bookId, starred }),
    onDelete: (bookId) => {
      setSelectedId(bookId);
      setOpenDelete(true);
    },
    onShowInLocation:
      mode === "folder"
        ? undefined
        : (bookId) =>
            explorer.openFolder(
              allBooks.find((b) => b.id === bookId)?.folderId ?? null,
            ),
  };

  const locationOf = mode === "folder" ? undefined : explorer.locationOf;
  const title =
    mode === "search"
      ? `Resultados para “${explorer.search.trim()}”`
      : mode === "starred"
        ? "Com estrela"
        : undefined;

  const emptyMessage = filter
    ? `Nenhum book em "${FILTER_LABEL[filter]}".`
    : hasExtraFilters
      ? "Nenhum book com esses filtros aqui."
      : mode === "search"
        ? "Nenhum book encontrado."
        : mode === "starred"
          ? "Nenhum book com estrela. Use a ☆ na capa para marcar os importantes."
          : explorer.currentFolderId
            ? "Esta pasta não tem books. Arraste um book até ela ou use “Mover para…”."
            : allBooks.length === 0
              ? "Nenhum book criado ainda."
              : "Todos os books estão em pastas.";

  const deletingParentName = deleting ? folderName(deleting.parentId) : "";

  return (
    <>
      {/* Caminho + busca + nova pasta */}
      <div className="flex flex-wrap items-center gap-3">
        <FolderBreadcrumb
          path={explorer.path}
          title={title}
          actions={folderActions}
          onDropItem={dropInto}
        />
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={explorer.search}
              onChange={(e) => explorer.setSearch(e.target.value)}
              placeholder="Buscar books e pastas"
              aria-label="Buscar books e pastas"
              className="h-9 w-64 rounded-full pl-9 pr-8"
            />
            {explorer.search && (
              <button
                type="button"
                aria-label="Limpar busca"
                onClick={() => explorer.setSearch("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <XIcon className="size-4" />
              </button>
            )}
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-9"
            onClick={() => setCreatingIn(explorer.currentFolderId)}
          >
            <FolderPlusIcon className="size-4" />
            Nova pasta
          </Button>
        </div>
      </div>

      {/* Estrela + filtros + Capas/Lista */}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-pressed={explorer.starredOnly}
          onClick={() => explorer.setStarredOnly(!explorer.starredOnly)}
          className={cn(
            "h-8",
            explorer.starredOnly &&
              "border-primary bg-primary/10 text-primary hover:bg-primary/15",
          )}
        >
          <StarIcon
            className={cn(
              "size-4",
              explorer.starredOnly && "fill-amber-400 text-amber-400",
            )}
          />
          Com estrela
        </Button>
        <span className="mx-1 h-6 w-px bg-border" />

        <Select value={periodFilter} onValueChange={onPeriodChange}>
          <SelectTrigger size="sm" className="w-[150px]">
            <SelectValue placeholder="Data" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Todas as datas</SelectItem>
            {periods.map(([key, { month, year }]) => (
              <SelectItem key={key} value={key}>
                {formatPeriod(month, year)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={supplierFilter} onValueChange={onSupplierChange}>
          <SelectTrigger size="sm" className="w-[170px]">
            <SelectValue placeholder="Indústria" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Todas as indústrias</SelectItem>
            {suppliers.map((name) => (
              <SelectItem key={name} value={name}>
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={storeFilter} onValueChange={onStoreChange}>
          <SelectTrigger size="sm" className="w-[170px]">
            <SelectValue placeholder="Loja" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Todas as lojas</SelectItem>
            {stores.map((name) => (
              <SelectItem key={name} value={name}>
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {hasExtraFilters && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8"
            onClick={() => {
              onPeriodChange(ALL);
              onSupplierChange(ALL);
              onStoreChange(ALL);
            }}
          >
            Limpar
          </Button>
        )}

        <div className="ml-auto inline-flex rounded-md border p-0.5">
          <Button
            type="button"
            variant={view === "grid" ? "secondary" : "ghost"}
            size="sm"
            className="h-8 gap-1.5"
            onClick={() => setView("grid")}
          >
            <LayoutGrid className="size-4" /> Capas
          </Button>
          <Button
            type="button"
            variant={view === "list" ? "secondary" : "ghost"}
            size="sm"
            className="h-8 gap-1.5"
            onClick={() => setView("list")}
          >
            <ListIcon className="size-4" /> Lista
          </Button>
        </div>
      </div>

      {filter && (
        <div className="flex items-center gap-2 text-muted-foreground text-sm">
          <span>
            Mostrando {books.length} de {explorer.books.length} —{" "}
            {FILTER_LABEL[filter]}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7"
            onClick={onClearFilter}
          >
            Limpar filtro
          </Button>
        </div>
      )}

      {explorer.folders.length > 0 && (
        <section className="flex flex-col gap-2.5">
          <h3 className="font-medium text-muted-foreground text-sm">Pastas</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
            {explorer.folders.map((folder) => (
              <FolderCard
                key={folder.id}
                folder={folder}
                subtitle={folderSubtitle(folder)}
                actions={folderActions}
                onDropItem={(item, target) =>
                  dropInto(item, target.id, target.name)
                }
              />
            ))}
          </div>
        </section>
      )}

      <section className="flex flex-col gap-2.5">
        {(explorer.folders.length > 0 || mode !== "folder") && (
          <h3 className="font-medium text-muted-foreground text-sm">
            {mode === "starred"
              ? plural(books.length, "book com estrela", "books com estrela")
              : "Books"}
          </h3>
        )}

        {view === "grid" && isLoading && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-64 rounded-xl" />
            ))}
          </div>
        )}
        {view === "grid" && !isLoading && books.length > 0 && (
          <BooksGrid
            books={books}
            actions={bookActions}
            locationOf={locationOf}
          />
        )}
        {view === "grid" && !isLoading && books.length === 0 && (
          <p className="py-12 text-center text-muted-foreground">
            {emptyMessage}
          </p>
        )}

        {view === "list" && (
          <Card>
            <CardContent className="pt-6">
              <div className="overflow-x-auto rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-10" />
                      <TableHead>Book</TableHead>
                      <TableHead className="hidden md:table-cell">
                        Indústria
                      </TableHead>
                      <TableHead>Período</TableHead>
                      <TableHead className="hidden text-center md:table-cell">
                        Fotos
                      </TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="w-12" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {isLoading &&
                      Array.from({ length: 3 }).map((_, rowIndex) => (
                        <TableRow key={rowIndex}>
                          {Array.from({ length: 7 }).map((_, cellIndex) => (
                            <TableCell key={cellIndex}>
                              <Skeleton className="h-4 w-full" />
                            </TableCell>
                          ))}
                        </TableRow>
                      ))}

                    {!isLoading && books.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={7} className="h-24 text-center">
                          {emptyMessage}
                        </TableCell>
                      </TableRow>
                    )}

                    {!isLoading &&
                      books.map((book) => (
                        <TableRow
                          key={book.id}
                          {...dragSourceProps(
                            { kind: "book", id: book.id },
                            book.name,
                          )}
                          className="cursor-grab active:cursor-grabbing"
                        >
                          <TableCell>
                            <StarToggle
                              starred={book.starred}
                              onToggle={() =>
                                bookActions.onToggleStar(book.id, !book.starred)
                              }
                              className="grid size-7 place-items-center rounded-full text-muted-foreground hover:bg-muted"
                            />
                          </TableCell>
                          <TableCell>
                            <Link
                              href={`/books/${book.id}`}
                              className="font-medium hover:underline"
                            >
                              {book.name}
                            </Link>
                            {locationOf && (
                              <span className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                                <FolderLineIcon className="size-3.5" />
                                {locationOf(book.folderId)}
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="hidden md:table-cell">
                            {book.supplierName ?? (
                              <span className="text-muted-foreground">
                                Geral
                              </span>
                            )}
                          </TableCell>
                          <TableCell>
                            {formatPeriod(book.periodMonth, book.periodYear)}
                          </TableCell>
                          <TableCell className="hidden text-center md:table-cell">
                            <span>{book.itemsCount}</span>
                            {book.rejectedCount > 0 && (
                              <span className="ml-1 font-medium text-red-600">
                                ({book.rejectedCount} reprov.)
                              </span>
                            )}
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <BookStatusBadge status={book.status} />
                              {book.sentAt && (
                                <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-emerald-700">
                                  <Send className="size-3" /> Enviado
                                </span>
                              )}
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center justify-end gap-1">
                              {book.status === "READY" && book.pdfKey && (
                                <Button asChild variant="outline" size="sm">
                                  <a
                                    href={constructUrl(book.pdfKey)}
                                    target="_blank"
                                    rel="noreferrer"
                                  >
                                    <DownloadIcon className="size-4" />
                                    PDF
                                  </a>
                                </Button>
                              )}
                              <BookActionsMenu
                                book={book}
                                actions={bookActions}
                                showPdf={false}
                              />
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        )}
      </section>

      <DeleteBookDialog
        id={selectedId}
        open={openDelete}
        onOpenChange={setOpenDelete}
      />
      <FolderFormDialog
        open={creatingIn !== undefined}
        onOpenChange={(open) => {
          if (!open) setCreatingIn(undefined);
        }}
        parentId={creatingIn ?? null}
      />
      <FolderFormDialog
        open={!!renaming}
        onOpenChange={(open) => {
          if (!open) setRenaming(null);
        }}
        folder={renaming ?? undefined}
      />
      <MoveToDialog
        target={moveTarget}
        folders={allFolders}
        onOpenChange={(open) => {
          if (!open) setMoveTarget(null);
        }}
        onConfirm={(destinationId, destinationName) => {
          if (!moveTarget) return;
          if (moveTarget.kind === "book") {
            moveBooks.move(
              { bookIds: [moveTarget.id], folderId: destinationId },
              destinationName,
            );
          } else {
            moveFolder.move(
              { id: moveTarget.id, parentId: destinationId },
              destinationName,
            );
          }
          setMoveTarget(null);
        }}
      />
      <DeleteFolderDialog
        folder={deleting}
        parentName={deletingParentName}
        booksInside={
          deleting
            ? allBooks.filter((b) => b.folderId === deleting.id).length
            : 0
        }
        foldersInside={
          deleting ? childrenOf(allFolders, deleting.id).length : 0
        }
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        onDeleted={() => {
          // Excluiu a pasta aberta pelo ▾ do caminho: volta para a de cima.
          if (deleting && explorer.currentFolderId === deleting.id) {
            explorer.openFolder(deleting.parentId);
          }
        }}
      />
    </>
  );
}
