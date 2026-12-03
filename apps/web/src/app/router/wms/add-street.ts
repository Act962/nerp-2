import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { streetPlanogramCode } from "@/features/wms/lib/address";
import {
  createRacks,
  MAX_RACKS_PER_REQUEST,
  rackLayerOf,
  rackModelSchema,
} from "@/features/wms/server/create-racks";
import prisma from "@/lib/db";
import { comporGalpao } from "@/features/wms/server/compor";
import { z } from "zod";

/** Corredor entre duas ruas na planta inicial; a pessoa ajusta depois no editor de planta. */
const AISLE_M = 3.2;
const PLAN_MARGIN_M = 2;

// Uma rua do galpão: um planograma WMS com os primeiros porta-paletes. Depois a pessoa acrescenta ou apaga
// porta-paletes um a um (`addRacks`, `deleteRack`), cada um com as suas medidas.
export const addStreet = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      warehouseId: z.string(),
      street: z
        .string()
        .trim()
        .regex(/^[A-Za-z0-9]{1,4}$/, "Use até 4 letras ou números"),
      buildingCount: z.number().int().min(1).max(MAX_RACKS_PER_REQUEST),
      firstBuilding: z.number().int().min(1).max(999),
      model: rackModelSchema,
    }),
  )
  .handler(async ({ input, context, errors }) => {
    (
      await comporGalpao(
        { organizationId: context.org.id, userId: context.user.id },
        input.warehouseId,
      )
    ).comandos("estrutura");
    const organizationId = context.org.id;
    const floorPlan = await prisma.floorPlan.findFirst({
      where: { id: input.warehouseId, organizationId, purpose: "WMS" },
      select: {
        id: true,
        ceilingHeightM: true,
        layers: { orderBy: { order: "asc" }, select: { id: true, name: true } },
        _count: { select: { wmsStreets: true } },
      },
    });
    if (!floorPlan)
      throw errors.NOT_FOUND({ message: "Galpão não encontrado" });
    if (
      floorPlan.ceilingHeightM &&
      input.model.heightMm > floorPlan.ceilingHeightM * 1000
    ) {
      throw errors.BAD_REQUEST({
        message: "O porta-palete é mais alto que o pé-direito do galpão",
      });
    }
    const street = input.street.toUpperCase();
    const code = streetPlanogramCode(floorPlan.id, street);
    const duplicate = await prisma.planogram.findFirst({
      where: { organizationId, code },
      select: { id: true },
    });
    if (duplicate)
      throw errors.BAD_REQUEST({
        message: `A rua ${street} já existe neste galpão`,
      });
    const layer = rackLayerOf(floorPlan.layers);
    if (!layer)
      throw errors.BAD_REQUEST({
        message: "O galpão está sem camadas na planta",
      });

    const rowY =
      PLAN_MARGIN_M +
      floorPlan._count.wmsStreets * (input.model.depthMm / 1000 + AISLE_M);
    const planogram = await prisma.$transaction(async (tx) => {
      const created = await tx.planogram.create({
        data: {
          organizationId,
          purpose: "WMS",
          floorPlanId: floorPlan.id,
          code,
          name: `Rua ${street}`,
          createdById: context.user.id,
        },
        select: { id: true },
      });
      await createRacks(tx, {
        organizationId,
        floorPlanId: floorPlan.id,
        layerId: layer.id,
        planogramId: created.id,
        street,
        firstBuilding: input.firstBuilding,
        count: input.buildingCount,
        model: input.model,
        originX: PLAN_MARGIN_M,
        originY: rowY,
      });
      return created;
    });
    return { id: planogram.id };
  });
