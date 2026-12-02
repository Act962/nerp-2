import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/db";
import { z } from "zod";

// Excluir pasta NUNCA apaga book: subpastas e books sobem para a pasta de
// cima (ou para a raiz), na mesma transação.
export const deleteBookFolder = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({ id: z.string() }))
  .output(z.object({ id: z.string() }))
  .handler(async ({ input, context, errors }) => {
    const folder = await prisma.bookFolder.findFirst({
      where: { id: input.id, organizationId: context.org.id },
      select: { id: true, parentId: true },
    });
    if (!folder) throw errors.NOT_FOUND({ message: "Pasta não encontrada" });

    await prisma.$transaction([
      prisma.bookFolder.updateMany({
        where: { parentId: folder.id, organizationId: context.org.id },
        data: { parentId: folder.parentId },
      }),
      prisma.book.updateMany({
        where: { folderId: folder.id, organizationId: context.org.id },
        data: { folderId: folder.parentId },
      }),
      prisma.bookFolder.delete({ where: { id: folder.id } }),
    ]);
    return { id: folder.id };
  });
