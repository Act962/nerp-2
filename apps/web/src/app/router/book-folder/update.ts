import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/db";
import { z } from "zod";
import { folderColorSchema, folderNameSchema } from "./_shared";

// Renomear e trocar a cor. Mudar de lugar é `move`, que valida ciclo.
export const updateBookFolder = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      id: z.string(),
      name: folderNameSchema.optional(),
      color: folderColorSchema.nullable().optional(),
    }),
  )
  .output(z.object({ id: z.string() }))
  .handler(async ({ input, context, errors }) => {
    const folder = await prisma.bookFolder.findFirst({
      where: { id: input.id, organizationId: context.org.id },
      select: { id: true },
    });
    if (!folder) throw errors.NOT_FOUND({ message: "Pasta não encontrada" });

    await prisma.bookFolder.update({
      where: { id: folder.id },
      data: { name: input.name, color: input.color },
    });
    return { id: folder.id };
  });
