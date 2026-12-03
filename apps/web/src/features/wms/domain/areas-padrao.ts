// Áreas do processo que todo galpão tem (spec wms-areas-padrao): Recebimento, Separação, Expedição, Avarias e Vencidos.
// O galpão nasce com elas numa faixa junto à parede das docas; quem usa só ajusta o tamanho. Puro: sem banco.
import type {
  AreaEditavel,
  TipoDeAreaEditavel,
} from "../ports/galpao-comandos";

interface AreaPadrao {
  key: "recebimento" | "separacao" | "expedicao" | "avarias" | "vencidos";
  type: TipoDeAreaEditavel;
  name: string;
  /** Reconhece a área que já existe, pelo tipo e pelo nome (avarias e vencidos são áreas restritas). */
  matches: (area: { type: string; name: string | null }) => boolean;
}

const normalize = (text: string | null) =>
  (text ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const isDock = (area: { type: string; name: string | null }) =>
  area.type === "EXIT" && normalize(area.name).includes("doca");

export const AREAS_PADRAO: readonly AreaPadrao[] = [
  {
    key: "recebimento",
    type: "ENTRANCE",
    name: "Recebimento",
    matches: (area) => area.type === "ENTRANCE",
  },
  {
    key: "separacao",
    type: "SECTOR",
    name: "Separação",
    matches: (area) =>
      area.type === "SECTOR" && normalize(area.name).includes("separa"),
  },
  {
    key: "expedicao",
    type: "EXIT",
    name: "Expedição",
    matches: (area) => area.type === "EXIT" && !isDock(area),
  },
  {
    key: "avarias",
    type: "RESTRICTED_AREA",
    name: "Avarias",
    matches: (area) =>
      area.type === "RESTRICTED_AREA" && normalize(area.name).includes("avari"),
  },
  {
    key: "vencidos",
    type: "RESTRICTED_AREA",
    name: "Vencidos",
    matches: (area) =>
      area.type === "RESTRICTED_AREA" && normalize(area.name).includes("venc"),
  },
];

type Parede = "top" | "bottom" | "left" | "right";

interface Retangulo {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Tamanhos tentados, do maior para o menor: largura ao longo da parede × fundo para dentro do galpão. */
const AREA_SIZES_M: readonly [number, number][] = [
  [6, 4],
  [5, 3],
  [4, 2.5],
  [3, 2],
];
const GAP_M = 0.5;
const STEP_M = 0.5;
const WALL_MARGIN_M = 1;

/** Parede com mais docas; sem doca, a de baixo (onde o editor põe a entrada). */
function paredeDasDocas(
  docks: Retangulo[],
  widthM: number,
  lengthM: number,
): Parede {
  if (docks.length === 0) return "bottom";
  const votes: Record<Parede, number> = {
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
  };
  for (const dock of docks) {
    const centerX = dock.x + dock.width / 2;
    const centerY = dock.y + dock.height / 2;
    const distances: [Parede, number][] = [
      ["top", centerY],
      ["bottom", lengthM - centerY],
      ["left", centerX],
      ["right", widthM - centerX],
    ];
    distances.sort((first, second) => first[1] - second[1]);
    votes[distances[0][0]] += 1;
  }
  return (Object.entries(votes) as [Parede, number][]).sort(
    (first, second) => second[1] - first[1],
  )[0][0];
}

function cruza(first: Retangulo, second: Retangulo): boolean {
  return (
    first.x < second.x + second.width &&
    second.x < first.x + first.width &&
    first.y < second.y + second.height &&
    second.y < first.y + first.height
  );
}

const comFolga = (rect: Retangulo): Retangulo => ({
  x: rect.x - GAP_M,
  y: rect.y - GAP_M,
  width: rect.width + GAP_M * 2,
  height: rect.height + GAP_M * 2,
});

/** Retângulo a `offset` metros da parede e `along` metros do começo dela. */
function naParede(
  parede: Parede,
  widthM: number,
  lengthM: number,
  offset: number,
  along: number,
  width: number,
  depth: number,
): Retangulo {
  if (parede === "top") return { x: along, y: offset, width, height: depth };
  if (parede === "bottom")
    return { x: along, y: lengthM - offset - depth, width, height: depth };
  if (parede === "left")
    return { x: offset, y: along, width: depth, height: width };
  return { x: widthM - offset - depth, y: along, width: depth, height: width };
}

/**
 * Áreas que faltam no galpão, já com lugar, na ordem do fluxo (recebimento → separação → expedição → avarias →
 * vencidos). Cada uma pega o primeiro espaço livre o mais perto possível da parede das docas, sem cobrir doca,
 * porta-palete nem outra área (encolhe até 3 × 2 m se precisar). Sem espaço livre, fica no meio do galpão para
 * quem for ajustar; o editor aponta o conflito.
 */
export function areasQueFaltam(input: {
  widthM: number;
  lengthM: number;
  existing: { type: string; name: string | null; geometry: Retangulo | null }[];
  /** Porta-paletes e o que mais não pode ficar embaixo de uma área. */
  obstacles?: Retangulo[];
}): AreaEditavel[] {
  const missing = AREAS_PADRAO.filter(
    (padrao) => !input.existing.some((area) => padrao.matches(area)),
  );
  if (missing.length === 0) return [];
  const docks = input.existing.flatMap((area) =>
    isDock(area) && area.geometry ? [area.geometry] : [],
  );
  const parede = paredeDasDocas(docks, input.widthM, input.lengthM);
  const isHorizontal = parede === "top" || parede === "bottom";
  const wallLength = isHorizontal ? input.widthM : input.lengthM;
  const crossLength = isHorizontal ? input.lengthM : input.widthM;
  const taken: Retangulo[] = [
    ...(input.obstacles ?? []),
    ...input.existing.flatMap((area) => (area.geometry ? [area.geometry] : [])),
  ].map(comFolga);

  const findFreeSpot = (): Retangulo | null => {
    for (let offset = 0; offset <= crossLength / 2; offset += STEP_M) {
      for (const [width, depth] of AREA_SIZES_M) {
        if (offset + depth > crossLength) continue;
        for (
          let along = WALL_MARGIN_M;
          along + width <= wallLength - WALL_MARGIN_M;
          along += STEP_M
        ) {
          const rect = naParede(
            parede,
            input.widthM,
            input.lengthM,
            offset,
            along,
            width,
            depth,
          );
          if (!taken.some((blocker) => cruza(rect, blocker))) return rect;
        }
      }
    }
    return null;
  };

  const round = (value: number) => Math.round(value * 100) / 100;
  return missing.map((padrao) => {
    const [width, depth] = AREA_SIZES_M[0];
    const spot = findFreeSpot() ?? {
      x: (input.widthM - width) / 2,
      y: (input.lengthM - depth) / 2,
      width,
      height: depth,
    };
    taken.push(comFolga(spot));
    return {
      type: padrao.type,
      name: padrao.name,
      geometry: {
        x: round(spot.x),
        y: round(spot.y),
        width: round(spot.width),
        height: round(spot.height),
        rotation: 0,
      },
    };
  });
}
