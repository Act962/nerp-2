// Áreas de processo do galpão como endereço (spec wms-galpao): a área desenhada na planta (recebimento, separação,
// expedição, avarias, vencidos) ganha vagas de palete no chão, com endereço como o dos porta-paletes.

/** Vaga de palete no chão: palete PBR (1,2 × 1,0 m) com folga para a transpaleteira. */
export const FLOOR_SLOT_WIDTH_M = 1.3;
export const FLOOR_SLOT_DEPTH_M = 1.2;
export const MAX_FLOOR_SLOTS = 60;

/** Código da "rua" de uma área: o começo do nome, sem acento ("Recebimento" → "REC"). */
export function floorAreaStreetCode(name: string): string {
  const letters = name
    .normalize("NFD")
    .replace(/[^A-Za-z]/g, "")
    .toUpperCase();
  return (letters.slice(0, 3) || "ARE").padEnd(3, "X");
}

/** Quantas vagas cabem na área (colunas × linhas), com teto. */
export function floorSlotCount(widthM: number, heightM: number): number {
  const columns = Math.max(1, Math.floor(widthM / FLOOR_SLOT_WIDTH_M));
  const rows = Math.max(1, Math.floor(heightM / FLOOR_SLOT_DEPTH_M));
  return Math.min(MAX_FLOOR_SLOTS, columns * rows);
}

/** Nome padrão da área pelo tipo, quando ela não tem nome na planta. */
export const FLOOR_AREA_DEFAULT_NAMES: Record<string, string> = {
  ENTRANCE: "Recebimento",
  SECTOR: "Separação",
  EXIT: "Expedição",
  DEPOSIT: "Armazenagem",
  RESTRICTED_AREA: "Área restrita",
};

/** Tipos de área que podem guardar palete no chão (corredor não). */
export const FLOOR_AREA_TYPES = [
  "ENTRANCE",
  "SECTOR",
  "EXIT",
  "DEPOSIT",
  "RESTRICTED_AREA",
] as const;
