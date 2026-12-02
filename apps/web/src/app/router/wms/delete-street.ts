import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/db";
import { comporGalpaoPor } from "@/features/wms/server/compor";
import { z } from "zod";

// Apagar rua com produto endereçado sumiria com o "onde está" sem ninguém perceber: precisa esvaziar antes.
export const deleteStreet = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({ id: z.string() }))
  .handler(async ({ input, context, errors }) => {
    (
      await comporGalpaoPor(
        { organizationId: context.org.id, userId: context.user.id },
        { streetId: input.id },
      )
    ).comandos("estrutura");
    const organizationId = context.org.id;
    const street = await prisma.planogram.findFirst({
      where: { id: input.id, organizationId, purpose: "WMS" },
      select: {
        id: true,
        fixtures: { select: { mapObjectId: true } },
        _count: { select: { items: true } },
      },
    });
    if (!street) throw errors.NOT_FOUND({ message: "Rua não encontrada" });
    if (street._count.items > 0)
      throw errors.BAD_REQUEST({
        message: "Retire os produtos da rua antes de apagar",
      });

    const mapObjectIds = street.fixtures.flatMap((fixture) =>
      fixture.mapObjectId ? [fixture.mapObjectId] : [],
    );
    await prisma.$transaction([
      prisma.planogram.delete({ where: { id: street.id } }),
      // Só o desenho do porta-palete sai da planta; numa área (recebimento, expedição…) o desenho da área fica.
      prisma.mapObject.deleteMany({
        where: {
          organizationId,
          id: { in: mapObjectIds },
          type: "PALLET_RACK",
        },
      }),
    ]);
    return { id: street.id };
  });
