import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { streetPlanogramCode } from "@/features/wms/lib/address";
import {
  FLOOR_AREA_DEFAULT_NAMES,
  FLOOR_AREA_TYPES,
  FLOOR_SLOT_DEPTH_M,
  FLOOR_SLOT_WIDTH_M,
  floorAreaStreetCode,
  floorSlotCount,
} from "@/features/wms/lib/floor-areas";
import prisma from "@/lib/db";
import { comporGalpao } from "@/features/wms/server/compor";
import { z } from "zod";

type RectGeometry = { kind?: string; width?: number; height?: number };

// Liga uma área da planta (recebimento, separação, expedição, avarias, vencidos) ao WMS: ela vira uma "rua" de um
// prédio só, com vagas de palete no chão (um nível, no piso). O produto entra e sai dela pelo "Mover" de sempre.
export const setupFloorArea = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({ warehouseId: z.string(), areaId: z.string() }))
  .handler(async ({ input, context, errors }) => {
    (
      await comporGalpao(
        { organizationId: context.org.id, userId: context.user.id },
        input.warehouseId,
      )
    ).comandos("estrutura");
    const organizationId = context.org.id;
    const area = await prisma.mapObject.findFirst({
      where: {
        id: input.areaId,
        organizationId,
        floorPlanId: input.warehouseId,
        floorPlan: { purpose: "WMS" },
      },
      select: {
        id: true,
        type: true,
        name: true,
        geometry: true,
        planogramFixtures: { select: { id: true } },
      },
    });
    if (!area || !(FLOOR_AREA_TYPES as readonly string[]).includes(area.type))
      throw errors.NOT_FOUND({ message: "Área não encontrada" });
    if (area.planogramFixtures.length > 0)
      throw errors.BAD_REQUEST({ message: "Esta área já tem vagas no WMS" });
    const geometry = area.geometry as RectGeometry | null;
    if (geometry?.kind !== "RECT" || !geometry.width || !geometry.height)
      throw errors.BAD_REQUEST({
        message: "Desenhe a área como retângulo na planta",
      });

    const name =
      area.name?.trim() || FLOOR_AREA_DEFAULT_NAMES[area.type] || "Área";
    const baseCode = floorAreaStreetCode(name);
    const taken = new Set(
      (
        await prisma.planogram.findMany({
          where: {
            organizationId,
            floorPlanId: input.warehouseId,
            purpose: "WMS",
          },
          select: { code: true },
        })
      ).map((street) => street.code),
    );
    let street = baseCode;
    for (
      let suffix = 2;
      taken.has(streetPlanogramCode(input.warehouseId, street));
      suffix++
    )
      street = `${baseCode.slice(0, 3)}${suffix}`;
    const slots = floorSlotCount(geometry.width, geometry.height);
    const slotWidthMm = Math.round(FLOOR_SLOT_WIDTH_M * 1000);
    const slotDepthMm = Math.round(FLOOR_SLOT_DEPTH_M * 1000);

    const created = await prisma.planogram.create({
      data: {
        organizationId,
        purpose: "WMS",
        floorPlanId: input.warehouseId,
        code: streetPlanogramCode(input.warehouseId, street),
        name: `Área ${name}`,
        createdById: context.user.id,
        fixtures: {
          create: {
            organizationId,
            kind: "PORTA_PALETE",
            name,
            order: 1,
            widthMm: slotWidthMm * slots,
            heightMm: 1000,
            depthMm: slotDepthMm,
            baseHeightMm: 0,
            mapObjectId: area.id,
            modules: {
              create: Array.from({ length: slots }, (_, position) => ({
                organizationId,
                index: position,
                widthMm: slotWidthMm,
                shelves: {
                  create: [
                    {
                      organizationId,
                      index: 0,
                      yMm: 0,
                      widthMm: slotWidthMm,
                      depthMm: slotDepthMm,
                    },
                  ],
                },
              })),
            },
          },
        },
      },
      select: { id: true },
    });
    return { id: created.id, street, slots };
  });
