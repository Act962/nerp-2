import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { streetCodeOf } from "@/features/wms/lib/address";
import {
  createRacks,
  MAX_RACKS_PER_REQUEST,
  rackLayerOf,
  rackModelSchema,
} from "@/features/wms/server/create-racks";
import prisma from "@/lib/db";
import { comporGalpaoPor } from "@/features/wms/server/compor";
import { z } from "zod";

type RectGeometry = { kind?: string; x?: number; y?: number; width?: number };

// Acrescenta porta-paletes numa rua que já existe, com as medidas que a pessoa quiser (podem ser diferentes dos outros
// da rua). Numeração continua do último prédio; na planta entram encostados à direita do último.
export const addRacks = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      streetId: z.string(),
      count: z.number().int().min(1).max(MAX_RACKS_PER_REQUEST),
      model: rackModelSchema,
    }),
  )
  .handler(async ({ input, context, errors }) => {
    (
      await comporGalpaoPor(
        { organizationId: context.org.id, userId: context.user.id },
        { streetId: input.streetId },
      )
    ).comandos("estrutura");
    const organizationId = context.org.id;
    const street = await prisma.planogram.findFirst({
      where: { id: input.streetId, organizationId, purpose: "WMS" },
      select: {
        id: true,
        code: true,
        floorPlan: {
          select: {
            id: true,
            ceilingHeightM: true,
            layers: {
              orderBy: { order: "asc" },
              select: { id: true, name: true },
            },
          },
        },
        fixtures: {
          orderBy: { order: "desc" },
          select: { order: true, mapObject: { select: { geometry: true } } },
        },
      },
    });
    if (!street?.floorPlan)
      throw errors.NOT_FOUND({ message: "Rua não encontrada" });
    const { floorPlan } = street;
    if (
      floorPlan.ceilingHeightM &&
      input.model.heightMm > floorPlan.ceilingHeightM * 1000
    ) {
      throw errors.BAD_REQUEST({
        message: "O porta-palete é mais alto que o pé-direito do galpão",
      });
    }
    const layer = rackLayerOf(floorPlan.layers);
    if (!layer)
      throw errors.BAD_REQUEST({
        message: "O galpão está sem camadas na planta",
      });

    // Encosta à direita do porta-palete mais à direita da rua (a pessoa pode tê-los movido na planta).
    const rects = street.fixtures.flatMap((fixture) => {
      const geometry = fixture.mapObject?.geometry as
        | RectGeometry
        | null
        | undefined;
      return geometry?.kind === "RECT" ? [geometry] : [];
    });
    const rightEdgeOf = (rect: RectGeometry) =>
      (rect.x ?? 0) + (rect.width ?? 0);
    const rightmost =
      [...rects].sort(
        (first, second) => rightEdgeOf(second) - rightEdgeOf(first),
      )[0] ?? null;
    const lastBuilding = street.fixtures[0]?.order ?? 0;

    await prisma.$transaction(async (tx) => {
      await createRacks(tx, {
        organizationId,
        floorPlanId: floorPlan.id,
        layerId: layer.id,
        planogramId: street.id,
        street: streetCodeOf(street.code),
        firstBuilding: lastBuilding + 1,
        count: input.count,
        model: input.model,
        originX: rightmost ? rightEdgeOf(rightmost) : 2,
        originY: rightmost?.y ?? 2,
      });
    });
    return { firstBuilding: lastBuilding + 1 };
  });
