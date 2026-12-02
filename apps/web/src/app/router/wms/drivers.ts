import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { DRIVER_ROLE } from "@/features/wms/adapters/nativo/cargas";
import prisma from "@/lib/db";
import { z } from "zod";

// Motorista = Colaborador com a função "Motorista": CLT da empresa ou terceiro (autônomo ou de transportadora).
export const listDrivers = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({}))
  .handler(async ({ context }) => {
    const drivers = await prisma.collaborator.findMany({
      where: {
        organizationId: context.org.id,
        role: { equals: DRIVER_ROLE, mode: "insensitive" },
      },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        phone: true,
        employment: true,
        isActive: true,
        carrier: { select: { id: true, name: true } },
      },
    });
    return { drivers };
  });

export const saveDriver = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      id: z.string().optional(),
      name: z.string().trim().min(2, "Informe o nome"),
      phone: z.string().trim().max(20).nullable(),
      employment: z.enum(["CLT", "TERCEIRO"]),
      carrierId: z.string().nullable(),
      isActive: z.boolean().default(true),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    const organizationId = context.org.id;
    // Transportadora só faz sentido para terceiro.
    const carrierId = input.employment === "TERCEIRO" ? input.carrierId : null;
    if (carrierId) {
      const carrier = await prisma.supplier.findFirst({
        where: { id: carrierId, organizationId },
        select: { id: true },
      });
      if (!carrier)
        throw errors.NOT_FOUND({ message: "Transportadora não encontrada" });
    }
    const data = {
      name: input.name,
      role: DRIVER_ROLE,
      phone: input.phone || null,
      employment: input.employment,
      carrierId,
      isActive: input.isActive,
    };
    if (input.id) {
      const existing = await prisma.collaborator.findFirst({
        where: { id: input.id, organizationId },
        select: { id: true },
      });
      if (!existing)
        throw errors.NOT_FOUND({ message: "Motorista não encontrado" });
      await prisma.collaborator.update({ where: { id: existing.id }, data });
      return { id: existing.id };
    }
    const created = await prisma.collaborator.create({
      data: { ...data, organizationId },
      select: { id: true },
    });
    return { id: created.id };
  });
