// Criação de porta-paletes do WMS (spec wms-galpao): cada prédio é um PlanogramFixture PORTA_PALETE com seus
// apartamentos (módulos) e níveis (prateleiras), e um porta-palete na planta (MapObject PALLET_RACK) ao lado do outro.
// Usado ao criar uma rua e ao acrescentar porta-paletes numa rua que já existe. Só escritas de banco (regra da tx).
import type { Prisma } from "@/generated/prisma/client";
import { z } from "zod";

const MAX_LEVELS = 12;
const MAX_POSITIONS = 12;
export const MAX_RACKS_PER_REQUEST = 80;

/** Medidas de um porta-palete: o modelo escolhido ou as medidas próprias da pessoa. */
export const rackModelSchema = z
  .object({
    positionsPerLevel: z.number().int().min(1).max(MAX_POSITIONS),
    levelHeightsMm: z
      .array(z.number().int().min(0).max(40_000))
      .min(1)
      .max(MAX_LEVELS),
    positionWidthMm: z.number().int().min(500).max(5_000),
    depthMm: z.number().int().min(500).max(3_000),
    heightMm: z.number().int().min(1_000).max(40_000),
    /** Carga máxima por nível, em kg (gravada em cada nível). */
    maxWeightKgPerLevel: z.number().positive().max(10_000).nullable(),
  })
  .refine(
    (model) =>
      model.levelHeightsMm.every(
        (height, index, heights) => index === 0 || height > heights[index - 1],
      ),
    {
      message: "Cada nível precisa ficar acima do anterior",
    },
  )
  .refine((model) => (model.levelHeightsMm.at(-1) ?? 0) < model.heightMm, {
    message: "O último nível precisa ficar abaixo do topo do porta-palete",
  });

export type RackModel = z.infer<typeof rackModelSchema>;

export async function createRacks(
  tx: Prisma.TransactionClient,
  input: {
    organizationId: string;
    floorPlanId: string;
    layerId: string;
    planogramId: string;
    street: string;
    firstBuilding: number;
    count: number;
    model: RackModel;
    /** Canto da planta onde o primeiro porta-palete fica; os seguintes vão encostados à direita. */
    originX: number;
    originY: number;
  },
) {
  const { model } = input;
  const rackWidthM = (model.positionsPerLevel * model.positionWidthMm) / 1000;
  const depthM = model.depthMm / 1000;
  for (let index = 0; index < input.count; index++) {
    const building = input.firstBuilding + index;
    const buildingLabel = String(building).padStart(2, "0");
    const mapObject = await tx.mapObject.create({
      data: {
        organizationId: input.organizationId,
        floorPlanId: input.floorPlanId,
        layerId: input.layerId,
        type: "PALLET_RACK",
        name: `Rua ${input.street} · Prédio ${buildingLabel}`,
        heightM: model.heightMm / 1000,
        geometry: {
          kind: "RECT",
          x: input.originX + index * rackWidthM,
          y: input.originY,
          width: rackWidthM,
          height: depthM,
          rotation: 0,
        },
      },
      select: { id: true },
    });
    await tx.planogramFixture.create({
      data: {
        organizationId: input.organizationId,
        planogramId: input.planogramId,
        kind: "PORTA_PALETE",
        name: `Prédio ${buildingLabel}`,
        order: building,
        widthMm: model.positionWidthMm * model.positionsPerLevel,
        heightMm: model.heightMm,
        depthMm: model.depthMm,
        baseHeightMm: 0,
        mapObjectId: mapObject.id,
        modules: {
          create: Array.from(
            { length: model.positionsPerLevel },
            (_, position) => ({
              organizationId: input.organizationId,
              index: position,
              widthMm: model.positionWidthMm,
              shelves: {
                create: model.levelHeightsMm.map((yMm, level) => ({
                  organizationId: input.organizationId,
                  index: level,
                  yMm,
                  widthMm: model.positionWidthMm,
                  depthMm: model.depthMm,
                  maxWeightKg: model.maxWeightKgPerLevel,
                })),
              },
            }),
          ),
        },
      },
    });
  }
}

/** Camada da planta onde ficam os porta-paletes ("Porta-paletes"; galpão antigo sem ela usa a primeira). */
export function rackLayerOf(layers: { id: string; name: string }[]) {
  return (
    layers.find((candidate) => candidate.name === "Porta-paletes") ??
    layers[0] ??
    null
  );
}
