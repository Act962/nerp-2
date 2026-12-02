import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/db";
import { requireMemberPermission } from "@/lib/org-access";
import { z } from "zod";
import { applyOwnPath, resolveHierarchy } from "./hierarchy";

export const duplicateCategory = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({
    method: "POST",
    path: "/category/{id}/duplicate",
    summary: "Duplicar categoria",
    tags: ["Category"],
  })
  .input(
    z.object({
      id: z.string(),
    }),
  )
  .output(
    z.object({
      id: z.string(),
      categoryName: z.string(),
    }),
  )
  .handler(async ({ errors, input, context }) => {
    await requireMemberPermission(context, ["produtos"], {
      allowIntegration: true,
    });
    // Escopado por org: sem o filtro, duplicava categoria de outra empresa.
    const category = await prisma.category.findFirst({
      where: { id: input.id, organizationId: context.org.id },
    });
    if (!category) {
      throw errors.NOT_FOUND({ message: "Categoria não encontrada." });
    }

    const { level, path: parentPath } = await resolveHierarchy(
      category.parentId,
      context.org.id,
    );
    const duplicated = await prisma.category.create({
      data: {
        ...category,
        id: undefined,
        slug: `${category.slug}-${Date.now()}`,
        order: category.order + 1,
        level,
        path: null,
      },
    });
    // O caminho copiado apontaria para a categoria original no filtro em cascata.
    await applyOwnPath(duplicated.id, parentPath);

    return {
      id: duplicated.id,
      categoryName: duplicated.name,
    };
  });
