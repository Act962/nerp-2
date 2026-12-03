import { base } from "@/app/middlewares/base";
import { endCustomerSession } from "@/features/storefront/server/customer-session";
import prisma from "@/lib/db";
import z from "zod";

export const logoutCatalog = base
  .route({
    method: "POST",
    summary: "Sair da conta do catálogo",
    tags: ["settings-catalog"],
  })
  .input(z.object({ subdomain: z.string() }))
  .handler(async ({ input }) => {
    const organization = await prisma.organization.findUnique({
      where: { subdomain: input.subdomain },
      select: { id: true },
    });
    if (organization) await endCustomerSession(organization.id);
    return { ok: true };
  });
