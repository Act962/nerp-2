import { call } from "@orpc/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createBookFolder } from "@/app/router/book-folder/create";
import { deleteBookFolder } from "@/app/router/book-folder/delete";
import { listBookFolders } from "@/app/router/book-folder/list";
import { moveBookFolder } from "@/app/router/book-folder/move";
import { updateBookFolder } from "@/app/router/book-folder/update";
import { moveBooks } from "@/app/router/book/move";
import { toggleBookStar } from "@/app/router/book/toggle-star";
import type { Organization, User } from "@/generated/prisma/client";
import prisma from "@/lib/db";
import {
  createMember,
  createOrg,
  createUser,
  resetDb,
  s2sContext,
} from "./helpers";

// Pastas e estrelas de books: escopo por organização é manual em cada
// handler. Duas orgs, dados nas duas, e a A nunca alcança nada da B.
describe("bookFolder.* + book.move + book.toggleStar", () => {
  let orgA: Organization;
  let orgB: Organization;
  let userA: User;
  let folderA: string;
  let folderB: string;
  let bookA: string;
  let bookB: string;

  const ctxA = () => ({ context: s2sContext(userA, orgA) });

  beforeAll(async () => {
    await resetDb();

    orgA = await createOrg("Rede A");
    orgB = await createOrg("Rede B");
    userA = await createUser();
    const userB = await createUser();
    await createMember(userA, orgA);
    await createMember(userB, orgB);

    const [fA, fB] = await Promise.all([
      prisma.bookFolder.create({
        data: {
          organizationId: orgA.id,
          name: "Pasta da A",
          createdById: userA.id,
        },
      }),
      prisma.bookFolder.create({
        data: {
          organizationId: orgB.id,
          name: "Pasta da B",
          createdById: userB.id,
        },
      }),
    ]);
    folderA = fA.id;
    folderB = fB.id;

    const [bA, bB] = await Promise.all([
      prisma.book.create({
        data: {
          organizationId: orgA.id,
          name: "Book da A",
          periodMonth: 11,
          periodYear: 2026,
          createdById: userA.id,
        },
      }),
      prisma.book.create({
        data: {
          organizationId: orgB.id,
          name: "Book da B",
          periodMonth: 11,
          periodYear: 2026,
          createdById: userB.id,
          folderId: folderB,
        },
      }),
    ]);
    bookA = bA.id;
    bookB = bB.id;
  });

  afterAll(resetDb);

  it("lista só as pastas da organização do contexto", async () => {
    const { folders } = await call(listBookFolders, {}, ctxA());
    expect(folders.map((f) => f.name)).toEqual(["Pasta da A"]);
  });

  it("não cria pasta dentro de pasta de outra organização", async () => {
    await expect(
      call(createBookFolder, { name: "Intrusa", parentId: folderB }, ctxA()),
    ).rejects.toThrow(/não encontrada/i);
  });

  it("não renomeia, move nem exclui pasta de outra organização", async () => {
    await expect(
      call(updateBookFolder, { id: folderB, name: "Hackeada" }, ctxA()),
    ).rejects.toThrow(/não encontrada/i);
    await expect(
      call(moveBookFolder, { id: folderB, parentId: null }, ctxA()),
    ).rejects.toThrow(/não encontrada/i);
    await expect(
      call(moveBookFolder, { id: folderA, parentId: folderB }, ctxA()),
    ).rejects.toThrow(/não encontrada/i);
    await expect(
      call(deleteBookFolder, { id: folderB }, ctxA()),
    ).rejects.toThrow(/não encontrada/i);

    const intact = await prisma.bookFolder.findUniqueOrThrow({
      where: { id: folderB },
    });
    expect(intact.name).toBe("Pasta da B");
  });

  it("não move book de outra organização nem para pasta dela", async () => {
    await expect(
      call(moveBooks, { bookIds: [bookB], folderId: null }, ctxA()),
    ).rejects.toThrow(/não encontrado/i);
    await expect(
      call(moveBooks, { bookIds: [bookA], folderId: folderB }, ctxA()),
    ).rejects.toThrow(/não encontrada/i);

    const b = await prisma.book.findUniqueOrThrow({ where: { id: bookB } });
    expect(b.folderId).toBe(folderB);
  });

  it("não dá estrela em book de outra organização", async () => {
    await expect(
      call(toggleBookStar, { bookId: bookB, starred: true }, ctxA()),
    ).rejects.toThrow(/não encontrado/i);
    expect(await prisma.bookStar.count({ where: { bookId: bookB } })).toBe(0);
  });

  it("barra mover a pasta para dentro de uma descendente", async () => {
    const { id: child } = await call(
      createBookFolder,
      { name: "Filha", parentId: folderA },
      ctxA(),
    );
    await expect(
      call(moveBookFolder, { id: folderA, parentId: child }, ctxA()),
    ).rejects.toThrow(/dentro dela mesma/i);
  });

  it("excluir pasta sobe subpastas e books um nível, sem apagar book", async () => {
    const { id: parent } = await call(
      createBookFolder,
      { name: "Mãe", parentId: null },
      ctxA(),
    );
    const { id: doomed } = await call(
      createBookFolder,
      { name: "Vai sumir", parentId: parent },
      ctxA(),
    );
    const { id: grandchild } = await call(
      createBookFolder,
      { name: "Neta", parentId: doomed },
      ctxA(),
    );
    await call(moveBooks, { bookIds: [bookA], folderId: doomed }, ctxA());

    await call(deleteBookFolder, { id: doomed }, ctxA());

    const book = await prisma.book.findUniqueOrThrow({ where: { id: bookA } });
    const neta = await prisma.bookFolder.findUniqueOrThrow({
      where: { id: grandchild },
    });
    expect(book.folderId).toBe(parent);
    expect(neta.parentId).toBe(parent);
  });
});
