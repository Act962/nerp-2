import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { wouldCreateCycle } from "@/features/books/lib/book-folders";
import prisma from "@/lib/db";
import { z } from "zod";

export const moveBookFolder = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({ id: z.string(), parentId: z.string().nullable() }))
  .output(z.object({ id: z.string(), previousParentId: z.string().nullable() }))
  .handler(async ({ input, context, errors }) => {
    const folders = await prisma.bookFolder.findMany({
      where: { organizationId: context.org.id },
      select: { id: true, parentId: true, name: true },
    });
    const folder = folders.find((f) => f.id === input.id);
    if (!folder) throw errors.NOT_FOUND({ message: "Pasta não encontrada" });
    if (input.parentId && !folders.some((f) => f.id === input.parentId)) {
      throw errors.NOT_FOUND({ message: "Pasta de destino não encontrada" });
    }
    if (wouldCreateCycle(folders, folder.id, input.parentId)) {
      throw errors.BAD_REQUEST({
        message: "Não dá para mover a pasta para dentro dela mesma",
      });
    }

    await prisma.bookFolder.update({
      where: { id: folder.id },
      data: { parentId: input.parentId },
    });
    return { id: folder.id, previousParentId: folder.parentId };
  });
