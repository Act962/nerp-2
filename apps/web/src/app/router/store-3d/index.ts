import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import {
  lojaProdutoSchema,
  lojaV1Schema,
} from "@/features/store-3d/domain/loja-v1";
import { fichaDoProdutoDaEquipe } from "@/features/store-3d/server/ficha-do-produto";
import { montarLojaDaEquipe } from "@/features/store-3d/server/montar-loja";
import prisma from "@/lib/db";
import { requireMemberPermission } from "@/lib/org-access";
import { z } from "zod";

// Loja 3D da equipe (specs/loja-3d-equipe.md): com sessão, sempre na organização dela.
const procedure = base.use(requireAuthMiddleware).use(requireOrgMiddleware);

async function storeOfOrg(organizationId: string, storeId: string) {
  return prisma.store.findFirst({
    where: { id: storeId, organizationId },
    select: { id: true, name: true },
  });
}

export const staffStore = procedure
  .input(z.object({ storeId: z.string() }))
  .output(
    z.discriminatedUnion("status", [
      z.object({ status: z.literal("ok"), loja: lojaV1Schema }),
      z.object({
        status: z.literal("indisponivel"),
        reason: z.enum(["catalogo", "desligada", "sem-mapa"]),
      }),
    ]),
  )
  .handler(async ({ input, context, errors }) => {
    await requireMemberPermission(context, ["estoque"]);
    if (!(await storeOfOrg(context.org.id, input.storeId)))
      throw errors.NOT_FOUND({ message: "Loja não encontrada" });
    const result = await montarLojaDaEquipe(context.org.id, input.storeId);
    return "loja" in result
      ? { status: "ok" as const, loja: result.loja }
      : { status: "indisponivel" as const, reason: result.indisponivel };
  });

/** Ficha de um produto da loja para a equipe: só o produto clicado, sem montar a loja inteira. */
export const staffProduct = procedure
  .input(z.object({ storeId: z.string(), productId: z.string() }))
  .output(lojaProdutoSchema.nullable())
  .handler(async ({ input, context, errors }) => {
    await requireMemberPermission(context, ["estoque", "lojas"]);
    if (!(await storeOfOrg(context.org.id, input.storeId)))
      throw errors.NOT_FOUND({ message: "Loja não encontrada" });
    return fichaDoProdutoDaEquipe(
      context.org.id,
      input.storeId,
      input.productId,
    );
  });

/**
 * Pedido de reposição da prateleira (D-4): tarefa `REPOSICAO` no WMS da loja (sem WMS, na planta da loja). O preço
 * ajustado é só sugestão, nas observações: nada muda de preço sozinho.
 */
export const requestRestock = procedure
  .input(
    z.object({
      storeId: z.string(),
      productId: z.string(),
      quantity: z.number().positive().max(100_000),
      suggestedPrice: z.number().positive().max(1_000_000).nullable(),
      location: z.string().trim().max(120).nullable(),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    await requireMemberPermission(context, ["estoque-repor"]);
    const organizationId = context.org.id;
    const store = await storeOfOrg(organizationId, input.storeId);
    if (!store) throw errors.NOT_FOUND({ message: "Loja não encontrada" });
    const product = await prisma.product.findFirst({
      where: { id: input.productId, organizationId },
      select: { id: true, salePrice: true },
    });
    if (!product) throw errors.NOT_FOUND({ message: "Produto não encontrado" });
    const floorPlan =
      (await prisma.floorPlan.findFirst({
        where: { organizationId, storeId: store.id, purpose: "WMS" },
        orderBy: { createdAt: "asc" },
        select: { id: true },
      })) ??
      (await prisma.floorPlan.findFirst({
        where: { organizationId, storeId: store.id, purpose: "LOJA" },
        orderBy: { createdAt: "asc" },
        select: { id: true },
      }));
    if (!floorPlan)
      throw errors.BAD_REQUEST({
        message: "A loja não tem planta nem WMS para receber a tarefa.",
      });
    const priceNote =
      input.suggestedPrice !== null
        ? ` Preço sugerido: ${input.suggestedPrice.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} (tabela ${Number(product.salePrice).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}).`
        : "";
    const task = await prisma.warehouseTask.create({
      data: {
        organizationId,
        floorPlanId: floorPlan.id,
        type: "REPOSICAO",
        productId: product.id,
        quantity: input.quantity,
        toAddress: input.location
          ? `Loja · ${input.location}`
          : `Loja ${store.name}`,
        notes: `Pedido pela Loja 3D (${store.name}).${priceNote}`,
        createdById: context.user.id,
      },
      select: { id: true },
    });
    return { taskId: task.id };
  });

export const store3dRouter = {
  staff: staffStore,
  staffProduct,
  requestRestock,
};
