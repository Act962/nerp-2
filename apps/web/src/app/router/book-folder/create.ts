import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/db";
import { z } from "zod";
import { folderColorSchema, folderNameSchema } from "./_shared";

export const createBookFolder = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      name: folderNameSchema,
      parentId: z.string().nullable(),
      color: folderColorSchema.nullable().optional(),
    }),
  )
  .output(z.object({ id: z.string() }))
  .handler(async ({ input, context, errors }) => {
    if (input.parentId) {
      const parent = await prisma.bookFolder.findFirst({
        where: { id: input.parentId, organizationId: context.org.id },
        select: { id: true },
      });
      if (!parent) throw errors.NOT_FOUND({ message: "Pasta não encontrada" });
    }

    const folder = await prisma.bookFolder.create({
      data: {
        organizationId: context.org.id,
        parentId: input.parentId,
        name: input.name,
        color: input.color ?? null,
        createdById: context.user.id,
      },
      select: { id: true },
    });
    return { id: folder.id };
  });
