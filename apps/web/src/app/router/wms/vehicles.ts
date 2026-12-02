import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { chaveTemPrefixoDaOrg } from "@/features/uploads/server/posse";
import prisma from "@/lib/db";
import { z } from "zod";

const vehicleSelect = {
  id: true,
  plate: true,
  model: true,
  kind: true,
  capacityKg: true,
  isActive: true,
  source: true,
  bodyColor: true,
  bodyLogoKey: true,
  cabColor: true,
  carrier: { select: { id: true, name: true } },
} as const;

export const listVehicles = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({ onlyActive: z.boolean().optional() }))
  .handler(async ({ input, context }) => {
    const vehicles = await prisma.vehicle.findMany({
      where: {
        organizationId: context.org.id,
        ...(input.onlyActive ? { isActive: true } : {}),
      },
      orderBy: { plate: "asc" },
      select: vehicleSelect,
    });
    return { vehicles };
  });

// Placa em maiúsculas sem traço ("abc-1d23" → "ABC1D23"): a mesma placa não entra duas vezes.
const normalizePlate = (plate: string) =>
  plate.toUpperCase().replace(/[^A-Z0-9]/g, "");

export const saveVehicle = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      id: z.string().optional(),
      plate: z.string().trim().min(5, "Informe a placa").max(10),
      model: z.string().trim().max(60).nullable(),
      kind: z.enum(["VAN", "BAU", "TRUCK", "CARRETA"]),
      capacityKg: z.number().int().positive().max(100_000).nullable(),
      carrierId: z.string().nullable(),
      isActive: z.boolean().default(true),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    const organizationId = context.org.id;
    if (input.carrierId) {
      const carrier = await prisma.supplier.findFirst({
        where: { id: input.carrierId, organizationId },
        select: { id: true },
      });
      if (!carrier)
        throw errors.NOT_FOUND({ message: "Transportadora não encontrada" });
    }
    const plate = normalizePlate(input.plate);
    const duplicate = await prisma.vehicle.findFirst({
      where: {
        organizationId,
        plate,
        ...(input.id ? { NOT: { id: input.id } } : {}),
      },
      select: { id: true },
    });
    if (duplicate)
      throw errors.BAD_REQUEST({
        message: `A placa ${plate} já está cadastrada`,
      });
    const data = {
      plate,
      model: input.model || null,
      kind: input.kind,
      capacityKg: input.capacityKg,
      carrierId: input.carrierId,
      isActive: input.isActive,
    };
    if (input.id) {
      const existing = await prisma.vehicle.findFirst({
        where: { id: input.id, organizationId },
        select: { id: true, source: true },
      });
      if (!existing)
        throw errors.NOT_FOUND({ message: "Veículo não encontrado" });
      // Veículo espelhado do ERP da empresa é só leitura: o cadastro dele é lá (spec wms-p2a).
      if (existing.source === "ERP")
        throw errors.FORBIDDEN({
          message: "Este veículo vem do ERP da empresa: edite lá",
        });
      await prisma.vehicle.update({ where: { id: existing.id }, data });
      return { id: existing.id };
    }
    const created = await prisma.vehicle.create({
      data: { ...data, organizationId },
      select: { id: true },
    });
    return { id: created.id };
  });

// Visual do baú no galpão 3D (specs/station-galpao.md, seção 7). Vale também para veículo do ERP: é dado só do NERP.
export const saveVehicleLook = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      id: z.string(),
      bodyColor: z
        .string()
        .regex(/^#[0-9a-f]{6}$/i, "Cor inválida")
        .nullable(),
      bodyLogoKey: z.string().trim().min(1).max(300).nullable(),
      cabColor: z
        .string()
        .regex(/^#[0-9a-f]{6}$/i, "Cor inválida")
        .nullable()
        .optional(),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    const organizationId = context.org.id;
    const vehicle = await prisma.vehicle.findFirst({
      where: { id: input.id, organizationId },
      select: { id: true, bodyLogoKey: true },
    });
    if (!vehicle) throw errors.NOT_FOUND({ message: "Veículo não encontrado" });
    const isSameLogo = input.bodyLogoKey === vehicle.bodyLogoKey;
    if (
      input.bodyLogoKey &&
      !isSameLogo &&
      !chaveTemPrefixoDaOrg(input.bodyLogoKey, organizationId)
    )
      throw errors.BAD_REQUEST({
        message: "Logo inválida: envie a imagem de novo",
      });
    await prisma.vehicle.update({
      where: { id: vehicle.id },
      data: {
        bodyColor: input.bodyColor?.toLowerCase() ?? null,
        bodyLogoKey: input.bodyLogoKey,
        ...(input.cabColor !== undefined
          ? { cabColor: input.cabColor?.toLowerCase() ?? null }
          : {}),
      },
    });
    return { id: vehicle.id };
  });
