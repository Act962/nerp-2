import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/db";
import { z } from "zod";

// Move books para uma pasta (null = raiz). Aceita lista para a seleção
// múltipla; devolve a pasta anterior de cada um para o "Desfazer".
export const moveBooks = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      bookIds: z.array(z.string()).min(1).max(200),
      folderId: z.string().nullable(),
    }),
  )
  .output(
    z.object({
      moved: z.array(
        z.object({ id: z.string(), previousFolderId: z.string().nullable() }),
      ),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    if (input.folderId) {
      const folder = await prisma.bookFolder.findFirst({
        where: { id: input.folderId, organizationId: context.org.id },
        select: { id: true },
      });
      if (!folder) throw errors.NOT_FOUND({ message: "Pasta não encontrada" });
    }

    const books = await prisma.book.findMany({
      where: { id: { in: input.bookIds }, organizationId: context.org.id },
      select: { id: true, folderId: true },
    });
    if (books.length !== new Set(input.bookIds).size) {
      throw errors.NOT_FOUND({ message: "Book não encontrado" });
    }

    await prisma.book.updateMany({
      where: {
        id: { in: books.map((b) => b.id) },
        organizationId: context.org.id,
      },
      data: { folderId: input.folderId },
    });
    return {
      moved: books.map((b) => ({ id: b.id, previousFolderId: b.folderId })),
    };
  });
