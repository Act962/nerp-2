// Único lugar que escolhe o adapter do galpão pela origem dele (spec wms-p2a). Também confere, no servidor, se a origem
// permite o comando: o galpão espelhado do ERP do cliente é só leitura, mesmo que a tela seja burlada.
import "server-only";
import { ORPCError } from "@orpc/server";
import prisma from "@/lib/db";
import {
  type Capacidade,
  capacidadesDaOrigem,
  type WmsSource,
} from "../domain/capacidades";
import { comandosNativos, leituraNativa } from "../adapters/nativo";
import { leituraDoEspelho } from "../adapters/espelho-erp";
import type { GalpaoComandos } from "../ports/galpao-comandos";
import type { GalpaoLeitura } from "../ports/galpao-leitura";

interface Escopo {
  organizationId: string;
  userId: string;
}

export interface GalpaoComposto {
  floorPlanId: string;
  source: WmsSource;
  capacidades: Capacidade[];
  leitura: GalpaoLeitura;
  /** Comandos depois de conferir a capacidade. */
  comandos(capacidade: Capacidade): GalpaoComandos;
}

async function sourceOf(
  organizationId: string,
  floorPlanId: string,
): Promise<WmsSource | null> {
  const floorPlan = await prisma.floorPlan.findFirst({
    where: { id: floorPlanId, organizationId, purpose: "WMS" },
    select: { source: true },
  });
  return floorPlan?.source ?? null;
}

function compor(
  escopo: Escopo,
  floorPlanId: string,
  source: WmsSource,
): GalpaoComposto {
  const capacidades = capacidadesDaOrigem(source);
  return {
    floorPlanId,
    source,
    capacidades,
    leitura:
      source === "ERP"
        ? leituraDoEspelho(escopo.organizationId)
        : leituraNativa(escopo.organizationId),
    comandos(capacidade) {
      if (!capacidades.includes(capacidade)) {
        throw new ORPCError("FORBIDDEN", {
          message:
            "Este galpão é gerenciado no ERP da empresa: aqui ele é só leitura",
        });
      }
      return comandosNativos(escopo);
    },
  };
}

export async function comporGalpao(escopo: Escopo, floorPlanId: string) {
  const source = await sourceOf(escopo.organizationId, floorPlanId);
  if (!source)
    throw new ORPCError("NOT_FOUND", { message: "Galpão não encontrado" });
  return compor(escopo, floorPlanId, source);
}

/** O galpão de um registro do WMS, para os comandos que só recebem o id do registro. */
export async function comporGalpaoPor(
  escopo: Escopo,
  ref: {
    shelfId?: string;
    lotId?: string;
    occurrenceId?: string;
    deliveryLoadId?: string;
    taskId?: string;
    streetId?: string;
    rackId?: string;
  },
) {
  const { organizationId } = escopo;
  let floorPlanId: string | null | undefined = null;
  if (ref.shelfId) {
    const shelf = await prisma.planogramShelf.findFirst({
      where: { id: ref.shelfId, organizationId },
      select: {
        module: {
          select: {
            fixture: {
              select: { planogram: { select: { floorPlanId: true } } },
            },
          },
        },
      },
    });
    floorPlanId = shelf?.module.fixture.planogram.floorPlanId;
  } else if (ref.lotId) {
    const lot = await prisma.planogramItem.findFirst({
      where: { id: ref.lotId, organizationId },
      select: { planogram: { select: { floorPlanId: true } } },
    });
    floorPlanId = lot?.planogram.floorPlanId;
  } else if (ref.occurrenceId) {
    floorPlanId = (
      await prisma.stockOccurrence.findFirst({
        where: { id: ref.occurrenceId, organizationId },
        select: { floorPlanId: true },
      })
    )?.floorPlanId;
  } else if (ref.deliveryLoadId) {
    floorPlanId = (
      await prisma.deliveryLoad.findFirst({
        where: { id: ref.deliveryLoadId, organizationId },
        select: { floorPlanId: true },
      })
    )?.floorPlanId;
  } else if (ref.streetId) {
    floorPlanId = (
      await prisma.planogram.findFirst({
        where: { id: ref.streetId, organizationId },
        select: { floorPlanId: true },
      })
    )?.floorPlanId;
  } else if (ref.rackId) {
    const rack = await prisma.planogramFixture.findFirst({
      where: { id: ref.rackId, organizationId },
      select: { planogram: { select: { floorPlanId: true } } },
    });
    floorPlanId = rack?.planogram.floorPlanId;
  } else if (ref.taskId) {
    floorPlanId = (
      await prisma.warehouseTask.findFirst({
        where: { id: ref.taskId, organizationId },
        select: { floorPlanId: true },
      })
    )?.floorPlanId;
  }
  if (!floorPlanId)
    throw new ORPCError("NOT_FOUND", {
      message: "Registro do galpão não encontrado",
    });
  return comporGalpao(escopo, floorPlanId);
}
