// Áreas da planta do galpão editadas pelo Órbita Station (spec wms-planta-pelo-orbita). O Órbita só desenha: o NERP
// confere dono, versão e vínculos de cada área e grava. Área com vagas de chão tem as vagas refeitas pelo tamanho novo
// (a conta é do NERP); porta-palete nunca é mexido daqui.
import prisma from "@/lib/db";
import {
  FLOOR_SLOT_DEPTH_M,
  FLOOR_SLOT_WIDTH_M,
  floorSlotCount,
} from "../../lib/floor-areas";
import { loadWarehouse } from "./ler-galpao";
import { areasQueFaltam } from "../../domain/areas-padrao";
import type { Prisma } from "@/generated/prisma/client";
import type {
  AreaEditavel,
  MudancaDeArea,
  ResultadoDaArea,
} from "../../ports/galpao-comandos";
import type { EscopoNativo } from "./escopo";

const OPEN_LOAD_STATUSES = ["AT_DOCK", "LOADING", "LOADED"] as const;
/** Faixa de doca já existe com 0,5 m: o mínimo aqui é de sanidade; o 1 × 1 m do editor vale para quem mexe no tamanho. */
const MIN_SIDE_M = 0.3;

interface Retangulo {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
}

export function cabeNoGalpao(
  geometry: Retangulo,
  widthM: number,
  lengthM: number,
): boolean {
  const isTurned = Math.abs(geometry.rotation % 180) === 90;
  const spanX = isTurned ? geometry.height : geometry.width;
  const spanY = isTurned ? geometry.width : geometry.height;
  const centerX = geometry.x + geometry.width / 2;
  const centerY = geometry.y + geometry.height / 2;
  const tolerance = 0.01;
  return (
    geometry.width >= MIN_SIDE_M &&
    geometry.height >= MIN_SIDE_M &&
    centerX - spanX / 2 >= -tolerance &&
    centerY - spanY / 2 >= -tolerance &&
    centerX + spanX / 2 <= widthM + tolerance &&
    centerY + spanY / 2 <= lengthM + tolerance
  );
}

function dadosDaArea(area: AreaEditavel) {
  return {
    type: area.type,
    name: area.name?.trim() || null,
    shapeKind: "RECT" as const,
    geometry: { kind: "RECT", ...area.geometry } as Prisma.InputJsonValue,
  };
}

/** Por que a área não pode sair da planta: vagas de chão, porta-palete ligado ou carga aberta na doca. */
async function motivoParaNaoApagar(
  organizationId: string,
  areaId: string,
): Promise<string | null> {
  const [fixtures, openLoads] = await Promise.all([
    prisma.planogramFixture.count({
      where: { mapObjectId: areaId, organizationId },
    }),
    prisma.deliveryLoad.count({
      where: {
        dockId: areaId,
        organizationId,
        status: { in: [...OPEN_LOAD_STATUSES] },
      },
    }),
  ]);
  if (fixtures > 0)
    return "A área tem vagas de palete no WMS: remova as vagas antes de apagar";
  if (openLoads > 0)
    return `A doca tem ${openLoads} carga(s) aberta(s): libere a doca antes de apagar`;
  return null;
}

const OPEN_TASK_STATUSES = ["PENDENTE", "EM_ANDAMENTO"] as const;

interface VagasDaArea {
  fixtureId: string;
  modules: { id: string; index: number; occupied: boolean }[];
}

interface AjusteDeVagas {
  fixtureId: string;
  removeModuleIds: string[];
  addIndexes: number[];
  totalAfter: number;
  before: number;
}

/**
 * Vagas da área para o tamanho novo. Sai só do fim da sequência (os endereços que ficam não mudam) e só vaga vazia e
 * sem tarefa aberta; senão recusa dizendo quantas vagas a área precisa manter.
 */
async function ajusteDeVagas(
  organizationId: string,
  floorPlanId: string,
  vagas: VagasDaArea,
  geometry: Retangulo,
): Promise<AjusteDeVagas | { reason: string }> {
  const target = floorSlotCount(geometry.width, geometry.height);
  const before = vagas.modules.length;
  if (target === before)
    return {
      fixtureId: vagas.fixtureId,
      removeModuleIds: [],
      addIndexes: [],
      totalAfter: before,
      before,
    };
  if (target > before) {
    return {
      fixtureId: vagas.fixtureId,
      removeModuleIds: [],
      addIndexes: Array.from(
        { length: target - before },
        (_, offset) => before + offset,
      ),
      totalAfter: target,
      before,
    };
  }
  const leaving = vagas.modules.filter((module) => module.index >= target);
  const lastOccupied = Math.max(
    -1,
    ...vagas.modules
      .filter((module) => module.occupied)
      .map((module) => module.index),
  );
  if (lastOccupied >= target) {
    return {
      reason: `A área tem palete na vaga ${lastOccupied + 1}: com esse tamanho ficariam só ${target} vaga(s). Mova os paletes do fim da área ou deixe espaço para ${lastOccupied + 1} vagas (cada vaga tem ${FLOOR_SLOT_WIDTH_M} × ${FLOOR_SLOT_DEPTH_M} m).`,
    };
  }
  // Tarefa aberta guarda o endereço em texto: vaga que é destino ou origem de tarefa não pode sumir.
  const openTasks = await prisma.warehouseTask.findMany({
    where: {
      organizationId,
      floorPlanId,
      status: { in: [...OPEN_TASK_STATUSES] },
    },
    select: { fromAddress: true, toAddress: true },
  });
  if (openTasks.length > 0) {
    const snapshot = await loadWarehouse(organizationId, floorPlanId);
    const leavingIndexes = new Set(leaving.map((module) => module.index + 1));
    const leavingAddresses = new Set(
      (snapshot?.cells ?? [])
        .filter(
          (cell) =>
            cell.rackId === vagas.fixtureId &&
            leavingIndexes.has(cell.position),
        )
        .map((cell) => cell.address),
    );
    const blocked = openTasks.some(
      (task) =>
        (task.fromAddress && leavingAddresses.has(task.fromAddress)) ||
        (task.toAddress && leavingAddresses.has(task.toAddress)),
    );
    if (blocked)
      return {
        reason:
          "Há tarefa aberta numa das vagas que sairiam: conclua ou cancele a tarefa antes de diminuir a área.",
      };
  }
  return {
    fixtureId: vagas.fixtureId,
    removeModuleIds: leaving.map((module) => module.id),
    addIndexes: [],
    totalAfter: target,
    before,
  };
}

async function aplicarVagas(
  tx: Prisma.TransactionClient,
  organizationId: string,
  ajuste: AjusteDeVagas,
) {
  const slotWidthMm = Math.round(FLOOR_SLOT_WIDTH_M * 1000);
  const slotDepthMm = Math.round(FLOOR_SLOT_DEPTH_M * 1000);
  if (ajuste.removeModuleIds.length > 0)
    await tx.planogramModule.deleteMany({
      where: {
        id: { in: ajuste.removeModuleIds },
        fixtureId: ajuste.fixtureId,
      },
    });
  for (const index of ajuste.addIndexes) {
    await tx.planogramModule.create({
      data: {
        organizationId,
        fixtureId: ajuste.fixtureId,
        index,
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
      },
    });
  }
  await tx.planogramFixture.update({
    where: { id: ajuste.fixtureId },
    data: { widthMm: slotWidthMm * ajuste.totalAfter },
  });
}

export async function salvarAreas(
  escopo: EscopoNativo,
  floorPlanId: string,
  mudancas: MudancaDeArea[],
): Promise<ResultadoDaArea[]> {
  const floorPlan = await prisma.floorPlan.findFirst({
    where: { id: floorPlanId, organizationId: escopo.organizationId },
    select: {
      widthM: true,
      heightM: true,
      layers: { select: { id: true }, orderBy: { order: "asc" }, take: 1 },
    },
  });
  if (!floorPlan)
    return mudancas.map(() => ({
      status: "refused",
      reason: "Galpão não encontrado",
    }));

  const touchedIds = mudancas.flatMap((mudanca) =>
    mudanca.kind === "create" ? [] : [mudanca.id],
  );
  const existing = await prisma.mapObject.findMany({
    where: {
      id: { in: touchedIds },
      floorPlanId,
      organizationId: escopo.organizationId,
    },
    select: { id: true, type: true, updatedAt: true },
  });
  const existingById = new Map(existing.map((area) => [area.id, area]));
  const fixtures = await prisma.planogramFixture.findMany({
    where: {
      mapObjectId: { in: touchedIds },
      organizationId: escopo.organizationId,
    },
    select: {
      id: true,
      mapObjectId: true,
      modules: {
        orderBy: { index: "asc" },
        select: {
          id: true,
          index: true,
          shelves: { select: { _count: { select: { items: true } } } },
        },
      },
    },
  });
  const vagasPorArea = new Map(
    fixtures.map((fixture) => [
      fixture.mapObjectId,
      {
        fixtureId: fixture.id,
        modules: fixture.modules.map((module) => ({
          id: module.id,
          index: module.index,
          occupied: module.shelves.some((shelf) => shelf._count.items > 0),
        })),
      },
    ]),
  );

  const writes: {
    index: number;
    run: (
      tx: Prisma.TransactionClient,
    ) => Promise<{ id: string; updatedAt: Date } | null>;
    slots?: { before: number; after: number };
  }[] = [];
  const results: ResultadoDaArea[] = [];

  for (const [index, mudanca] of mudancas.entries()) {
    if (
      mudanca.kind !== "delete" &&
      !cabeNoGalpao(mudanca.area.geometry, floorPlan.widthM, floorPlan.heightM)
    ) {
      results[index] = {
        status: "refused",
        reason: "A área precisa ficar dentro do galpão",
      };
      continue;
    }
    if (mudanca.kind === "create") {
      const layerId = floorPlan.layers[0]?.id;
      if (!layerId) {
        results[index] = {
          status: "refused",
          reason: "A planta não tem camada para receber a área",
        };
        continue;
      }
      writes.push({
        index,
        run: (tx) =>
          tx.mapObject.create({
            data: {
              organizationId: escopo.organizationId,
              floorPlanId,
              layerId,
              lastEditedById: escopo.userId,
              ...dadosDaArea(mudanca.area),
            },
            select: { id: true, updatedAt: true },
          }),
      });
      continue;
    }
    const current = existingById.get(mudanca.id);
    if (!current || current.type === "PALLET_RACK") {
      results[index] = { status: "refused", reason: "Área não encontrada" };
      continue;
    }
    if (current.updatedAt.toISOString() !== mudanca.expectedUpdatedAt) {
      results[index] = { status: "conflict" };
      continue;
    }
    if (mudanca.kind === "delete") {
      const reason = await motivoParaNaoApagar(
        escopo.organizationId,
        mudanca.id,
      );
      if (reason) {
        results[index] = { status: "refused", reason };
        continue;
      }
      // Apaga só se ninguém mexeu no meio: a contagem zero vale para a versão conferida.
      writes.push({
        index,
        run: async (tx) => {
          const deleted = await tx.mapObject.deleteMany({
            where: { id: mudanca.id, updatedAt: current.updatedAt },
          });
          return deleted.count === 1
            ? { id: mudanca.id, updatedAt: current.updatedAt }
            : null;
        },
      });
      continue;
    }
    const vagas = vagasPorArea.get(mudanca.id);
    const ajuste = vagas
      ? await ajusteDeVagas(
          escopo.organizationId,
          floorPlanId,
          vagas,
          mudanca.area.geometry,
        )
      : null;
    if (ajuste && "reason" in ajuste) {
      results[index] = { status: "refused", reason: ajuste.reason };
      continue;
    }
    writes.push({
      index,
      slots:
        ajuste && ajuste.totalAfter !== ajuste.before
          ? { before: ajuste.before, after: ajuste.totalAfter }
          : undefined,
      run: async (tx) => {
        const updated = await tx.mapObject.updateMany({
          where: { id: mudanca.id, updatedAt: current.updatedAt },
          data: { ...dadosDaArea(mudanca.area), lastEditedById: escopo.userId },
        });
        if (updated.count !== 1) return null;
        if (ajuste) await aplicarVagas(tx, escopo.organizationId, ajuste);
        return tx.mapObject.findUniqueOrThrow({
          where: { id: mudanca.id },
          select: { id: true, updatedAt: true },
        });
      },
    });
  }

  if (writes.length > 0) {
    // Só escritas na transação (regra 18). Quem perdeu a corrida da versão vira conflito, sem desfazer as outras.
    const outcomes = await prisma.$transaction(async (tx) => {
      const done: {
        index: number;
        saved: { id: string; updatedAt: Date } | null;
      }[] = [];
      for (const write of writes)
        done.push({ index: write.index, saved: await write.run(tx) });
      // Apagar não mexe no maior `updatedAt` das áreas: a planta carimba a mudança para a versão do galpão andar.
      await tx.floorPlan.update({
        where: { id: floorPlanId },
        data: { updatedAt: new Date() },
      });
      return done;
    });
    const slotsByIndex = new Map(
      writes.map((write) => [write.index, write.slots]),
    );
    outcomes.forEach(({ index, saved }) => {
      results[index] = saved
        ? {
            status: "ok",
            id: saved.id,
            updatedAt: saved.updatedAt.toISOString(),
            slots: slotsByIndex.get(index),
          }
        : { status: "conflict" };
    });
  }
  return results;
}

function retanguloDe(geometry: unknown) {
  const shape = geometry as Partial<Retangulo> | null;
  if (
    typeof shape?.x !== "number" ||
    typeof shape.y !== "number" ||
    typeof shape.width !== "number" ||
    typeof shape.height !== "number"
  )
    return null;
  return { x: shape.x, y: shape.y, width: shape.width, height: shape.height };
}

const AREA_OBJECT_TYPES = [
  "ENTRANCE",
  "SECTOR",
  "EXIT",
  "DEPOSIT",
  "RESTRICTED_AREA",
  "AISLE",
];

/** Áreas do processo que o galpão ainda não tem, com lugar proposto (spec wms-areas-padrao). Não grava nada. */
export async function proporAreasQueFaltam(
  escopo: EscopoNativo,
  floorPlanId: string,
): Promise<AreaEditavel[]> {
  const floorPlan = await prisma.floorPlan.findFirst({
    where: { id: floorPlanId, organizationId: escopo.organizationId },
    select: {
      widthM: true,
      heightM: true,
      objects: { select: { type: true, name: true, geometry: true } },
    },
  });
  if (!floorPlan) return [];
  const areaObjects = floorPlan.objects.filter((object) =>
    AREA_OBJECT_TYPES.includes(object.type),
  );
  const obstacles = floorPlan.objects.flatMap((object) => {
    if (AREA_OBJECT_TYPES.includes(object.type)) return [];
    const rect = retanguloDe(object.geometry);
    if (!rect) return [];
    const rotation = Number(
      (object.geometry as { rotation?: number } | null)?.rotation ?? 0,
    );
    if (Math.abs(rotation % 180) !== 90) return [rect];
    const centerX = rect.x + rect.width / 2;
    const centerY = rect.y + rect.height / 2;
    return [
      {
        x: centerX - rect.height / 2,
        y: centerY - rect.width / 2,
        width: rect.height,
        height: rect.width,
      },
    ];
  });
  return areasQueFaltam({
    widthM: floorPlan.widthM,
    lengthM: floorPlan.heightM,
    existing: areaObjects.map((area) => ({
      type: area.type,
      name: area.name,
      geometry: retanguloDe(area.geometry),
    })),
    obstacles,
  });
}

/** Cria as áreas do processo que o galpão ainda não tem. Nada é apagado nem mexido. */
export async function criarAreasQueFaltam(
  escopo: EscopoNativo,
  floorPlanId: string,
): Promise<{ created: string[]; refused: string[] }> {
  const missing = await proporAreasQueFaltam(escopo, floorPlanId);
  if (missing.length === 0) return { created: [], refused: [] };
  const results = await salvarAreas(
    escopo,
    floorPlanId,
    missing.map((area) => ({ kind: "create" as const, area })),
  );
  const isRefused = (index: number) => results[index]?.status === "refused";
  return {
    created: missing.flatMap((area, index) =>
      isRefused(index) ? [] : [area.name ?? area.type],
    ),
    refused: missing.flatMap((area, index) =>
      isRefused(index) ? [area.name ?? area.type] : [],
    ),
  };
}
