// Árvore de pastas de books. Funções puras: o servidor usa para barrar ciclo
// ao mover pasta, e a tela para o caminho, a árvore do "Mover para…" e as
// contagens dos cartões.

export const FOLDER_COLORS = [
  "gray",
  "blue",
  "red",
  "amber",
  "green",
  "cyan",
  "violet",
  "pink",
] as const;

export type FolderColor = (typeof FOLDER_COLORS)[number];

export interface FolderNode {
  id: string;
  parentId: string | null;
  name: string;
}

export function childrenOf<T extends FolderNode>(
  folders: T[],
  parentId: string | null,
): T[] {
  return folders
    .filter((f) => f.parentId === parentId)
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

// Da raiz até a pasta (inclusive). Pasta inexistente → caminho vazio. O
// `seen` protege contra um ciclo que só existiria com dado corrompido.
export function pathTo<T extends FolderNode>(
  folders: T[],
  folderId: string | null,
): T[] {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const path: T[] = [];
  const seen = new Set<string>();
  let cur = folderId ? byId.get(folderId) : undefined;
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    path.unshift(cur);
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
  }
  return path;
}

// A pasta e todas as que estão abaixo dela.
export function subtreeIds(
  folders: FolderNode[],
  folderId: string,
): Set<string> {
  const ids = new Set([folderId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const f of folders) {
      if (f.parentId && ids.has(f.parentId) && !ids.has(f.id)) {
        ids.add(f.id);
        grew = true;
      }
    }
  }
  return ids;
}

// Mover `folderId` para dentro de `targetParentId` criaria ciclo? (destino é
// ela mesma ou uma descendente). Raiz (null) nunca cria.
export function wouldCreateCycle(
  folders: FolderNode[],
  folderId: string,
  targetParentId: string | null,
): boolean {
  if (targetParentId === null) return false;
  return subtreeIds(folders, folderId).has(targetParentId);
}

// Books da pasta contando as subpastas — é o número do cartão da pasta e o
// escopo dos contadores do topo.
export function countBooksInSubtree(
  folders: FolderNode[],
  books: { folderId: string | null }[],
  folderId: string,
): number {
  const ids = subtreeIds(folders, folderId);
  return books.filter((b) => b.folderId !== null && ids.has(b.folderId)).length;
}

// Árvore achatada em ordem de exibição (pai antes dos filhos, irmãos por
// nome), com a profundidade para recuar no "Mover para…".
export function flattenTree<T extends FolderNode>(
  folders: T[],
): { folder: T; depth: number }[] {
  const out: { folder: T; depth: number }[] = [];
  const walk = (parentId: string | null, depth: number) => {
    for (const f of childrenOf(folders, parentId)) {
      out.push({ folder: f, depth });
      walk(f.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

export function normalizeSearch(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}
