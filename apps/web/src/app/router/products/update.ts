import prisma from "@/lib/db";
import { requireMemberPermission } from "@/lib/org-access";
import { z } from "zod";
import { base } from "@/app/middlewares/base";
import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { ProductUnit } from "@/generated/prisma/enums";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { inngest, shopperPriceChanged } from "@/lib/inngest/client";

// `undefined` mantém o valor gravado; `null` limpa. Sem a distinção, salvar o
// produto sem mexer no desconto apagaria a promoção.
function toDate(value: string | null | undefined): Date | null | undefined {
  if (value === undefined || value === null) return value;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

export const updateProduct = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({
    method: "POST",
    summary: "Criar um novo produto",
    tags: ["products"],
  })
  .input(
    z
      .object({
        // Informações básicas
        id: z.string(),
        name: z.string().min(1).optional(),
        categoryId: z.string().optional(),
        description: z.string().optional(),
        sku: z.string().optional(),
        barcode: z.string().optional(),
        unit: z.enum(ProductUnit).default(ProductUnit.UN).optional(),

        // Preços
        costPrice: z.number().min(0).optional(),
        salePrice: z.number().min(0).optional(),
        promotionalPrice: z.number().optional(),

        // Desconto promocional (global, com vigência). Datas em ISO; `null`
        // limpa o campo, `undefined` mantém o que está gravado.
        discountPercent: z.number().min(0).max(100).nullable().optional(),
        discountStartsAt: z.string().nullable().optional(),
        discountEndsAt: z.string().nullable().optional(),

        // Sem `.default()` nos campos abaixo: numa atualização parcial (S2S
        // `products:rw`), campo que não veio fica como está — o default
        // reativava produto, tirava o destaque e zerava o estoque mínimo.
        minStock: z.number().optional(),
        maxStock: z.number().optional(),
        location: z.string().optional(),

        // Imagens. Sem `images` a galeria fica como está: o formulário de
        // edição não tem o campo, e o `.default([])` antigo apagava a galeria
        // a cada salvamento.
        images: z.array(z.string()).optional(),
        thumbnail: z.string().optional(),

        // Dimensões e peso
        weight: z.number().optional(),
        length: z.number().optional(),
        width: z.number().optional(),
        height: z.number().optional(),

        // Controle
        isActive: z.boolean().optional(),
        isFeatured: z.boolean().optional(),
        trackStock: z.boolean().optional(),
        allowNegative: z.boolean().optional(),

        // KDS — tempo médio de preparo (min)
        prepTimeMinutes: z.number().int().positive().nullable().optional(),

        supplierId: z.string().nullable().optional(),

        // Cadastro fiscal (Fase B). Todos opcionais.
        ncm: z.string().nullable().optional(),
        cest: z.string().nullable().optional(),
        cfop: z.string().nullable().optional(),
        origem: z.string().nullable().optional(),
        cstIcms: z.string().nullable().optional(),
        cstPis: z.string().nullable().optional(),
        cstCofins: z.string().nullable().optional(),
        aliqIcms: z.number().nullable().optional(),
        aliqPis: z.number().nullable().optional(),
        aliqCofins: z.number().nullable().optional(),
        cClassTrib: z.string().nullable().optional(),
      })
      // Promoção sem fim vira preço permanente por esquecimento — foi o que a
      // validade veio evitar.
      .refine(
        (data) =>
          !data.discountPercent ||
          data.discountPercent <= 0 ||
          !!data.discountEndsAt,
        {
          message: "Informe até quando o desconto vale",
          path: ["discountEndsAt"],
        },
      )
      .refine(
        (data) =>
          !data.discountStartsAt ||
          !data.discountEndsAt ||
          new Date(data.discountStartsAt) <= new Date(data.discountEndsAt),
        {
          message: "O início não pode ser depois do fim",
          path: ["discountEndsAt"],
        },
      ),
  )
  .output(
    z.object({
      id: z.string(),
      name: z.string(),
      slug: z.string(),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    await requireMemberPermission(context, ["produtos"], {
      allowIntegration: true,
    });
    // `findFirst` com organizationId, não `findUnique` por id: sem o filtro,
    // qualquer usuário autenticado editaria produto de outra org (IDOR).
    const productExists = await prisma.product.findFirst({
      where: {
        id: input.id,
        organizationId: context.org.id,
      },
    });

    if (!productExists) {
      throw errors.BAD_REQUEST({
        message: "Produto não encontrado!",
      });
    }

    // Categoria e fornecedor vêm da entrada: sem conferir a org, o produto
    // ficaria ligado ao cadastro de outra empresa (e mostraria o nome dele).
    if (input.categoryId) {
      const category = await prisma.category.findFirst({
        where: { id: input.categoryId, organizationId: context.org.id },
        select: { id: true },
      });
      if (!category) {
        throw errors.NOT_FOUND({ message: "Categoria não encontrada" });
      }
    }
    if (input.supplierId) {
      const supplier = await prisma.supplier.findFirst({
        where: { id: input.supplierId, organizationId: context.org.id },
        select: { id: true },
      });
      if (!supplier) {
        throw errors.NOT_FOUND({ message: "Indústria não encontrada" });
      }
    }

    // Criar o produto
    const product = await prisma.product.update({
      where: {
        id: input.id,
      },
      data: {
        name: input.name,
        categoryId: input.categoryId === "" ? null : input.categoryId,
        description: input.description,
        sku: input.sku,
        barcode: input.barcode,
        unit: input.unit,
        costPrice: input.costPrice,
        salePrice: input.salePrice,
        promotionalPrice: input.promotionalPrice,
        discountPercent: input.discountPercent,
        discountStartsAt: toDate(input.discountStartsAt),
        discountEndsAt: toDate(input.discountEndsAt),
        minStock: input.minStock,
        maxStock: input.maxStock,
        ...(input.images !== undefined && { images: input.images }),
        // Só recalcula a foto principal quando a foto ou a galeria vieram.
        ...((input.thumbnail !== undefined || input.images !== undefined) && {
          thumbnail: input.thumbnail || input.images?.[0] || "",
        }),
        weight: input.weight,
        length: input.length,
        width: input.width,
        height: input.height,
        isActive: input.isActive,
        isFeatured: input.isFeatured,
        trackStock: input.trackStock,
        prepTimeMinutes: input.prepTimeMinutes,
        supplierId: input.supplierId === "" ? null : input.supplierId,
        ncm: input.ncm ?? undefined,
        cest: input.cest ?? undefined,
        cfop: input.cfop ?? undefined,
        origem: input.origem ?? undefined,
        cstIcms: input.cstIcms ?? undefined,
        cstPis: input.cstPis ?? undefined,
        cstCofins: input.cstCofins ?? undefined,
        aliqIcms: input.aliqIcms ?? undefined,
        aliqPis: input.aliqPis ?? undefined,
        aliqCofins: input.aliqCofins ?? undefined,
        cClassTrib: input.cClassTrib ?? undefined,
      },
    });

    // Preço efetivo (promo ?? venda) caiu → dispara alerta para quem favoritou.
    const effective = (sale: unknown, promo: unknown) => Number(promo ?? sale);
    const oldPrice = effective(
      productExists.salePrice,
      productExists.promotionalPrice,
    );
    const newPrice = effective(product.salePrice, product.promotionalPrice);
    if (newPrice < oldPrice) {
      await inngest
        .send(
          shopperPriceChanged.create({
            organizationId: product.organizationId,
            productId: product.id,
            oldPrice,
            newPrice,
          }),
        )
        .catch((error) => {
          console.error("[products.update] price alert send falhou:", error);
        });
    }

    return {
      id: product.id,
      name: product.name,
      slug: product.slug,
    };
  });
