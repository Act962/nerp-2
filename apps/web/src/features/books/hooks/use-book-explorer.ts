"use client";

import { parseAsString, useQueryState } from "nuqs";
import { useMemo, useState } from "react";
import {
  childrenOf,
  normalizeSearch,
  pathTo,
  subtreeIds,
} from "../lib/book-folders";
import { useBookFolders, useBooks } from "./use-books";

export type BookRow = ReturnType<typeof useBooks>["books"][number];
export type BookFolderRow = ReturnType<
  typeof useBookFolders
>["folders"][number];

export type ExplorerMode = "folder" | "starred" | "search";

// Estado do explorador de /books: pasta aberta (na URL, para o link ser
// compartilhável e o voltar do navegador funcionar), busca e "Com estrela".
// Devolve o que a grade mostra e o escopo dos contadores do topo.
export function useBookExplorer() {
  const { books: allBooks, isLoading } = useBooks();
  const { folders, isLoading: foldersLoading } = useBookFolders();
  const [folderParam, setFolderParam] = useQueryState(
    "pasta",
    parseAsString.withDefault(""),
  );
  const [search, setSearch] = useState("");
  const [starredOnly, setStarredOnly] = useState(false);

  // Pasta que sumiu (excluída por outra pessoa, link velho) cai na raiz. Até
  // as pastas carregarem, confia na URL para não piscar a raiz.
  const currentFolderId =
    folderParam && (foldersLoading || folders.some((f) => f.id === folderParam))
      ? folderParam
      : null;

  const term = normalizeSearch(search);
  const mode: ExplorerMode = term
    ? "search"
    : starredOnly
      ? "starred"
      : "folder";

  const derived = useMemo(() => {
    const locationOf = (folderId: string | null) =>
      ["Books", ...pathTo(folders, folderId).map((f) => f.name)].join(" › ");

    if (mode === "search") {
      const matches = (text: string | null) =>
        !!text && normalizeSearch(text).includes(term);
      const books = allBooks.filter(
        (b) => matches(b.name) || matches(b.supplierName),
      );
      return {
        books,
        folders: folders
          .filter((f) => matches(f.name))
          .sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
        // Na busca e na estrela, contadores = o que está na tela.
        counterBooks: books,
        locationOf,
      };
    }
    if (mode === "starred") {
      const books = allBooks.filter((b) => b.starred);
      return { books, folders: [], counterBooks: books, locationOf };
    }
    // Grade = conteúdo direto da pasta (como o Drive); contadores = pasta
    // inteira, com subpastas.
    const inSubtree = currentFolderId
      ? subtreeIds(folders, currentFolderId)
      : null;
    return {
      books: allBooks.filter((b) => b.folderId === currentFolderId),
      folders: childrenOf(folders, currentFolderId),
      counterBooks: inSubtree
        ? allBooks.filter((b) => b.folderId && inSubtree.has(b.folderId))
        : allBooks,
      locationOf,
    };
  }, [mode, term, allBooks, folders, currentFolderId]);

  const openFolder = (id: string | null) => {
    setSearch("");
    setStarredOnly(false);
    setFolderParam(id ?? "");
  };

  return {
    allBooks,
    allFolders: folders,
    isLoading,
    mode,
    currentFolderId,
    path: pathTo(folders, currentFolderId),
    openFolder,
    search,
    // Busca e "Com estrela" se excluem: a busca olha tudo, então deixar o
    // chip aceso durante ela mentiria sobre o que está na tela.
    setSearch: (text: string) => {
      setSearch(text);
      if (text.trim()) setStarredOnly(false);
    },
    starredOnly,
    setStarredOnly: (on: boolean) => {
      setStarredOnly(on);
      if (on) setSearch("");
    },
    ...derived,
  };
}

export type BookExplorer = ReturnType<typeof useBookExplorer>;
