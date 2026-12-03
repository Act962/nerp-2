import { base } from "@/app/middlewares/base";
import prisma from "@/lib/db";
import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { z } from "zod";

export const deleteCategory = base
  .use(requireAuthMiddleware)
  // Antes não havia org nem checagem válida (procurava um PRODUTO com o id da
  // categoria, sem `await`): qualquer usuário autenticado apagava categoria —
  // e, pelo cascade, as subcategorias — de outra empresa sabendo o id.
  .use(requireOrgMiddleware)
  .route({
    method: "DELETE",
    path: "/category/:id",
    summary: "Delete a category",
    tags: ["Category"],
  })
  .input(
    z.object({
      id: z.string(),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    const category = await prisma.category.findFirst({
      where: { id: input.id, organizationId: context.org.id },
      select: { id: true },
    });

    if (!category) {
      throw errors.NOT_FOUND({ message: "Categoria não encontrada." });
    }

    await prisma.category.delete({
      where: {
        id: category.id,
      },
    });
  });
