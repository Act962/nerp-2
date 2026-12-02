import { base } from "@/app/middlewares/base";
import { requireCatalogCustomer } from "@/features/storefront/server/customer-session";
import { PersonType } from "@/generated/prisma/enums";
import prisma from "@/lib/db";
import z from "zod";

/** O cliente LOGADO altera o próprio cadastro. Anotações internas da empresa ficam de fora. */
export const updateCustomer = base
  .route({
    method: "POST",
    summary: "Atualizar o cadastro do cliente logado no catálogo",
    tags: ["get-user-catalog"],
  })
  .input(
    z.object({
      subdomain: z.string(),
      name: z.string().trim().min(1).max(160).optional(),
      address: z.string().max(300).optional(),
      phone: z.string().max(40).optional(),
      document: z.string().max(40).optional(),
      city: z.string().max(120).optional(),
      state: z.string().max(60).optional(),
      zipCode: z.string().max(20).optional(),
      addressNumber: z.string().max(40).optional(),
      complement: z.string().max(160).optional(),
      neighborhood: z.string().max(160).optional(),
      personType: z.enum(PersonType).optional(),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    const organization = await prisma.organization.findUnique({
      where: { subdomain: input.subdomain },
      select: { id: true },
    });
    if (!organization) throw errors.NOT_FOUND();

    const { customer } = await requireCatalogCustomer(
      context.headers,
      organization.id,
    );
    if (!customer || customer.organizationId !== organization.id)
      throw errors.NOT_FOUND({ message: "Cadastro não encontrado" });

    const { subdomain: _subdomain, ...changes } = input;
    await prisma.customer.update({
      where: { id: customer.id },
      data: changes,
    });
  });
