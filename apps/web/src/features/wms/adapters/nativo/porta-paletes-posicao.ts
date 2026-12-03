// Porta-paletes arrastados na planta do galpão (spec wms-planta-arrastar): só lugar e giro mudam; largura e
// profundidade gravadas ficam. Só galpão do próprio NERP: o espelho do ERP recalcula a posição na sincronização.
import { ORPCError } from "@orpc/server";
import type { Prisma } from "@/generated/prisma/client";
import prisma from "@/lib/db";
import type { MovimentoDePortaPalete } from "../../ports/galpao-comandos";
import { cabeNoGalpao } from "./areas-comandos";
import type { EscopoNativo } from "./escopo";

const QUARTER_TURNS = [0, 90, 180, 270];

type RectGeometry = { kind?: string; width?: number; height?: number };

export async function moverPortaPaletes(
  escopo: EscopoNativo,
  floorPlanId: string,
  movimentos: MovimentoDePortaPalete[],
): Promise<{ moved: number }> {
  const { organizationId } = escopo;
  const floorPlan = await prisma.floorPlan.findFirst({
    where: { id: floorPlanId, organizationId, purpose: "WMS" },
    select: { widthM: true, heightM: true },
  });
  if (!floorPlan)
    throw new ORPCError("NOT_FOUND", { message: "Galpão não encontrado" });
  const fixtures = await prisma.planogramFixture.findMany({
    where: {
      organizationId,
      id: { in: movimentos.map((movimento) => movimento.rackId) },
      planogram: { floorPlanId },
      mapObject: { type: "PALLET_RACK" },
    },
    select: { id: true, mapObject: { select: { id: true, geometry: true } } },
  });
  const fixtureById = new Map(fixtures.map((fixture) => [fixture.id, fixture]));
  const updates = movimentos.map((movimento) => {
    const fixture = fixtureById.get(movimento.rackId);
    const geometry = fixture?.mapObject?.geometry as
      | RectGeometry
      | null
      | undefined;
    if (
      !fixture?.mapObject ||
      geometry?.kind !== "RECT" ||
      !geometry.width ||
      !geometry.height
    )
      throw new ORPCError("NOT_FOUND", {
        message: "Porta-palete não encontrado neste galpão",
      });
    const rotation =
      (((Math.round(movimento.rotation / 90) * 90) % 360) + 360) % 360;
    if (!QUARTER_TURNS.includes(rotation))
      throw new ORPCError("BAD_REQUEST", { message: "Giro inválido" });
    const next = {
      x: movimento.x,
      y: movimento.y,
      width: geometry.width,
      height: geometry.height,
      rotation,
    };
    if (!cabeNoGalpao(next, floorPlan.widthM, floorPlan.heightM))
      throw new ORPCError("BAD_REQUEST", {
        message: "Porta-palete fora do galpão",
      });
    return {
      mapObjectId: fixture.mapObject.id,
      geometry: { ...(geometry as Record<string, unknown>), ...next },
    };
  });
  await prisma.$transaction(
    updates.map((update) =>
      prisma.mapObject.update({
        where: { id: update.mapObjectId },
        data: { geometry: update.geometry as Prisma.InputJsonValue },
      }),
    ),
  );
  return { moved: updates.length };
}
