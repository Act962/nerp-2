// Pátio das docas (spec wms-patio-pelo-orbita): encostar e liberar veículo na doca, com o veículo e o motorista criados
// na hora quando ainda não existem. Também é o miolo do "Abrir carga" de Entregas: uma regra só para as duas telas.
import "server-only";
import { ORPCError } from "@orpc/server";
import type { Prisma } from "@/generated/prisma/client";
import prisma from "@/lib/db";
import { DRIVER_ROLE, OPEN_LOAD_STATUSES, listDocks } from "./cargas";
import { cancelarTarefasAbertas } from "./tarefas-comandos";

const DOCK_WIDTH_M = 3.5;
const DOCK_DEPTH_M = 4;
const DOCK_GAP_M = 1.5;
const VEHICLE_KINDS = ["VAN", "BAU", "TRUCK", "CARRETA"] as const;
type VehicleKind = (typeof VEHICLE_KINDS)[number];

const shortName = (name: string) => {
  const [first, ...rest] = name.trim().split(/\s+/);
  const last = rest.at(-1);
  return last ? `${first} ${last[0].toUpperCase()}.` : first;
};

/** Docas do galpão, o veículo de cada uma ocupada, veículos livres e motoristas ativos. Sem telefone nem documento. */
export async function quadroDasDocas(
  organizationId: string,
  floorPlanId: string,
) {
  const [docks, loads, busyLoads, vehicles, drivers] = await Promise.all([
    listDocks(organizationId, floorPlanId),
    prisma.deliveryLoad.findMany({
      where: {
        organizationId,
        floorPlanId,
        status: { in: [...OPEN_LOAD_STATUSES] },
      },
      select: {
        id: true,
        dockId: true,
        status: true,
        vehicle: { select: { plate: true, kind: true } },
        driver: { select: { name: true } },
        _count: { select: { sales: true } },
      },
    }),
    // Veículo em carga aberta de qualquer galpão da empresa não está livre.
    prisma.deliveryLoad.findMany({
      where: { organizationId, status: { in: [...OPEN_LOAD_STATUSES] } },
      select: { vehicleId: true },
    }),
    prisma.vehicle.findMany({
      where: { organizationId, isActive: true },
      orderBy: { plate: "asc" },
      select: { id: true, plate: true, kind: true, model: true },
    }),
    prisma.collaborator.findMany({
      where: {
        organizationId,
        isActive: true,
        role: { equals: DRIVER_ROLE, mode: "insensitive" },
      },
      orderBy: { name: "asc" },
      select: { id: true, name: true, employment: true },
    }),
  ]);
  const busyVehicles = new Set(busyLoads.map((load) => load.vehicleId));
  return {
    docks: docks.map((dock) => {
      const load = loads.find((candidate) => candidate.dockId === dock.id);
      return {
        id: dock.id,
        name: dock.name ?? "Doca",
        load: load
          ? {
              id: load.id,
              status: load.status,
              plate: load.vehicle.plate,
              kind: load.vehicle.kind,
              driverName: load.driver ? shortName(load.driver.name) : null,
              salesCount: load._count.sales,
            }
          : null,
      };
    }),
    vehicles: vehicles.map((vehicle) => ({
      ...vehicle,
      isBusy: busyVehicles.has(vehicle.id),
    })),
    drivers: drivers.map((driver) => ({
      id: driver.id,
      name: shortName(driver.name),
      employment: driver.employment,
    })),
  };
}

/** Abre a carga na doca: uma carga aberta por doca e por veículo (a trava do banco pega o clique simultâneo). */
export async function abrirCargaNaDoca(
  escopo: { organizationId: string; userId: string },
  input: {
    floorPlanId: string;
    dockId: string;
    vehicleId: string;
    driverId: string | null;
  },
) {
  const { organizationId } = escopo;
  const [dock, vehicle, driver] = await Promise.all([
    prisma.mapObject.findFirst({
      where: {
        id: input.dockId,
        organizationId,
        floorPlanId: input.floorPlanId,
        type: "EXIT",
      },
      select: { id: true },
    }),
    prisma.vehicle.findFirst({
      where: { id: input.vehicleId, organizationId, isActive: true },
      select: { id: true, plate: true },
    }),
    input.driverId
      ? prisma.collaborator.findFirst({
          where: {
            id: input.driverId,
            organizationId,
            isActive: true,
            role: { equals: DRIVER_ROLE, mode: "insensitive" },
          },
          select: { id: true },
        })
      : null,
  ]);
  if (!dock)
    throw new ORPCError("NOT_FOUND", { message: "Doca não encontrada" });
  if (!vehicle)
    throw new ORPCError("NOT_FOUND", {
      message: "Veículo não encontrado ou inativo",
    });
  if (input.driverId && !driver)
    throw new ORPCError("NOT_FOUND", { message: "Motorista não encontrado" });

  return prisma
    .$transaction(async (tx) => {
      const [dockBusy, vehicleBusy] = await Promise.all([
        tx.deliveryLoad.findFirst({
          where: {
            organizationId,
            dockId: dock.id,
            status: { in: [...OPEN_LOAD_STATUSES] },
          },
          select: { id: true },
        }),
        tx.deliveryLoad.findFirst({
          where: {
            organizationId,
            vehicleId: vehicle.id,
            status: { in: [...OPEN_LOAD_STATUSES] },
          },
          select: { id: true },
        }),
      ]);
      if (dockBusy)
        throw new ORPCError("BAD_REQUEST", {
          message: "Esta doca já tem uma carga aberta",
        });
      if (vehicleBusy)
        throw new ORPCError("BAD_REQUEST", {
          message: `O veículo ${vehicle.plate} já está em outra carga aberta`,
        });
      return tx.deliveryLoad.create({
        data: {
          organizationId,
          floorPlanId: input.floorPlanId,
          dockId: dock.id,
          vehicleId: vehicle.id,
          driverId: driver?.id ?? null,
          createdById: escopo.userId,
        },
        select: { id: true },
      });
    })
    .catch((error: unknown) => {
      if ((error as { code?: string } | null)?.code === "P2002")
        throw new ORPCError("BAD_REQUEST", {
          message: "Doca ou veículo já tem carga aberta",
        });
      throw error;
    });
}

/** "Doca N" da planta; sem ela, cria a área de saída na parede da frente do galpão (o Station não desenha a planta). */
async function docaPeloNumero(
  organizationId: string,
  userId: string,
  floorPlanId: string,
  dockNumber: number,
) {
  const name = `Doca ${dockNumber}`;
  const existing = (await listDocks(organizationId, floorPlanId)).find(
    (dock) => (dock.name ?? "").trim().toLowerCase() === name.toLowerCase(),
  );
  if (existing) return existing.id;
  const floorPlan = await prisma.floorPlan.findFirst({
    where: { id: floorPlanId, organizationId },
    select: {
      heightM: true,
      layers: { orderBy: { order: "asc" }, take: 1, select: { id: true } },
    },
  });
  const layerId = floorPlan?.layers[0]?.id;
  if (!floorPlan || !layerId)
    throw new ORPCError("BAD_REQUEST", {
      message: "O galpão está sem camadas na planta",
    });
  const geometry = {
    kind: "RECT",
    x: DOCK_GAP_M + (dockNumber - 1) * (DOCK_WIDTH_M + DOCK_GAP_M),
    y: Math.max(0, floorPlan.heightM - DOCK_DEPTH_M),
    width: DOCK_WIDTH_M,
    height: DOCK_DEPTH_M,
    rotation: 0,
  } satisfies Prisma.InputJsonObject;
  const created = await prisma.mapObject.create({
    data: {
      organizationId,
      floorPlanId,
      layerId,
      lastEditedById: userId,
      type: "EXIT",
      name,
      shapeKind: "RECT",
      geometry,
    },
    select: { id: true },
  });
  return created.id;
}

/** Placa já cadastrada é o mesmo veículo; nova vira veículo da frota própria. */
async function veiculoPelaPlaca(
  organizationId: string,
  plate: string,
  kind: VehicleKind,
) {
  const normalized = plate
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  if (normalized.length < 5)
    throw new ORPCError("BAD_REQUEST", { message: "Placa inválida" });
  const vehicle = await prisma.vehicle.upsert({
    where: { organizationId_plate: { organizationId, plate: normalized } },
    update: { isActive: true },
    create: { organizationId, plate: normalized, kind },
    select: { id: true },
  });
  return vehicle.id;
}

export type VeiculoDaDoca =
  | { id: string }
  | { plate: string; kind: VehicleKind };
export type MotoristaDaDoca =
  | { id: string }
  | { name: string; employment: "CLT" | "TERCEIRO" }
  | null;

/** Encosta o veículo na doca pelo número dela, criando doca, veículo e motorista que faltarem. */
export async function encostarNaDoca(
  escopo: { organizationId: string; userId: string },
  input: {
    floorPlanId: string;
    dockNumber: number;
    vehicle: VeiculoDaDoca;
    driver: MotoristaDaDoca;
  },
) {
  const { organizationId } = escopo;
  const dockId = await docaPeloNumero(
    organizationId,
    escopo.userId,
    input.floorPlanId,
    input.dockNumber,
  );
  const vehicleId =
    "id" in input.vehicle
      ? input.vehicle.id
      : await veiculoPelaPlaca(
          organizationId,
          input.vehicle.plate,
          input.vehicle.kind,
        );
  let driverId: string | null = null;
  if (input.driver && "id" in input.driver) driverId = input.driver.id;
  else if (input.driver)
    driverId = (
      await prisma.collaborator.create({
        data: {
          organizationId,
          name: input.driver.name.trim(),
          role: DRIVER_ROLE,
          employment: input.driver.employment,
        },
        select: { id: true },
      })
    ).id;
  return abrirCargaNaDoca(escopo, {
    floorPlanId: input.floorPlanId,
    dockId,
    vehicleId,
    driverId,
  });
}

/**
 * Libera a doca de um veículo que encostou e saiu sem levar pedido: a carga é cancelada. Carga com pedido não sai por
 * aqui: a saída dá baixa no estoque e passa pela conferência, em Entregas.
 */
export async function liberarDoca(
  escopo: { organizationId: string; userId: string },
  input: { floorPlanId: string; loadId: string },
) {
  const load = await prisma.deliveryLoad.findFirst({
    where: {
      id: input.loadId,
      organizationId: escopo.organizationId,
      floorPlanId: input.floorPlanId,
      status: { in: [...OPEN_LOAD_STATUSES] },
    },
    select: { id: true, _count: { select: { sales: true } } },
  });
  if (!load)
    throw new ORPCError("NOT_FOUND", { message: "A doca já está livre" });
  if (load._count.sales > 0)
    throw new ORPCError("BAD_REQUEST", {
      message:
        "Esta carga tem pedidos: a saída dá baixa no estoque, faça em Entregas no NERP",
    });
  await prisma.$transaction(async (tx) => {
    await tx.deliveryLoad.update({
      where: { id: load.id },
      data: { status: "CANCELLED" },
    });
    await cancelarTarefasAbertas(tx, { deliveryLoadId: load.id });
  });
  return { id: load.id };
}

export { VEHICLE_KINDS };
