// Faixas de validade da sala NERP (spec 0134): as mesmas do WMS do NERP (`features/wms/lib/address.ts` lá), para o
// galpão 3D e o painel do NERP pintarem igual. Vermelho = vencido ou até 15 dias, laranja até 30, amarelo até 60.
export type ExpiryBand = "expired" | "critical" | "medium" | "warning" | "ok";

export const EXPIRY_BAND_DAYS = { critical: 15, medium: 30, warning: 60 } as const;

export const EXPIRY_COLORS: Record<ExpiryBand, string> = {
  expired: "#b91c1c",
  critical: "#ef4444",
  medium: "#f97316",
  warning: "#eab308",
  ok: "#22c55e",
};

export const EXPIRY_LABELS: Record<ExpiryBand, string> = {
  expired: "Vencido",
  critical: "Até 15 dias",
  medium: "Até 30 dias",
  warning: "Até 60 dias",
  ok: "Validade ok",
};

const SEVERITY: Record<ExpiryBand, number> = { expired: 4, critical: 3, medium: 2, warning: 1, ok: 0 };
const DAY_MS = 86_400_000;

export function expiryBandOf(expiresAt: string | null, now: Date): ExpiryBand | null {
  if (!expiresAt) return null;
  const days = Math.floor((new Date(expiresAt).getTime() - now.getTime()) / DAY_MS);
  if (days < 0) return "expired";
  if (days <= EXPIRY_BAND_DAYS.critical) return "critical";
  if (days <= EXPIRY_BAND_DAYS.medium) return "medium";
  if (days <= EXPIRY_BAND_DAYS.warning) return "warning";
  return "ok";
}

export function worstExpiryBand(bands: readonly (ExpiryBand | null)[]): ExpiryBand | null {
  return bands.reduce<ExpiryBand | null>((worst, band) => (band && (!worst || SEVERITY[band] > SEVERITY[worst]) ? band : worst), null);
}
