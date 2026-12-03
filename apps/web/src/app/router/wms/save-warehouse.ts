import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import {
  DEFAULT_ADDRESS_MASK,
  isValidAddressMask,
} from "@/features/wms/lib/address";
import prisma from "@/lib/db";
import { comporGalpao } from "@/features/wms/server/compor";
import { z } from "zod";

/** Camadas do galpão no editor de planta (Lojas e Mapas). */
const WAREHOUSE_LAYERS = ["Estrutura", "Porta-paletes", "Áreas e docas"];

const warehouseFields = z.object({
  name: z.string().trim().min(1, "Informe o nome do galpão"),
  widthM: z.number().min(5).max(500),
  lengthM: z.number().min(5).max(500),
  ceilingHeightM: z.number().min(2).max(40),
  branchCode: z.string().trim().max(20).nullable(),
  addressMask: z
    .string()
    .trim()
    .refine(
      isValidAddressMask,
      "A máscara precisa ter RUA, PREDIO, NIVEL (ou NIVEL0) e APTO",
    ),
  /** Spec wms-p2c: variável (padrão) ou misto, com picking até o nível N. */
  addressingMode: z.enum(["VARIAVEL", "MISTO"]).default("VARIAVEL"),
  pickingMaxLevel: z.number().int().min(1).max(10).default(1),
  /** Spec wms-espelho-swms: na criação, WMS do próprio NERP ou espelho do WMS do ERP (só leitura). */
  source: z.enum(["NERP", "ERP"]).default("NERP"),
});

// O galpão é a planta (FloorPlan) de uma loja da própria empresa: o CD. Sem `id` cria; com `id` atualiza.
export const saveWarehouse = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    warehouseFields.extend({ id: z.string().optional(), storeId: z.string() }),
  )
  .handler(async ({ input, context, errors }) => {
    if (input.id)
      (
        await comporGalpao(
          { organizationId: context.org.id, userId: context.user.id },
          input.id,
        )
      ).comandos("estrutura");
    const organizationId = context.org.id;
    const store = await prisma.store.findFirst({
      where: { id: input.storeId, organizationId },
      select: { id: true },
    });
    if (!store) throw errors.NOT_FOUND({ message: "Loja não encontrada" });

    const data = {
      name: input.name,
      storeId: store.id,
      widthM: input.widthM,
      heightM: input.lengthM,
      ceilingHeightM: input.ceilingHeightM,
      branchCode: input.branchCode || null,
      addressMask: input.addressMask.toUpperCase() || DEFAULT_ADDRESS_MASK,
      addressingMode: input.addressingMode,
      pickingMaxLevel: input.pickingMaxLevel,
    };

    if (input.id) {
      const existing = await prisma.floorPlan.findFirst({
        where: { id: input.id, organizationId, purpose: "WMS" },
        select: { id: true },
      });
      if (!existing)
        throw errors.NOT_FOUND({ message: "Galpão não encontrado" });
      await prisma.floorPlan.update({ where: { id: existing.id }, data });
      return { id: existing.id };
    }

    if (input.source === "ERP") {
      const connection = await prisma.erpConnection.findUnique({
        where: { organizationId },
        select: { kind: true, status: true },
      });
      if (!connection || connection.kind === "NATIVE")
        throw errors.BAD_REQUEST({
          message:
            "A empresa não tem ERP conectado: configure em Integrações antes de criar o espelho.",
        });
    }
    const created = await prisma.floorPlan.create({
      data: {
        ...data,
        source: input.source,
        organizationId,
        purpose: "WMS",
        layers: {
          create: WAREHOUSE_LAYERS.map((name, index) => ({
            organizationId,
            name,
            order: index,
          })),
        },
      },
      select: { id: true },
    });
    // Todo galpão nasce com as áreas do processo; quem usa só ajusta o tamanho (spec wms-areas-padrao).
    await (
      await comporGalpao(
        { organizationId, userId: context.user.id },
        created.id,
      )
    )
      .comandos("areas")
      .criarAreasQueFaltam(created.id);
    return { id: created.id };
  });
