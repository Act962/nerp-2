export type FloorPattern = "checker" | "planks" | "dots" | "plain";

export type RoomKindKey =
  | "terminal"
  | "chat"
  | "agenda"
  | "meeting"
  | "finance"
  | "workspace"
  | "sales"
  | "field"
  | "restroom"
  | "common"
  | "admin"
  | "production"
  | "nerp";

/** Atalho de uma sala para um módulo. `appKey` é a permissão de página do NERP (`lib/permissions.ts`). */
export interface ModuleLink {
  appKey: string;
  label: string;
  href: string;
}

export interface RoomKind {
  label: string;
  module: string;
  color: string;
  floor: readonly [FloorPattern, string, string];
  /** Permissão de página do NERP que decide quem entra. `null`: sala sempre aberta. */
  accessApp: string | null;
  links: readonly ModuleLink[];
  /**
   * A sala existe no Station do NERP. As outras (chat, agenda, produção...) são do Órbita Station, cujo dado é de
   * clientes e equipe: o tipo fica aqui só porque o motor é a mesma cópia do Órbita (spec station.md, seção 8).
   */
  inNerp: boolean;
}

/** Endereço do Órbita para o portal entre os dois Stations (spec station.md, RF-7). */
export const ORBITA_STATION_HREF = `${process.env.NEXT_PUBLIC_ORBITA_URL ?? "https://orbita.nasaex.com"}/orbita-station`;

const WMS: ModuleLink = { appKey: "estoque", label: "WMS", href: "/wms" };
const STOCK: ModuleLink = { appKey: "estoque", label: "Estoque", href: "/estoque" };
const TEAM: ModuleLink = { appKey: "colaboradores", label: "Colaboradores", href: "/colaboradores" };
const ORBITA: ModuleLink = { appKey: "station", label: "Station do Órbita", href: ORBITA_STATION_HREF };
const ORBITA_ONLY = { accessApp: "orbita-station", links: [], inNerp: false } as const;

export const ROOM_KINDS: Record<RoomKindKey, RoomKind> = {
  // A chegada do Station do NERP é o portal para o Órbita Station (clientes e equipe).
  terminal: { label: "Portal · Órbita", module: "Órbita Station", color: "#3de0f0", floor: ["checker", "#d8eefc", "#b4d6f0"], accessApp: null, links: [ORBITA], inNerp: true },
  chat: { label: "NasaChat", module: "Órbita", color: "#43d17a", floor: ["planks", "#b97a52", "#8f5a3a"], ...ORBITA_ONLY },
  agenda: { label: "Recepção", module: "Órbita", color: "#ff8a3d", floor: ["planks", "#c7906a", "#a8724f"], ...ORBITA_ONLY },
  meeting: { label: "Sala de reuniões", module: "Órbita", color: "#b98cff", floor: ["dots", "#2d2466", "#4c3fa8"], ...ORBITA_ONLY },
  finance: { label: "Financeiro", module: "Órbita", color: "#f4e04d", floor: ["checker", "#dff4e8", "#a8dcc0"], ...ORBITA_ONLY },
  workspace: { label: "Workspace", module: "Órbita", color: "#7fb4ff", floor: ["checker", "#33508f", "#4f6fbd"], ...ORBITA_ONLY },
  sales: { label: "Comercial", module: "Órbita", color: "#ff7a59", floor: ["planks", "#9c6b8f", "#7d5272"], ...ORBITA_ONLY },
  field: { label: "Vendedores externos", module: "Órbita", color: "#ff9f43", floor: ["checker", "#f3e2cf", "#e0c4a6"], ...ORBITA_ONLY },
  restroom: { label: "Banheiros", module: "—", color: "#5fd6c4", floor: ["checker", "#f2f6f7", "#cfdde0"], accessApp: null, links: [], inNerp: true },
  common: { label: "Copa", module: "—", color: "#ffc93c", floor: ["dots", "#ffe58a", "#f2b632"], accessApp: null, links: [], inNerp: true },
  admin: { label: "Administrativo", module: "Colaboradores", color: "#ff5d8f", floor: ["planks", "#8a6f9e", "#6e5683"], accessApp: null, links: [TEAM], inNerp: true },
  production: { label: "Produção", module: "Órbita", color: "#9fb3c8", floor: ["checker", "#8e98a6", "#7a8494"], ...ORBITA_ONLY },
  // Galpão do WMS (spec station-galpao.md): porta-paletes, estoque, docas e tarefas lidos do banco do NERP.
  nerp: { label: "Galpão", module: "WMS", color: "#2f80ff", floor: ["plain", "#a3a8ae", "#959aa1"], accessApp: "estoque", links: [WMS, STOCK], inNerp: true },
};

/** Tipos de sala que o editor do NERP oferece e o servidor aceita. */
export const NERP_ROOM_KINDS: readonly RoomKindKey[] = (Object.keys(ROOM_KINDS) as RoomKindKey[]).filter((kind) => ROOM_KINDS[kind].inNerp);

/** Permissões que as salas usam: o servidor só consulta estas. */
export const ROOM_APP_KEYS: readonly string[] = [
  ...new Set(Object.values(ROOM_KINDS).filter((kind) => kind.inNerp).flatMap((kind) => [kind.accessApp, ...kind.links.map((link) => link.appKey)]).filter((appKey): appKey is string => appKey !== null)),
];
