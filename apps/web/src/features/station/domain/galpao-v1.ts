// Contrato "Galpão v1" (spec wms-p2a do NERP, 0137 do Órbita): o que a sala do galpão desenha, venha o dado do WMS do
// NERP ou do ERP do cliente pela ponte do NERP. Nomes do negócio, não das tabelas de quem entrega. Campo novo
// opcional não muda a versão; `contractVersion` diferente de 1 é recusado como "versão incompatível".
import { z } from "zod";


export const galpaoResumoSchema = z.object({
  id: z.string(),
  name: z.string(),
  storeName: z.string(),
  widthM: z.number(),
  lengthM: z.number(),
  ceilingHeightM: z.number().nullable(),
  branchCode: z.string().nullable(),
  streetCount: z.number(),
});

export const listaDeGalpoesSchema = z.object({ warehouses: z.array(galpaoResumoSchema) });

const rectPlacementSchema = z.object({ x: z.number(), y: z.number(), width: z.number(), height: z.number(), rotation: z.number() });

export const GALPAO_CONTRACT_VERSION = 1;

const taskSchema = z.object({
  id: z.string(),
  type: z.string(),
  status: z.string(),
  productId: z.string(),
  lotId: z.string().nullable(),
  fromAddress: z.string().nullable(),
  toAddress: z.string().nullable(),
  quantity: z.number(),
  /** Mesmo id de usuário no NERP e no Órbita (sync de login): é o que liga a tarefa ao avatar. */
  assigneeId: z.string().nullable(),
  assigneeFirstName: z.string().nullable(),
  startedAt: z.string().nullable(),
  scannedAt: z.string().nullable(),
  scannedAddress: z.string().nullable(),
  isLate: z.boolean(),
});

export const galpaoV1Schema = z.object({
  contractVersion: z.literal(GALPAO_CONTRACT_VERSION),
  /** De onde vem o galpão: o WMS do NERP ou o espelho do ERP do cliente. */
  source: z.enum(["NERP", "ERP"]),
  sourceSyncedAt: z.string().nullable(),
  capabilities: z.array(z.string()),
  tasks: z.object({
    inProgress: z.array(taskSchema),
    pendingByType: z.array(z.object({ type: z.string(), pending: z.number(), late: z.number() })),
    doneTodayByAssignee: z.array(z.object({ assigneeId: z.string().nullable(), assigneeFirstName: z.string().nullable(), done: z.number() })),
  }),
  warehouse: z.object({
    id: z.string(),
    name: z.string(),
    storeName: z.string(),
    branchCode: z.string().nullable(),
    widthM: z.number(),
    lengthM: z.number(),
    ceilingHeightM: z.number().nullable(),
    addressMask: z.string().nullable(),
    addressingMode: z.enum(["VARIAVEL", "MISTO"]).optional(),
    pickingMaxLevel: z.number().optional(),
  }),
  areas: z.array(z.object({ id: z.string(), type: z.string(), name: z.string().nullable(), geometry: z.unknown(), heightM: z.number().nullable(), updatedAt: z.string().optional() })),
  racks: z.array(
    z.object({
      id: z.string(),
      streetId: z.string(),
      streetCode: z.string(),
      streetName: z.string(),
      building: z.number(),
      name: z.string(),
      widthMm: z.number(),
      heightMm: z.number(),
      depthMm: z.number(),
      positionWidthsMm: z.array(z.number()),
      levelHeightsMm: z.array(z.number()),
      /** Carga máxima de cada nível, em kg. Versões antigas do NERP não mandam. */
      levelMaxWeightsKg: z.array(z.number().nullable()).optional(),
      /** Vagas no chão de uma área da planta (recebimento, expedição…). `null` ou ausente: porta-palete. */
      floorArea: z.object({ id: z.string(), type: z.string(), name: z.string().nullable() }).nullable().optional(),
      placement: rectPlacementSchema.nullable(),
    }),
  ),
  cells: z.array(
    z.object({
      shelfId: z.string(),
      rackId: z.string(),
      level: z.number(),
      position: z.number(),
      address: z.string(),
      /** Spec 0139: no galpão misto, picking (lugar fixo do produto) ou pulmão. Versões antigas do NERP não mandam. */
      role: z.enum(["PICKING", "PULMAO"]).nullable().optional(),
      fixedProductId: z.string().nullable().optional(),
      pickingMinQty: z.number().nullable().optional(),
      pickingMaxQty: z.number().nullable().optional(),
      /** Largura e posição do endereço no prédio (nível dividido, como o picking no chão do espelho do ERP). */
      widthMm: z.number().optional(),
      xMm: z.number().optional(),
    }),
  ),
  items: z.array(
    z.object({
      id: z.string(),
      shelfId: z.string(),
      rackId: z.string(),
      level: z.number(),
      position: z.number(),
      address: z.string(),
      productId: z.string(),
      quantity: z.number(),
      lot: z.string().nullable(),
      expiresAt: z.string().nullable(),
    }),
  ),
  products: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      sku: z.string().nullable(),
      barcode: z.string().nullable(),
      imageUrl: z.string().nullable(),
      /** Fornecedor do produto. Versões antigas do NERP não mandam. */
      supplierName: z.string().nullable().optional(),
      unit: z.string(),
      packQty: z.number().nullable(),
      // Medida da unidade: usada quando o produto não tem a da caixa (cada unidade vira uma caixinha).
      unitWidthMm: z.number().nullable().optional(),
      unitHeightMm: z.number().nullable().optional(),
      unitDepthMm: z.number().nullable().optional(),
      packWidthMm: z.number().nullable(),
      packHeightMm: z.number().nullable(),
      packDepthMm: z.number().nullable(),
      minStock: z.number(),
      stock: z.number(),
      addressedQuantity: z.number(),
      /** Quanto os endereços passam do saldo (venda ou ajuste que não baixou o endereço). Versões antigas não mandam. */
      overAddressedQuantity: z.number().optional(),
      /** Ocorrências abertas (avaria, vencido…): fora do disponível, ainda no saldo físico. Versões antigas não mandam. */
      blockedQuantity: z.number().optional(),
      availableStock: z.number().optional(),
    }),
  ),
  unaddressed: z.object({ productCount: z.number(), quantity: z.number() }),
  /** Ocorrências abertas do galpão (spec wms-p1-ocorrencias do NERP). Versões antigas não mandam. */
  occurrences: z
    .array(
      z.object({
        id: z.string(),
        productId: z.string(),
        /** Lote em que está (`items[].id`). */
        lotId: z.string().nullable(),
        address: z.string().nullable(),
        lot: z.string().nullable(),
        type: z.string(),
        origin: z.string(),
        quantity: z.number(),
        totalCost: z.number(),
        status: z.string(),
        reportedAt: z.string(),
        reportedByFirstName: z.string().nullable(),
      }),
    )
    .optional(),
  losses: z.object({ blockedQuantity: z.number(), blockedCost: z.number(), discardedThisMonthCost: z.number() }).optional(),
  /** Cargas abertas nas docas (spec wms-entregas do NERP): só placa, tipo, primeiro nome e situação. Versões antigas não mandam. */
  loads: z
    .array(
      z.object({
        id: z.string(),
        dockId: z.string().nullable(),
        status: z.string(),
        vehicle: z.object({
          plate: z.string(),
          kind: z.string(),
          capacityKg: z.number().nullable(),
          bodyColor: z.string().nullable().optional(),
          cabColor: z.string().nullable().optional(),
          bodyLogoUrl: z.string().nullable().optional(),
        }),
        driver: z.object({ firstName: z.string().nullable(), employment: z.string().nullable() }).nullable(),
        sales: z.array(z.object({ saleNumber: z.number(), customerFirstName: z.string().nullable() })),
        weightKg: z.number(),
        /** Carga conferida no NERP. Sem isso, o caminhão tem só pedidos vinculados. Versões antigas não mandam. */
        isLoadConfirmed: z.boolean().optional(),
        loadedAt: z.string().nullable().optional(),
        loadedByFirstName: z.string().nullable().optional(),
      }),
    )
    .optional(),
});

export const galpaoVersaoSchema = z.object({ version: z.string(), checkedAt: z.string() });

export type GalpaoResumo = z.infer<typeof galpaoResumoSchema>;
export type GalpaoV1 = z.infer<typeof galpaoV1Schema>;
export type GalpaoVersao = z.infer<typeof galpaoVersaoSchema>;
export type GalpaoOcorrencia = NonNullable<GalpaoV1["occurrences"]>[number];
export type GalpaoCarga = NonNullable<GalpaoV1["loads"]>[number];
export type GalpaoTarefa = GalpaoV1["tasks"]["inProgress"][number];

/** Tipos de área que o editor da planta desenha (spec 0138). Porta-palete, parede, texto e pino ficam de fora. */
export const EDITABLE_AREA_TYPES = ["ENTRANCE", "SECTOR", "EXIT", "DEPOSIT", "RESTRICTED_AREA", "AISLE"] as const;
export type EditableAreaType = (typeof EDITABLE_AREA_TYPES)[number];

const areaRectSchema = z.object({ x: z.number().finite(), y: z.number().finite(), width: z.number().finite().positive(), height: z.number().finite().positive(), rotation: z.number().finite() });
export const editableAreaSchema = z.object({ type: z.enum(EDITABLE_AREA_TYPES), name: z.string().trim().max(60).nullable(), geometry: areaRectSchema });
export type EditableArea = z.infer<typeof editableAreaSchema>;

/** Uma mudança do editor: a versão lida vai junto, para o NERP recusar quem leu antes de outra mudança. */
export const areaChangeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("create"), area: editableAreaSchema }),
  z.object({ kind: z.literal("update"), id: z.string(), expectedUpdatedAt: z.string(), area: editableAreaSchema }),
  z.object({ kind: z.literal("delete"), id: z.string(), expectedUpdatedAt: z.string() }),
]);
export type AreaChange = z.infer<typeof areaChangeSchema>;

export const areaChangeResultsSchema = z.object({
  results: z.array(
    z.discriminatedUnion("status", [
      z.object({ status: z.literal("ok"), id: z.string(), updatedAt: z.string(), slots: z.object({ before: z.number(), after: z.number() }).optional() }),
      z.object({ status: z.literal("conflict") }),
      z.object({ status: z.literal("refused"), reason: z.string() }),
    ]),
  ),
});
export type AreaChangeResult = z.infer<typeof areaChangeResultsSchema>["results"][number];

/** Número do chão na placa de nível: 0 quando a máscara do galpão usa `NIVEL0` (WMS que conta do zero), 1 nos demais. */
export function firstLevelNumber(addressMask: string | null): 0 | 1 {
  return addressMask?.toUpperCase().match(/[A-Z]+0?/g)?.includes("NIVEL0") ? 0 : 1;
}

/** Pátio das docas (spec 0140): docas da sala com o veículo de cada uma, frota livre e motoristas (nome abreviado). */
export const VEHICLE_KINDS = ["VAN", "BAU", "TRUCK", "CARRETA"] as const;
export const quadroDeDocasSchema = z.object({
  docks: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      load: z
        .object({
          id: z.string(),
          status: z.string(),
          plate: z.string(),
          kind: z.string(),
          driverName: z.string().nullable(),
          salesCount: z.number(),
        })
        .nullable(),
    }),
  ),
  vehicles: z.array(z.object({ id: z.string(), plate: z.string(), kind: z.string(), model: z.string().nullable(), isBusy: z.boolean() })),
  drivers: z.array(z.object({ id: z.string(), name: z.string(), employment: z.string().nullable() })),
});
export type QuadroDeDocas = z.infer<typeof quadroDeDocasSchema>;

export const encostarNaDocaSchema = z.object({
  dockNumber: z.number().int().min(1).max(40),
  vehicle: z.union([z.object({ id: z.string() }), z.object({ plate: z.string().trim().min(5).max(10), kind: z.enum(VEHICLE_KINDS) })]),
  driver: z.union([z.object({ id: z.string() }), z.object({ name: z.string().trim().min(2).max(80), employment: z.enum(["CLT", "TERCEIRO"]) })]).nullable(),
});
export type EncostarNaDoca = z.infer<typeof encostarNaDocaSchema>;
