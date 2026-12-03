import type { ExpiryBand } from "./address";

/** Cores das faixas de validade: as mesmas que o Órbita Station usa no galpão 3D. */
export const EXPIRY_BAND_COLORS: Record<ExpiryBand, string> = {
  expired: "#b91c1c",
  critical: "#ef4444",
  medium: "#f97316",
  warning: "#eab308",
  ok: "#22c55e",
};

const BAND_SEVERITY: Record<ExpiryBand, number> = {
  expired: 4,
  critical: 3,
  medium: 2,
  warning: 1,
  ok: 0,
};

/** A faixa mais grave entre vários lotes: é ela que pinta o endereço. */
export function worstBand(
  bands: readonly (ExpiryBand | null)[],
): ExpiryBand | null {
  return bands.reduce<ExpiryBand | null>(
    (worst, band) =>
      band && (!worst || BAND_SEVERITY[band] > BAND_SEVERITY[worst])
        ? band
        : worst,
    null,
  );
}
