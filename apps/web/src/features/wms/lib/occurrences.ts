// Rótulos e cores das ocorrências de estoque (spec wms-p1-ocorrencias). As cores são as mesmas do galpão 3D do Órbita.
import type { GalpaoV1 as WarehouseSnapshot } from "@/features/wms/domain/galpao-v1";

export const OCCURRENCE_TYPE_LABELS = {
  AVARIA: "Avaria",
  VENCIDO: "Vencido",
  BLOQUEIO: "Bloqueio",
  QUARENTENA: "Quarentena",
  DEVOLUCAO: "Devolução",
} as const;
export type OccurrenceTypeKey = keyof typeof OCCURRENCE_TYPE_LABELS;

export const OCCURRENCE_TYPE_COLORS: Record<OccurrenceTypeKey, string> = {
  AVARIA: "#991b1b",
  VENCIDO: "#111827",
  BLOQUEIO: "#6b7280",
  QUARENTENA: "#7c3aed",
  DEVOLUCAO: "#2563eb",
};

export const OCCURRENCE_ORIGIN_LABELS = {
  RECEBIMENTO: "Recebimento",
  ARMAZENAGEM: "Armazenagem",
  SEPARACAO: "Separação",
  TRANSPORTE: "Transporte",
  CLIENTE: "Cliente",
  INVENTARIO: "Inventário",
} as const;

export const OCCURRENCE_STATUS_LABELS = {
  BLOQUEADA: "Bloqueada",
  AGUARDANDO_APROVACAO: "Aguardando aprovação",
  DESCARTADA: "Descartada",
  RECUPERADA: "Recuperada",
  CANCELADA: "Cancelada",
} as const;

// O contrato do galpão traz tipo e situação como texto (o espelho do ERP pode mandar valores que o NERP não conhece):
// o rótulo cai no próprio código em vez de sumir.
function lookup(map: Readonly<Record<string, string>>, key: string) {
  return map[key];
}
export const occurrenceTypeLabel = (type: string) =>
  lookup(OCCURRENCE_TYPE_LABELS, type) ?? type;
export const occurrenceTypeColor = (type: string) =>
  lookup(OCCURRENCE_TYPE_COLORS, type) ?? "#6b7280";
export const occurrenceStatusLabel = (status: string) =>
  lookup(OCCURRENCE_STATUS_LABELS, status) ?? status;

export const formatMoney = (value: number) =>
  value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/**
 * Vaga de uma área do processo (Avarias, Vencidos) pelo nome: a primeira vazia; cheia, a primeira de todas.
 * `null` quando a planta não tem a área com vagas.
 */
export function firstAreaSlot(
  snapshot: WarehouseSnapshot,
  namePattern: RegExp,
) {
  const areaRackIds = new Set(
    snapshot.racks
      .filter(
        (rack) =>
          rack.floorArea && namePattern.test(rack.floorArea.name ?? rack.name),
      )
      .map((rack) => rack.id),
  );
  const slots = snapshot.cells.filter((cell) => areaRackIds.has(cell.rackId));
  const occupied = new Set(snapshot.items.map((item) => item.shelfId));
  return slots.find((cell) => !occupied.has(cell.shelfId)) ?? slots[0] ?? null;
}
