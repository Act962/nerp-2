import type { RoomKindKey } from "./room-kinds";

/** Sala na fileira: tipo, largura em metros e um nome próprio opcional. */
export type TemplateRoom = readonly [kind: RoomKindKey, width: number, customName?: string];

export interface StationTemplate {
  key: string;
  name: string;
  description: string;
  top: readonly TemplateRoom[];
  bottom: readonly TemplateRoom[];
}

// Modelos do Station do NERP (spec station.md, RF-3): só salas de produto e salas comuns. A sala do galpão é ligada a
// um galpão do WMS no editor e cresce até o tamanho dele.
export const STATION_TEMPLATES: readonly StationTemplate[] = [
  {
    key: "galpao",
    name: "Galpão",
    description: "Um galpão com a chegada, a copa e os banheiros.",
    top: [["terminal", 8], ["nerp", 30]],
    bottom: [["admin", 12], ["common", 10], ["restroom", 8]],
  },
  {
    key: "galpao-escritorio",
    name: "Galpão + escritório",
    description: "Galpão e um escritório para a equipe administrativa.",
    top: [["terminal", 8], ["nerp", 30]],
    bottom: [["admin", 16, "Escritório"], ["admin", 10, "RH"], ["common", 10], ["restroom", 8]],
  },
];

export const DEFAULT_TEMPLATE_KEY = "galpao";

export function findTemplate(templateKey: string): StationTemplate {
  return (
    STATION_TEMPLATES.find((template) => template.key === templateKey) ??
    STATION_TEMPLATES.find((template) => template.key === DEFAULT_TEMPLATE_KEY)!
  );
}
