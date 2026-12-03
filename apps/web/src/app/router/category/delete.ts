import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/db";
import { requireMemberPermission } from "@/lib/org-access";
import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { z } from "zod";

export const deleteCategory = base
  .use(requireAuthMiddleware)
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
    await requireMemberPermission(context, ["produtos"], {
      allowIntegration: true,
    });
    // `deleteMany` com organizationId: sem o filtro, qualquer pessoa logada
    // apagava categoria (e as subcategorias dela) de outra empresa.
    const { count } = await prisma.category.deleteMany({
      where: { id: input.id, organizationId: context.org.id },
    });
    if (count === 0) {
      throw errors.NOT_FOUND({ message: "Categoria não encontrada." });
    }
  });
