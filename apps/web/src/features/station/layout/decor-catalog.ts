// Catálogo da decoração da estação (spec 0118, D-3). Por enquanto todos os itens são grátis: preço e loja entram com o
// fluxo de STARS. Um item com unidades colocadas nunca sai daqui: só ganha `retired` (CB-5).
// Medidas: a pegada no piso já em metros, com a escala aplicada; `offsetX/offsetZ` é quanto o centro do modelo está
// deslocado do pivô dele (alguns modelos do Kenney têm o pivô num canto).
export type DecorCategory = "atendimento" | "escritorio" | "sala" | "banheiro" | "plantas" | "tapetes" | "espaco" | "oficina" | "deposito" | "mercado";

export const DECOR_CATEGORIES: readonly { key: DecorCategory; label: string }[] = [
  { key: "atendimento", label: "Atendimento" },
  { key: "sala", label: "Sala de estar" },
  { key: "banheiro", label: "Banheiro" },
  { key: "plantas", label: "Plantas" },
  { key: "tapetes", label: "Tapetes" },
  { key: "escritorio", label: "Escritório" },
  { key: "espaco", label: "Estação espacial" },
  { key: "oficina", label: "Oficina" },
  { key: "deposito", label: "Depósito" },
  { key: "mercado", label: "Supermercado" },
];

export interface DecorItem {
  key: string;
  name: string;
  category: DecorCategory;
  /** Arquivo em public/station/models/furniture/ e o atlas de cores; `null` = montado em código (spec 0131, D-14). */
  model: { file: string; atlas: "kaykit" | "kenney" } | null;
  scale: number;
  /** Pegada no piso sem giro, em metros. */
  width: number;
  depth: number;
  offsetX: number;
  offsetZ: number;
  /** Tapete: dá para pisar e para pôr outro item em cima. */
  isWalkable?: boolean;
  retired?: boolean;
  /** Funções que o móvel aceita nas configurações (spec 0131, RF-57). Sem a lista: só "Sem função". */
  roles?: readonly ItemRole[];
}

/** Função de um móvel (spec 0131, seção 15). Vale na sala onde ele está. */
export type ItemRole = "attendant_seat" | "waiting_seat" | "queue_spot" | "work_desk" | "equipment_operator" | "stock_worker";

export const ITEM_ROLES: readonly ItemRole[] = ["attendant_seat", "waiting_seat", "queue_spot", "work_desk", "equipment_operator", "stock_worker"];

export const ITEM_ROLE_LABELS: Record<ItemRole, string> = {
  attendant_seat: "Cadeira de atendente",
  waiting_seat: "Cadeira de espera",
  queue_spot: "Lugar de fila",
  work_desk: "Mesa de trabalho",
  equipment_operator: "Operador do equipamento",
  stock_worker: "Posto de estoquista",
};

/** Funções que pedem uma pessoa: quem senta na cadeira e de quem é a mesa. */
export const ROLES_WITH_PERSON: readonly ItemRole[] = ["attendant_seat", "work_desk", "equipment_operator", "stock_worker"];

/** Galpão (spec 0134): quem opera o equipamento e quem trabalha no posto aparece nele, com o nome. */
export const CREW_ROLES: readonly ItemRole[] = ["equipment_operator", "stock_worker"];

const SEAT_ROLES: readonly ItemRole[] = ["attendant_seat", "waiting_seat"];
const DESK_ROLES: readonly ItemRole[] = ["work_desk"];

const kaykit = (key: string, name: string, category: DecorCategory, scale: number, width: number, depth: number, offsetX = 0, offsetZ = 0, isWalkable = false): DecorItem => ({
  key,
  name,
  category,
  model: { file: `${key}.glb`, atlas: "kaykit" },
  scale,
  width,
  depth,
  offsetX,
  offsetZ,
  isWalkable,
});

const kenney = (model: string, name: string, category: DecorCategory, scale: number, width: number, depth: number, offsetX = 0, offsetZ = 0): DecorItem => ({
  key: `kenney-${model}`,
  name,
  category,
  model: { file: `kenney-${model}.glb`, atlas: "kenney" },
  scale,
  width,
  depth,
  offsetX,
  offsetZ,
});

/** Item montado em código (`engine/trade-decor.ts`, `engine/room-pieces.ts`): o centro da pegada é o pivô, sem escala. */
const built = (key: string, name: string, category: DecorCategory, width: number, depth: number, extra: Pick<DecorItem, "roles" | "isWalkable"> = {}): DecorItem => ({
  key,
  name,
  category,
  model: null,
  scale: 1,
  width,
  depth,
  offsetX: 0,
  offsetZ: 0,
  ...extra,
});

/** Tamanhos dos móveis que, antes, a sala desenhava na medida dela (spec 0131, seção 15): a conversão usa o mais perto. */
export const MEETING_TABLE_LENGTHS = [3, 5, 7] as const;
export const PARTITION_LENGTHS = [4, 6, 8] as const;
export const STALL_WIDTHS = [3, 4, 5] as const;
export const ROOM_RUG_KINDS = ["common", "meeting", "agenda"] as const;

/** Móveis que eram da sala (spec 0131, seção 15), montados em `engine/room-pieces.ts` com as medidas de antes. */
const roomPieces: DecorItem[] = [
  built("guiche", "Guichê de atendimento", "atendimento", 3, 1),
  built("attendant-chair", "Cadeira com encosto", "atendimento", 0.55, 0.55, { roles: SEAT_ROLES }),
  built("waiting-chair", "Cadeira de espera", "atendimento", 0.55, 0.55, { roles: SEAT_ROLES }),
  built("queue-marker", "Marca de fila", "atendimento", 0.7, 0.7, { roles: ["queue_spot"], isWalkable: true }),
  built("wall-screen", "Tela de parede", "atendimento", 2.4, 0.3),
  built("wall-screen-large", "Tela de parede grande", "escritorio", 4, 0.3),
  built("workstation", "Mesa com computador", "escritorio", 2, 1, { roles: DESK_ROLES }),
  built("sales-desk", "Mesa de atendimento", "escritorio", 2.5, 0.85, { roles: DESK_ROLES }),
  built("stool", "Banqueta", "escritorio", 0.5, 0.5, { roles: SEAT_ROLES }),
  built("whiteboard", "Quadro de tarefas", "escritorio", 3, 0.3),
  built("field-board", "Mapa de campo", "escritorio", 5, 0.3),
  built("agenda-counter", "Balcão da agenda", "escritorio", 5.1, 1.05),
  built("agenda-board", "Quadro da agenda", "escritorio", 4.4, 0.3),
  built("safe", "Cofre", "escritorio", 2.2, 1.4),
  built("file-cabinet-tall", "Arquivo alto", "escritorio", 1.2, 0.72),
  built("file-cabinet-wide", "Arquivo largo", "escritorio", 1.2, 0.72),
  ...MEETING_TABLE_LENGTHS.map((length) => built(`meeting-table-${length}`, `Mesa de reunião ${length} m`, "escritorio", length, 2.4, { roles: DESK_ROLES })),
  built("round-table", "Mesa redonda", "sala", 2.2, 2.2),
  built("wood-chair", "Cadeira de madeira", "sala", 0.5, 0.5, { roles: SEAT_ROLES }),
  built("couch-large", "Sofá grande", "sala", 2.4, 1.3, { roles: SEAT_ROLES }),
  built("tall-locker", "Armário alto", "sala", 1.2, 1),
  ...ROOM_RUG_KINDS.map((kind, index) => built(`room-rug-${kind}`, ["Tapete grande da copa", "Tapete grande da reunião", "Tapete grande da agenda"][index], "tapetes", 7, 4.2, { isWalkable: true })),
  ...PARTITION_LENGTHS.map((length) => built(`partition-${length}`, `Divisória ${length} m`, "banheiro", 0.25, length)),
  ...STALL_WIDTHS.map((width) => built(`restroom-stall-${width}`, `Cabines ${width} m`, "banheiro", width, 1.6)),
  built("sink", "Pia", "banheiro", 1.4, 0.6),
  built("arrival-pad", "Plataforma de chegada", "espaco", 3.4, 3.4, { isWalkable: true }),
  built("holo-table", "Mesa holográfica grande", "espaco", 1.2, 1.2),
];

/** Tamanhos de palete (spec 0131, D-13): largura × fundo em metros. */
export const PALLET_SIZES = {
  pbr: { label: "PBR", width: 1, depth: 1.2 },
  square: { label: "quadrado", width: 1.2, depth: 1.2 },
  half: { label: "meio", width: 0.8, depth: 1.2 },
} as const;
export type PalletSize = keyof typeof PALLET_SIZES;
export const MAX_PALLET_LEVELS = 3;

const pallets: DecorItem[] = (Object.keys(PALLET_SIZES) as PalletSize[]).flatMap((size) =>
  Array.from({ length: MAX_PALLET_LEVELS + 1 }, (_, levels) => {
    const { label, width, depth } = PALLET_SIZES[size];
    const load = levels === 0 ? "vazio" : `${levels} ${levels === 1 ? "nível" : "níveis"}`;
    return built(`pallet-${size}-${levels}`, `Palete ${label} · ${load}`, "deposito", width, depth);
  }),
);

// Medidas tiradas dos limites de cada .glb (accessor POSITION) vezes a escala.
const withRoles = (item: DecorItem, roles: readonly ItemRole[]): DecorItem => ({ ...item, roles });

export const DECOR_CATALOG: readonly DecorItem[] = [
  ...roomPieces,
  withRoles(kaykit("armchair", "Poltrona", "sala", 0.5, 0.9, 0.8, 0, 0.025), SEAT_ROLES),
  withRoles(kaykit("armchair_pillows", "Poltrona com almofadas", "sala", 0.5, 0.9, 0.8, 0, 0.025), SEAT_ROLES),
  withRoles(kaykit("couch", "Sofá", "sala", 0.5, 1.5, 0.8, 0, 0.025), SEAT_ROLES),
  withRoles(kaykit("couch_pillows", "Sofá com almofadas", "sala", 0.5, 1.5, 0.8, 0, 0.025), SEAT_ROLES),
  kaykit("table_low", "Mesa de centro", "sala", 0.5, 1.2, 0.75),
  kaykit("table_small", "Mesinha", "sala", 0.5, 0.5, 0.5),
  kaykit("table_medium", "Mesa quadrada", "sala", 0.5, 1, 1),
  kaykit("lamp_standing", "Luminária de chão", "sala", 0.8, 0.8, 0.8),
  kaykit("shelf_B_large_decorated", "Estante baixa", "sala", 0.8, 1.6, 0.4, 0, 0.2),
  kaykit("shelf_B_small_decorated", "Estante pequena", "sala", 0.8, 0.8, 0.46, 0, 0.229),
  kaykit("cabinet_medium_decorated", "Armário", "sala", 0.6, 1.23, 0.6, 0.013, 0.001),
  kaykit("cabinet_small_decorated", "Armário pequeno", "sala", 0.8, 0.84, 0.88, -0.017, 0.042),
  kaykit("pictureframe_standing_A", "Quadro de pé", "sala", 1.2, 0.6, 0.45, 0, -0.022),
  kaykit("pictureframe_standing_B", "Quadro de pé largo", "sala", 1.2, 0.84, 0.43, 0, -0.008),
  kaykit("cactus_small_A", "Cacto pequeno", "plantas", 1.2, 0.6, 0.6),
  kaykit("cactus_small_B", "Cacto pequeno florido", "plantas", 1.2, 0.6, 0.6),
  kaykit("cactus_medium_A", "Cacto", "plantas", 1.2, 1.06, 1),
  kaykit("cactus_medium_B", "Cacto florido", "plantas", 1.2, 1.06, 1),
  kaykit("rug_oval_A", "Tapete oval", "tapetes", 0.8, 2.4, 1.6, 0, 0, true),
  kaykit("rug_oval_B", "Tapete oval estampado", "tapetes", 0.8, 2.4, 1.6, 0, 0, true),
  kaykit("rug_rectangle_A", "Tapete", "tapetes", 0.8, 2.4, 1.6, 0, 0, true),
  kaykit("rug_rectangle_stripes_A", "Tapete listrado", "tapetes", 0.8, 2.4, 1.6, 0, 0, true),
  kenney("computer-system", "Console", "escritorio", 1.8, 1.62, 1.25, 0, -0.045),
  kenney("computer-wide", "Computador", "escritorio", 1.8, 1.44, 0.96, 0, 0.054),
  kenney("table-display", "Mesa de exibição", "escritorio", 1.8, 2.23, 1.47, 0, 0.067),
  kenney("container-tall", "Contêiner alto", "espaco", 2, 1.2, 1.2),
  kenney("container-wide", "Contêiner", "espaco", 2, 1.2, 1.2),
  kenney("container-flat", "Caixa de carga", "espaco", 2, 1.32, 2.18, 0.06, 0.01),
  kenney("table-display-planet", "Mesa holográfica", "espaco", 2.2, 1.1, 1.1, -0.55, 0.55),
  kenney("rocks", "Pedras lunares", "espaco", 2, 2.22, 2.03, -1.11, 1.03),
  built("tool-wall", "Suporte de ferramentas", "oficina", 1.6, 0.3),
  built("workbench-vise", "Bancada com morsa", "oficina", 1.8, 0.75),
  built("tool-cart", "Carrinho de ferramentas", "oficina", 0.7, 0.5),
  built("tire-stack", "Pilha de pneus", "oficina", 0.75, 0.75),
  built("compressor", "Compressor", "oficina", 1, 0.5),
  built("floor-jack", "Macaco hidráulico", "oficina", 0.45, 1.2),
  ...pallets,
  built("pallet-rack", "Estante porta-palete", "deposito", 2.8, 1.25),
  built("forklift", "Empilhadeira", "deposito", 1.2, 2.7, { roles: ["equipment_operator"] }),
  built("reach-truck", "Empilhadeira retrátil", "deposito", 1.2, 2.4, { roles: ["equipment_operator"] }),
  built("manual-stacker", "Empilhadeira manual", "deposito", 0.9, 1.9, { roles: ["equipment_operator"] }),
  built("pallet-jack", "Transpaleteira", "deposito", 0.7, 1.75, { roles: ["equipment_operator"] }),
  built("picking-table", "Bancada de separação", "deposito", 1.8, 0.8, { roles: ["stock_worker"] }),
  built("office-desk", "Mesa de escritório", "deposito", 1.4, 0.75, { roles: DESK_ROLES }),
  built("box-stack", "Caixas empilhadas", "deposito", 1, 0.8),
  built("gondola", "Gôndola", "mercado", 2, 0.95),
  built("gondola-end", "Gôndola de ponta", "mercado", 1, 0.6),
  built("checkout", "Caixa com esteira", "mercado", 2.2, 0.95),
  built("shopping-cart", "Carrinho de compras", "mercado", 0.6, 0.95),
  built("basket", "Cesta", "mercado", 0.45, 0.35),
  built("fridge", "Geladeira vertical", "mercado", 1.4, 0.8),
];

const BY_KEY = new Map(DECOR_CATALOG.map((item) => [item.key, item]));

export function findDecorItem(itemKey: string): DecorItem | null {
  return BY_KEY.get(itemKey) ?? null;
}

/**
 * Primeira aba do Decorar conforme a sala onde a pessoa está (spec 0131, RF-53): Produção de cargas abre o depósito, a
 * de veículos abre a oficina e o Comercial abre o supermercado. Fora delas, a sala de estar de sempre.
 */
export function suggestedDecorCategory(room: { kind: string; config?: { items?: string } | null } | null): DecorCategory {
  if (room?.kind === "production") return room.config?.items === "cargo" ? "deposito" : "oficina";
  if (room?.kind === "sales") return "mercado";
  if (room?.kind === "chat") return "atendimento";
  if (room?.kind === "restroom") return "banheiro";
  if (room?.kind === "workspace" || room?.kind === "admin" || room?.kind === "finance" || room?.kind === "meeting" || room?.kind === "agenda") return "escritorio";
  return "sala";
}

/** O móvel aceita esta função? "Sem função" (`null`) vale para todos. */
export function itemAcceptsRole(itemKey: string, role: ItemRole | null): boolean {
  if (role === null) return true;
  return findDecorItem(itemKey)?.roles?.includes(role) ?? false;
}

/** Itens que aparecem para escolher (sem os aposentados). */
export const AVAILABLE_DECOR = DECOR_CATALOG.filter((item) => !item.retired);
