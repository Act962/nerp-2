import prisma from "@/lib/db";
import { z } from "zod";
import { base } from "@/app/middlewares/base";
import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { requireOrgMiddleware } from "@/app/middlewares/org";

export const deleteProduct = base
  .use(requireAuthMiddleware)
  // Sem a org e o `findFirst` escopado, qualquer usuário autenticado apagava
  // produto de outra empresa sabendo o id (IDOR, mesmo caso de `90cd7d6`).
  .use(requireOrgMiddleware)
  .route({
    method: "DELETE",
    summary: "Deletar um produto",
    tags: ["products"],
  })
  .input(
    z.object({
      productId: z.string(),
    }),
  )
  .output(
    z.object({
      productId: z.string(),
      productName: z.string(),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    const productExists = await prisma.product.findFirst({
      where: { id: input.productId, organizationId: context.org.id },
      select: { id: true, name: true },
    });

    if (!productExists) {
      throw errors.BAD_REQUEST({
        message: "Produto não existe",
      });
    }

    await prisma.product.delete({
      where: {
        id: productExists.id,
      },
    });

    return {
      productId: productExists.id,
      productName: productExists.name,
    };
  });
