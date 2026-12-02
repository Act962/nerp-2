import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/db";
import { z } from "zod";

// Lista achatada: a árvore é pequena e a tela monta caminho e contagens a
// partir dela e do book.list, sem outra ida ao servidor por pasta aberta.
export const listBookFolders = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({}))
  .handler(async ({ context }) => {
    const folders = await prisma.bookFolder.findMany({
      where: { organizationId: context.org.id },
      orderBy: { name: "asc" },
      select: { id: true, parentId: true, name: true, color: true },
    });
    return { folders };
  });
