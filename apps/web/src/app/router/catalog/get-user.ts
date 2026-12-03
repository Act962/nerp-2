import { base } from "@/app/middlewares/base";
import { requireCatalogCustomer } from "@/features/storefront/server/customer-session";
import prisma from "@/lib/db";
import z from "zod";

/** O cadastro do cliente LOGADO. Antes devolvia o de qualquer pessoa, só pelo e-mail. */
export const getUserCatalog = base
  .route({
    method: "POST",
    summary: "Obter o cliente logado no catálogo",
    tags: ["get-user-catalog"],
  })
  .input(z.object({ subdomain: z.string() }))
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

    // Só o que é do cliente: anotações internas, crédito e bloqueio são da empresa.
    return {
      userCatalog: {
        name: customer.name,
        email: customer.email,
        phone: customer.phone,
        document: customer.document,
        personType: customer.personType,
        address: customer.address,
        addressNumber: customer.addressNumber,
        complement: customer.complement,
        neighborhood: customer.neighborhood,
        city: customer.city,
        state: customer.state,
        zipCode: customer.zipCode,
      },
    };
  });
