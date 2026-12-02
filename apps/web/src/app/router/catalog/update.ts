import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import {
  CatalogCategoryDisplay,
  CatalogOperationMode,
  CatalogSortOrder,
  DeliveryMethod,
  FreightChargeType,
  FreightOption,
  PaymentMethod,
} from "@/generated/prisma/enums";
import prisma from "@/lib/db";
import z from "zod";

export const updateSettingsCatalog = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({
    method: "PUT",
    path: "/settings-catalog/:id",
    summary: "Atualizar configuração do catálogo",
    tags: ["settings-catalog"],
  })
  .input(
    z.object({
      id: z.string(),
      isActive: z.boolean().optional(),
      showPrices: z.boolean().optional(),
      showStock: z.boolean().optional(),
      showCategoryNav: z.boolean().optional(),
      showProductCode: z.boolean().optional(),
      sortOrder: z.enum(CatalogSortOrder).optional(),
      operationMode: z.enum(CatalogOperationMode).optional(),
      allowOrders: z.boolean().optional(),
      whatsappNumber: z.string().optional(),
      showWhatsapp: z.boolean().optional(),
      contactEmail: z.string().optional(),
      metaTitle: z.string().optional(),
      metaDescription: z.string().optional(),
      logo: z.string().optional(),
      bannerImages: z.string().array().optional(),
      aboutText: z.string().optional(),
      theme: z.string().optional(),
      backgroundColor: z.string().optional(),
      headerColor: z.string().optional(),
      // A paleta da marca: só hexadecimais inteiros, e poucas — é atalho de
      // seletor, não um acervo.
      brandColors: z
        .string()
        .regex(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i, "Cor inválida na paleta")
        .array()
        .max(8, "A paleta aceita até 8 cores")
        .optional(),
      astroEnabled: z.boolean().optional(),
      categoryDisplay: z.enum(CatalogCategoryDisplay).optional(),
      showOffersButton: z.boolean().optional(),
      /** Loja 3D (specs/loja-3d.md): a loja cujo mapa vira a Loja 3D. `null` desliga. */
      store3dStoreId: z.string().nullable().optional(),
      categoryCardColor: z.string().optional(),
      categoryIconColor: z.string().optional(),
      categoryTextColor: z.string().optional(),
      offerCatalogIds: z.string().array().optional(),
      instagram: z.string().optional(),
      facebook: z.string().optional(),
      twitter: z.string().optional(),
      tiktok: z.string().optional(),
      youtube: z.string().optional(),
      kwai: z.string().optional(),
      cep: z.string().optional(),
      address: z.string().optional(),
      district: z.string().optional(),
      number: z.string().optional(),
      id_meta: z.string().optional(),
      pixel_meta: z.string().optional(),
      showProductWithoutStock: z.boolean().optional(),
      paymentMethodSettings: z.enum(PaymentMethod).array().optional(),
      deliveryMethods: z.enum(DeliveryMethod).array().optional(),
      freightOptions: z.enum(FreightOption).optional(),
      freightChargeType: z.enum(FreightChargeType).optional(),
      freightFixedValue: z.number().optional(),
      freightValuePerKg: z.number().optional(),
      freeShippingEnabled: z.boolean().optional(),
      freeShippingMinValue: z.number().optional(),
      cnpj: z.string().optional(),
      deliverySpecialInfo: z.string().optional(),
      walletId: z.string().optional(),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    // O `id` vem do cliente, então ele é reconferido contra a organização da
    // sessão: sem `organizationId` aqui, um id de outra loja atualizaria o
    // catálogo dela (multi-tenancy é manual neste app). A conferência fica
    // FORA do try — dentro dele, o `catch` transformaria o 404 em 500.
    const catalogSettings = await prisma.catalogSettings.findFirst({
      where: { id: input.id, organizationId: context.org.id },
      select: { id: true },
    });

    if (!catalogSettings) {
      throw errors.NOT_FOUND({
        message: "Configuração do catálogo não encontrada.",
      });
    }

    const { id, offerCatalogIds, ...rest } = input;

    // A loja da Loja 3D vem do cliente: só vale loja DESTA organização (specs/loja-3d.md, CA-5).
    if (input.store3dStoreId) {
      const store = await prisma.store.findFirst({
        where: { id: input.store3dStoreId, organizationId: context.org.id },
        select: { id: true },
      });
      if (!store) throw errors.NOT_FOUND({ message: "Loja não encontrada." });
    }

    // Os ids chegam do cliente: só ficam os catálogos promocionais DESTA
    // organização, senão a vitrine exporia o link de outra loja.
    const ofertasDaOrg = offerCatalogIds
      ? (
          await prisma.promotionalCatalog.findMany({
            where: {
              id: { in: offerCatalogIds },
              organizationId: context.org.id,
            },
            select: { id: true },
          })
        ).map((catalogo) => catalogo.id)
      : undefined;

    try {
      await prisma.catalogSettings.update({
        where: { id, organizationId: context.org.id },
        data: {
          ...rest,
          ...(ofertasDaOrg && { offerCatalogIds: ofertasDaOrg }),
        },
      });
    } catch (error) {
      console.log(error);
      throw errors.INTERNAL_SERVER_ERROR({});
    }
  });
