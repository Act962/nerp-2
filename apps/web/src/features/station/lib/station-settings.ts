// Configuração da estação da empresa gravada no banco (specs 0119 e 0131). Usada no servidor e no navegador.
import { z } from "zod";
import { ROOM_KINDS, type RoomKindKey } from "../layout/room-kinds";
import { DEFAULT_TEMPLATE_KEY, STATION_TEMPLATES } from "../layout/station-templates";

export const ROOM_NAME_MAX_LENGTH = 40;
export const MAX_ROOMS_PER_ROW = 8;
/** Planta livre (spec 0131, seção 12): até 24 salas, guardadas nas mesmas duas listas. */
export const MAX_FREE_ROOMS = 24;
const MAX_ROOMS_PER_LIST = 12;

export const templateKeySchema = z.string().refine((key) => STATION_TEMPLATES.some((template) => template.key === key), "Modelo de estação desconhecido");

/** Nomes próprios das salas, pela chave da sala. Chave de sala que o modelo atual não tem é guardada mesmo assim (CB-10). */
export const roomNamesSchema = z.record(
  z.string().regex(/^(top|bottom)-\d{1,2}$/),
  z.string().trim().min(1).max(ROOM_NAME_MAX_LENGTH),
);

export type RoomNames = z.infer<typeof roomNamesSchema>;

export const ROOM_SIZES = ["s", "m", "l"] as const;
export type RoomSize = (typeof ROOM_SIZES)[number];
export const ROOM_SIZE_LABELS: Record<RoomSize, string> = { s: "Pequena", m: "Média", l: "Grande" };

/** Largura em metros de cada tamanho (spec 0131, D-2): os mesmos passos que os modelos já usam, para os móveis caberem. */
const ROOM_WIDTHS: Partial<Record<RoomKindKey, readonly [number, number, number]>> = {
  terminal: [8, 10, 12],
  chat: [12, 16, 24],
  workspace: [14, 18, 22],
  sales: [12, 16, 24],
  restroom: [6, 8, 10],
  production: [18, 24, 32],
};
const DEFAULT_WIDTHS = [10, 12, 16] as const;

export function roomWidth(kind: RoomKindKey, size: RoomSize): number {
  return (ROOM_WIDTHS[kind] ?? DEFAULT_WIDTHS)[ROOM_SIZES.indexOf(size)];
}

/** Largura livre que a planta do editor permite (spec 0131): fora disso os móveis da sala não cabem. */
export const ROOM_WIDTH_MIN = 6;
export const ROOM_WIDTH_MAX = 40;

/** Largura real da sala: a arrastada na planta, ou a do tamanho escolhido. */
export function stationRoomWidth(room: { kind: RoomKindKey; size: RoomSize; width?: number }): number {
  return room.width ?? roomWidth(room.kind, room.size);
}

/** Tamanho mais próximo de uma largura de modelo, para "Começar de um modelo" (RF-4). */
export function sizeForWidth(kind: RoomKindKey, width: number): RoomSize {
  const widths = ROOM_WIDTHS[kind] ?? DEFAULT_WIDTHS;
  let best = 0;
  widths.forEach((candidate, index) => {
    // Empate (largura no meio de dois tamanhos): fica o maior, para os móveis do modelo continuarem cabendo.
    if (Math.abs(candidate - width) <= Math.abs(widths[best] - width)) best = index;
  });
  return ROOM_SIZES[best];
}

export const PRODUCTION_ITEMS = ["cars", "heavy", "cargo"] as const;
export type ProductionItems = (typeof PRODUCTION_ITEMS)[number];
export const PRODUCTION_ITEM_LABELS: Record<ProductionItems, string> = { cars: "Carros", heavy: "Caminhões e tratores", cargo: "Cargas (caixas e paletes)" };

/** Nomes padrão de cada tipo de sala de Produção, quando a empresa não escolheu outros. */
export const PRODUCTION_DEFAULT_LABELS: Record<ProductionItems, { station: string; worker: string; entry: string; exit: string }> = {
  cars: { station: "Elevador", worker: "Mecânico", entry: "Pátio", exit: "Saída" },
  heavy: { station: "Box", worker: "Mecânico", entry: "Pátio", exit: "Saída" },
  cargo: { station: "Doca", worker: "Conferente", entry: "Recebimento", exit: "Expedição" },
};

const shortLabel = z.string().trim().min(1).max(24);

const roomKindSchema = z.custom<RoomKindKey>((kind) => typeof kind === "string" && kind in ROOM_KINDS, "Tipo de sala desconhecido");
const idSchema = z.string().min(1).max(64);

export const PRODUCTION_STATION_STYLES = ["lift", "bay", "desk"] as const;
export type ProductionStationStyle = (typeof PRODUCTION_STATION_STYLES)[number];
export const PRODUCTION_STATION_STYLE_LABELS: Record<ProductionStationStyle, string> = {
  lift: "Elevador (veículo erguido)",
  bay: "Vaga no piso (lavagem, conferência, estacionamento)",
  desk: "Mesa (recepção, O.S., escritório)",
};

/** Lados de uma sala na planta, vistos de cima: norte (-z, alto da tela), sul, leste (+x) e oeste. */
export const PLAN_SIDES = ["n", "s", "e", "w"] as const;
export type PlanSide = (typeof PLAN_SIDES)[number];
export const PLAN_SIDE_LABELS: Record<PlanSide, string> = { n: "Em cima", s: "Embaixo", e: "Direita", w: "Esquerda" };

export const PLAN_SIZE_MIN = 6;
export const PLAN_SIZE_MAX = 40;
/** A sala NERP desenha o galpão em escala real: um CD de verdade passa fácil de 40 m. */
export const WAREHOUSE_PLAN_SIZE_MAX = 120;

/** Docas por sala NERP. */
export const MAX_DOCKS = 12;

export const planSizeMaxOf = (kind: RoomKindKey) => (kind === "nerp" ? WAREHOUSE_PLAN_SIZE_MAX : PLAN_SIZE_MAX);
/** Terreno máximo (RNF-4), em metros. */
export const PLAN_TERRAIN_MAX_X = 160;
export const PLAN_TERRAIN_MAX_Z = 120;
const PLAN_COORD_LIMIT = 200;

/** Fundo mínimo por tipo: a fila do chat e o pátio da Produção precisam de 12 m; o resto cabe em 10. */
export function minRoomDepth(kind: RoomKindKey): number {
  return kind === "chat" || kind === "production" ? 12 : 10;
}

/**
 * Lugar da sala na planta livre: canto de cima à esquerda e tamanho em metros inteiros (grade de 1 m), lado da porta
 * principal (a sala se vira para ela, RF-30), portas extras e se é área aberta, sem parede (RF-31).
 */
export const roomPlanSchema = z.object({
  minX: z.number().int().min(-PLAN_COORD_LIMIT).max(PLAN_COORD_LIMIT),
  minZ: z.number().int().min(-PLAN_COORD_LIMIT).max(PLAN_COORD_LIMIT),
  sizeX: z.number().int().min(PLAN_SIZE_MIN).max(WAREHOUSE_PLAN_SIZE_MAX),
  sizeZ: z.number().int().min(PLAN_SIZE_MIN).max(WAREHOUSE_PLAN_SIZE_MAX),
  door: z.enum(PLAN_SIDES),
  /** Portas além da principal: lado e deslocamento do centro da parede, em metros (para a direita ou para baixo). */
  extraDoors: z
    .array(z.object({ side: z.enum(PLAN_SIDES), offset: z.number().int().min(-PLAN_SIZE_MAX).max(PLAN_SIZE_MAX) }))
    .max(2)
    .optional(),
  open: z.boolean().optional(),
  /**
   * Docas de caminhão (sala NERP, spec 0134): numa parede, `count` vãos largos, centrados em `offset` metros do meio da
   * parede (para a direita ou para baixo).
   */
  docks: z
    .object({ side: z.enum(PLAN_SIDES), count: z.number().int().min(1).max(MAX_DOCKS), offset: z.number().int().min(-WAREHOUSE_PLAN_SIZE_MAX).max(WAREHOUSE_PLAN_SIZE_MAX) })
    .optional(),
});

export type RoomPlan = z.infer<typeof roomPlanSchema>;

const hexColorSchema = z.string().regex(/^#[0-9a-f]{6}$/i, "Cor inválida");

/** Aparência da sala (seção 13, RF-38). Sem escolha, fica com as cores do tipo de sala. */
export const FLOOR_STYLES = ["checker", "planks", "dots", "plain", "none"] as const;
export type FloorStyle = (typeof FLOOR_STYLES)[number];
export const FLOOR_STYLE_LABELS: Record<FloorStyle, string> = { checker: "Quadriculado", planks: "Tábuas", dots: "Bolinhas", plain: "Liso", none: "Sem piso" };
export const NAME_PLACES = ["none", "floor", "wall"] as const;
export type NamePlace = (typeof NAME_PLACES)[number];
export const NAME_PLACE_LABELS: Record<NamePlace, string> = { none: "Não mostrar", floor: "No piso", wall: "Na parede do fundo" };

export const roomAppearanceSchema = z.object({
  wallColor: hexColorSchema.optional(),
  floorColor: hexColorSchema.optional(),
  floorStyle: z.enum(FLOOR_STYLES).optional(),
  namePlace: z.enum(NAME_PLACES).optional(),
});
export type RoomAppearance = z.infer<typeof roomAppearanceSchema>;

/** Giro de um posto ou veículo (RF-42), em graus, de 15 em 15. Os atalhos do painel são os quatro lados. */
export const STATION_ROTATIONS = [0, 90, 180, 270] as const;
export const rotationSchema = z.number().int().min(0).max(345).multipleOf(15);
/** Posição dentro da sala, no sistema dela (x ao longo da parede da porta, z do fundo para a porta), em metros. */
const localCoordinateSchema = z.number().min(-PLAN_SIZE_MAX).max(PLAN_SIZE_MAX);

/** Entrada do terreno (RF-39): lado do muro, deslocamento do meio dele e quem passa. */
export const GATE_USES = ["people", "vehicles", "both"] as const;
export type GateUse = (typeof GATE_USES)[number];
export const GATE_USE_LABELS: Record<GateUse, string> = { people: "Pessoas", vehicles: "Veículos", both: "Pessoas e veículos" };
export const MAX_GATES = 4;
export const gateSchema = z.object({
  side: z.enum(PLAN_SIDES),
  offset: z.number().int().min(-PLAN_COORD_LIMIT).max(PLAN_COORD_LIMIT),
  use: z.enum(GATE_USES),
});
export type StationGate = z.infer<typeof gateSchema>;

/** Tipos de veículo da Produção (Car Kit da Kenney). O motor 3D carrega um modelo para cada um. */
export const VEHICLE_MODELS = ["sedan", "suv", "hatchback-sports", "van", "truck", "truck-flat", "delivery", "tractor", "box"] as const;
export type VehicleModel = (typeof VEHICLE_MODELS)[number];
export const VEHICLE_MODEL_LABELS: Record<VehicleModel, string> = {
  sedan: "Sedã",
  suv: "SUV / picape",
  "hatchback-sports": "Hatch",
  van: "Van",
  truck: "Caminhão",
  "truck-flat": "Caminhão de carroceria",
  delivery: "Caminhão baú",
  tractor: "Trator",
  box: "Carga (caixas)",
};
/** Ajustes de tipo e cor por cartão (D-8): no máximo esta quantidade; os de cartões fechados são podados ao gravar. */
export const MAX_VEHICLE_OVERRIDES = 500;
/** `rotation`: giro a mais em relação à vaga ou ao posto onde o veículo está; ele volta a esse ângulo ao estacionar. */
export const vehicleOverrideSchema = z.object({
  model: z.enum(VEHICLE_MODELS).optional(),
  color: hexColorSchema.optional(),
  rotation: rotationSchema.optional(),
  /** Lugar escolhido arrastando, enquanto o cartão está numa coluna de espera desta sala (seção 13). */
  spot: z.object({ roomKey: z.string().regex(/^(top|bottom)-\d{1,2}$/), x: localCoordinateSchema, z: localCoordinateSchema }).optional(),
});
export type VehicleOverride = z.infer<typeof vehicleOverrideSchema>;

/** Largura (ao longo da parede da porta) e fundo da sala na planta livre. */
export function planWidthDepth(plan: RoomPlan): { width: number; depth: number } {
  const isDoorNorthSouth = plan.door === "n" || plan.door === "s";
  return isDoorNorthSouth ? { width: plan.sizeX, depth: plan.sizeZ } : { width: plan.sizeZ, depth: plan.sizeX };
}

export const stationRoomSchema = z.object({
  kind: roomKindSchema,
  size: z.enum(ROOM_SIZES),
  /** Largura arrastada na planta, em metros; ausente = a do tamanho. */
  width: z.number().int().min(ROOM_WIDTH_MIN).max(ROOM_WIDTH_MAX).optional(),
  name: z.string().trim().min(1).max(ROOM_NAME_MAX_LENGTH).optional(),
  /** Sala de chat: funil do número de WhatsApp (RF-5). Ausente = todos os funis. */
  trackingId: idSchema.optional(),
  /** Sala de Produção: o workspace que ela desenha (RF-11). */
  workspaceId: idSchema.optional(),
  /** Sala NERP: o galpão do WMS do NERP que ela desenha (spec 0134). */
  nerpWarehouseId: idSchema.optional(),
  /** Sala NERP: meta de tarefas por pessoa por dia, escolhida pelo gestor (spec 0143, RF-3). Ausente = sem meta. */
  taskGoalPerDay: z.number().int().min(1).max(500).optional(),
  /** O que a sala de Produção desenha nos postos: carros, veículos pesados ou cargas (transportadora). */
  items: z.enum(PRODUCTION_ITEMS).optional(),
  /** Nomes que a empresa usa (spec 0131): "Elevador" pode ser "Doca", "Mecânico" pode ser "Conferente". */
  stationLabel: shortLabel.optional(),
  workerLabel: shortLabel.optional(),
  entryLabel: shortLabel.optional(),
  exitLabel: shortLabel.optional(),
  /**
   * Colunas do workspace que aparecem nesta sala e como: "station" = posto com alguém trabalhando, "waiting" = vaga de
   * espera. Uma coluna mora numa sala só; o veículo anda de uma sala para outra quando o cartão muda de coluna.
   */
  columnRoles: z.record(idSchema, z.enum(["station", "waiting"])).optional(),
  /** Como o posto aparece: elevador, vaga no piso ou mesa (a ficha fica na mesa, sem o veículo). */
  stationStyle: z.enum(PRODUCTION_STATION_STYLES).optional(),
  /** Formato antigo (antes de `columnRoles`): pátio de entrada e saída; as demais colunas eram elevadores. */
  entryColumnIds: z.array(idSchema).max(20).optional(),
  exitColumnIds: z.array(idSchema).max(20).optional(),
  /** Usuário que trabalha em cada coluna-elevador; sem usuário, o personagem leva o nome da coluna (RF-15). */
  columnUserIds: z.record(idSchema, idSchema).optional(),
  /** Aparência (seção 13, RF-38). */
  appearance: roomAppearanceSchema.optional(),
  /** Ajustes de cada posto, pela coluna (RF-42): nome, cor e giro. */
  stationOverrides: z
    .record(
      idSchema,
      z.object({
        label: shortLabel.optional(),
        color: hexColorSchema.optional(),
        rotation: rotationSchema.optional(),
        /** Lugar escolhido arrastando o posto, dentro da sala dele. */
        x: localCoordinateSchema.optional(),
        z: localCoordinateSchema.optional(),
      }),
    )
    .optional(),
  /** Lugar na planta livre (seção 12). Ausente = a sala segue a fileira. */
  plan: roomPlanSchema.optional(),
});

export type StationRoom = z.infer<typeof stationRoomSchema>;

const ROW_MAX_LENGTH_M = 140;

export const stationRoomsSchema = z
  .object({
    /** "free": cada sala tem o seu `plan` e as fileiras são só a ordem da lista (seção 12). Ausente = fileiras. */
    mode: z.enum(["rows", "free"]).optional(),
    top: z.array(stationRoomSchema).min(1).max(MAX_ROOMS_PER_LIST),
    bottom: z.array(stationRoomSchema).max(MAX_ROOMS_PER_LIST),
    /** Entradas do terreno da planta livre (RF-39). */
    gates: z.array(gateSchema).max(MAX_GATES).optional(),
    /** Tipo e cor de veículo escolhidos no painel, por cartão (D-8). */
    vehicleOverrides: z
      .record(idSchema, vehicleOverrideSchema)
      .refine((overrides) => Object.keys(overrides).length <= MAX_VEHICLE_OVERRIDES, "Ajustes de veículos demais.")
      .optional(),
  })
  .superRefine((rows, context) => {
    const all = [...rows.top, ...rows.bottom];
    if (rows.mode === "free") refineFreePlan(all, context);
    else if (rows.top.length > MAX_ROOMS_PER_ROW || rows.bottom.length > MAX_ROOMS_PER_ROW) {
      context.addIssue({ code: "custom", message: `No máximo ${MAX_ROOMS_PER_ROW} salas por fileira.` });
    }
    // Com dois Terminais a chegada fica ambígua (RNF-2). Sem nenhum, a pessoa entra pela porta da primeira sala:
    // num galpão, chegar por um portal não faz sentido.
    if (all.filter((room) => room.kind === "terminal").length > 1) {
      context.addIssue({ code: "custom", message: "A estação pode ter só um Portal de chegada." });
    }
    (["top", "bottom"] as const).forEach((side) => {
      if (rows.mode === "free") return;
      const length = rows[side].reduce((sum, room) => sum + stationRoomWidth(room), 0);
      if (length > ROW_MAX_LENGTH_M) context.addIssue({ code: "custom", message: "Uma fileira ficou comprida demais: diminua ou tire salas." });
    });
    if (all.some((room) => room.kind === "production" && !room.workspaceId)) {
      context.addIssue({ code: "custom", message: "Escolha o workspace de cada sala de Produção." });
    }
    // Uma coluna numa sala só: senão o mesmo veículo apareceria em dois lugares.
    const usedColumns = new Set<string>();
    all.forEach((room) =>
      Object.keys(room.columnRoles ?? {}).forEach((columnId) => {
        if (usedColumns.has(columnId)) context.addIssue({ code: "custom", message: "Uma coluna do workspace está em duas salas: deixe-a em uma só." });
        usedColumns.add(columnId);
      }),
    );
  });

export type StationRooms = z.infer<typeof stationRoomsSchema>;

function overlapsPlan(first: RoomPlan, second: RoomPlan): boolean {
  return (
    first.minX < second.minX + second.sizeX &&
    second.minX < first.minX + first.sizeX &&
    first.minZ < second.minZ + second.sizeZ &&
    second.minZ < first.minZ + first.sizeZ
  );
}

/** Regras da planta que só dependem dos retângulos (RF-34, RNF-4). Porta bloqueada e caminho: `layout/plan-check.ts`. */
function refineFreePlan(all: readonly StationRoom[], context: z.RefinementCtx) {
  if (all.length > MAX_FREE_ROOMS) context.addIssue({ code: "custom", message: `No máximo ${MAX_FREE_ROOMS} salas.` });
  const plans = all.flatMap((room) => (room.plan ? [room.plan] : []));
  if (plans.length !== all.length) {
    context.addIssue({ code: "custom", message: "Toda sala da planta livre precisa de um lugar." });
    return;
  }
  all.forEach((room) => {
    const sizeMax = planSizeMaxOf(room.kind);
    if (room.plan!.sizeX > sizeMax || room.plan!.sizeZ > sizeMax) {
      context.addIssue({ code: "custom", message: `${room.name ?? ROOM_KINDS[room.kind].label}: no máximo ${sizeMax} m de lado.` });
    }
    if (planWidthDepth(room.plan!).depth < minRoomDepth(room.kind)) {
      context.addIssue({ code: "custom", message: `${room.name ?? ROOM_KINDS[room.kind].label}: fundo menor que ${minRoomDepth(room.kind)} m.` });
    }
  });
  for (let first = 0; first < plans.length; first++) {
    for (let second = first + 1; second < plans.length; second++) {
      if (overlapsPlan(plans[first], plans[second])) {
        context.addIssue({ code: "custom", message: "Duas salas estão uma em cima da outra." });
        return;
      }
    }
  }
  const spanX = Math.max(...plans.map((plan) => plan.minX + plan.sizeX)) - Math.min(...plans.map((plan) => plan.minX));
  const spanZ = Math.max(...plans.map((plan) => plan.minZ + plan.sizeZ)) - Math.min(...plans.map((plan) => plan.minZ));
  if (spanX > PLAN_TERRAIN_MAX_X || spanZ > PLAN_TERRAIN_MAX_Z) {
    context.addIssue({ code: "custom", message: `O terreno passou de ${PLAN_TERRAIN_MAX_X} × ${PLAN_TERRAIN_MAX_Z} m.` });
  }
}

export interface StationSettings {
  templateKey: string;
  roomNames: RoomNames;
  /** `null`: a estação nunca passou pelo editor de salas e segue o modelo (CB-1). */
  rooms: StationRooms | null;
  version: number;
}

/** Lê o que veio do banco sem confiar nele: valor inválido vira o padrão, não derruba a página (RNF-6). */
export function parseStationSettings(stored: { templateKey: string; roomNames: unknown; rooms?: unknown; version: number }): StationSettings {
  const templateKey = templateKeySchema.safeParse(stored.templateKey);
  const roomNames = roomNamesSchema.safeParse(stored.roomNames ?? {});
  const rooms = stored.rooms ? stationRoomsSchema.safeParse(stored.rooms) : null;
  return {
    templateKey: templateKey.success ? templateKey.data : DEFAULT_TEMPLATE_KEY,
    roomNames: roomNames.success ? roomNames.data : {},
    rooms: rooms?.success ? rooms.data : null,
    version: stored.version,
  };
}

/** Fileiras de um modelo, no formato do editor (RF-4). Os nomes já dados às salas vão junto. */
export function roomsFromTemplate(templateKey: string, roomNames: RoomNames = {}): StationRooms {
  const template = STATION_TEMPLATES.find((candidate) => candidate.key === templateKey) ?? STATION_TEMPLATES[0];
  const toRooms = (side: "top" | "bottom") =>
    template[side].map(([kind, width, customName], index): StationRoom => {
      const name = roomNames[`${side}-${index}`] ?? customName;
      return { kind, size: sizeForWidth(kind, width), ...(name ? { name } : {}) };
    });
  return { top: toRooms("top"), bottom: toRooms("bottom") };
}
