import { describe, expect, it } from "vitest";
import {
  childrenOf,
  countBooksInSubtree,
  flattenTree,
  normalizeSearch,
  pathTo,
  subtreeIds,
  wouldCreateCycle,
} from "./book-folders";

// Pepsico
// ├─ Contratos
// │  └─ 2026
// └─ Ponto extra
// Gallo
const folders = [
  { id: "pep", parentId: null, name: "Pepsico" },
  { id: "con", parentId: "pep", name: "Contratos" },
  { id: "c26", parentId: "con", name: "2026" },
  { id: "pex", parentId: "pep", name: "Ponto extra" },
  { id: "gal", parentId: null, name: "Gallo" },
];

describe("book-folders", () => {
  it("lista filhos diretos ordenados por nome", () => {
    expect(childrenOf(folders, null).map((f) => f.id)).toEqual(["gal", "pep"]);
    expect(childrenOf(folders, "pep").map((f) => f.id)).toEqual(["con", "pex"]);
  });

  it("monta o caminho da raiz até a pasta", () => {
    expect(pathTo(folders, "c26").map((f) => f.name)).toEqual([
      "Pepsico",
      "Contratos",
      "2026",
    ]);
    expect(pathTo(folders, null)).toEqual([]);
    expect(pathTo(folders, "nao-existe")).toEqual([]);
  });

  it("não entra em laço com dado corrompido", () => {
    const loop = [
      { id: "a", parentId: "b", name: "A" },
      { id: "b", parentId: "a", name: "B" },
    ];
    expect(pathTo(loop, "a")).toHaveLength(2);
  });

  it("acha a subárvore", () => {
    expect([...subtreeIds(folders, "pep")].sort()).toEqual([
      "c26",
      "con",
      "pep",
      "pex",
    ]);
  });

  it("barra mover a pasta para dentro dela mesma ou de uma descendente", () => {
    expect(wouldCreateCycle(folders, "pep", "pep")).toBe(true);
    expect(wouldCreateCycle(folders, "pep", "c26")).toBe(true);
    expect(wouldCreateCycle(folders, "con", "gal")).toBe(false);
    expect(wouldCreateCycle(folders, "con", null)).toBe(false);
  });

  it("conta books da pasta com as subpastas", () => {
    const books = [
      { folderId: "pep" },
      { folderId: "c26" },
      { folderId: "pex" },
      { folderId: "gal" },
      { folderId: null },
    ];
    expect(countBooksInSubtree(folders, books, "pep")).toBe(3);
    expect(countBooksInSubtree(folders, books, "con")).toBe(1);
  });

  it("achata a árvore com profundidade", () => {
    expect(
      flattenTree(folders).map(({ folder, depth }) => `${depth}:${folder.id}`),
    ).toEqual(["0:gal", "0:pep", "1:con", "2:c26", "1:pex"]);
  });

  it("normaliza a busca sem acento e caixa", () => {
    expect(normalizeSearch("  Execuções ")).toBe("execucoes");
  });
});
