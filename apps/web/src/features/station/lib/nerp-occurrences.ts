// Ocorrências de estoque do WMS do NERP (spec 0136): rótulos e cores, as mesmas do NERP (`features/wms/lib/occurrences.ts`).
import type { GalpaoOcorrencia, GalpaoV1 } from "../domain/galpao-v1";

export const OCCURRENCE_TYPES = ["AVARIA", "VENCIDO", "BLOQUEIO", "QUARENTENA", "DEVOLUCAO"] as const;
export type OccurrenceType = (typeof OCCURRENCE_TYPES)[number];

export const OCCURRENCE_LABELS: Record<OccurrenceType, string> = {
  AVARIA: "Avaria",
  VENCIDO: "Vencido",
  BLOQUEIO: "Bloqueio",
  QUARENTENA: "Quarentena",
  DEVOLUCAO: "Devolução",
};

export const OCCURRENCE_COLORS: Record<OccurrenceType, string> = {
  AVARIA: "#991b1b",
  VENCIDO: "#111827",
  BLOQUEIO: "#6b7280",
  QUARENTENA: "#7c3aed",
  DEVOLUCAO: "#2563eb",
};

export const OCCURRENCE_ORIGIN_LABELS: Record<string, string> = {
  RECEBIMENTO: "recebimento",
  ARMAZENAGEM: "armazenagem",
  SEPARACAO: "separação",
  TRANSPORTE: "transporte",
  CLIENTE: "cliente",
  INVENTARIO: "inventário",
};

export const OCCURRENCE_STATUS_LABELS: Record<string, string> = { BLOQUEADA: "bloqueada", AGUARDANDO_APROVACAO: "aguardando aprovação" };

const isOccurrenceType = (type: string): type is OccurrenceType => (OCCURRENCE_TYPES as readonly string[]).includes(type);

/** Ocorrências abertas por endereço (pelo lote em que estão). Ocorrência sem lote no galpão fica de fora do 3D. */
export function occurrencesByShelf(snapshot: GalpaoV1) {
  const shelfByItem = new Map(snapshot.items.map((item) => [item.id, item.shelfId]));
  const byShelf = new Map<string, GalpaoOcorrencia[]>();
  (snapshot.occurrences ?? []).forEach((occurrence) => {
    const shelfId = occurrence.lotId ? shelfByItem.get(occurrence.lotId) : undefined;
    if (!shelfId) return;
    byShelf.set(shelfId, [...(byShelf.get(shelfId) ?? []), occurrence]);
  });
  return byShelf;
}

/** Cor do endereço com ocorrência: a do primeiro tipo, na ordem de gravidade da lista. */
export function occurrenceColorByShelf(byShelf: ReadonlyMap<string, GalpaoOcorrencia[]>) {
  const colors = new Map<string, string>();
  byShelf.forEach((occurrences, shelfId) => {
    const type = OCCURRENCE_TYPES.find((candidate) => occurrences.some((occurrence) => occurrence.type === candidate));
    if (type) colors.set(shelfId, OCCURRENCE_COLORS[type]);
  });
  return colors;
}

export function occurrenceLabel(type: string) {
  return isOccurrenceType(type) ? OCCURRENCE_LABELS[type] : type;
}

export function occurrenceColor(type: string) {
  return isOccurrenceType(type) ? OCCURRENCE_COLORS[type] : "#6b7280";
}

export const formatMoney = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
