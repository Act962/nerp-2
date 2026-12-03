// Endereço de estoque e faixas de validade do WMS (spec wms-galpao). Puro: roda no servidor, na tela e é a mesma
// regra que o Órbita Station segue ao desenhar o galpão.

export const DEFAULT_ADDRESS_MASK = "RUA-PREDIO-NIVEL-APTO";

const ADDRESS_TOKENS = ["RUA", "PREDIO", "NIVEL", "APTO"] as const;
/** `NIVEL0` no lugar de `NIVEL`: o chão é o nível 0, como em WMS que contam a partir de zero. */
const LEVEL_FROM_ZERO_TOKEN = "NIVEL0";
type AddressToken =
  | (typeof ADDRESS_TOKENS)[number]
  | typeof LEVEL_FROM_ZERO_TOKEN;
const MASK_TOKEN_PATTERN = /[A-Z]+0?/g;

export interface AddressParts {
  street: string;
  building: number;
  level: number;
  position: number;
}

const pad = (value: number) => String(value).padStart(2, "0");

const maskTokens = (mask: string) =>
  (mask.toUpperCase().match(MASK_TOKEN_PATTERN) ?? []).map((token) =>
    token === LEVEL_FROM_ZERO_TOKEN ? "NIVEL" : token,
  );

/** Máscara válida = os 4 campos (NIVEL ou NIVEL0), cada um uma vez, separados por qualquer coisa que não seja letra. */
export function isValidAddressMask(mask: string): boolean {
  const tokens = maskTokens(mask);
  return (
    tokens.length === ADDRESS_TOKENS.length &&
    ADDRESS_TOKENS.every((token) => tokens.includes(token))
  );
}

/** Número do primeiro nível (o chão) na máscara do galpão: 0 com `NIVEL0`, 1 nos demais. */
export function firstLevelNumber(mask: string | null | undefined): 0 | 1 {
  return mask
    ?.toUpperCase()
    .match(MASK_TOKEN_PATTERN)
    ?.includes(LEVEL_FROM_ZERO_TOKEN)
    ? 0
    : 1;
}

export function formatAddress(
  mask: string | null | undefined,
  parts: AddressParts,
): string {
  const usedMask =
    mask && isValidAddressMask(mask)
      ? mask.toUpperCase()
      : DEFAULT_ADDRESS_MASK;
  const values: Record<AddressToken, string> = {
    RUA: parts.street,
    PREDIO: pad(parts.building),
    NIVEL: pad(parts.level),
    NIVEL0: pad(parts.level - 1),
    APTO: pad(parts.position),
  };
  return usedMask.replace(
    MASK_TOKEN_PATTERN,
    (token) => values[token as AddressToken] ?? token,
  );
}

/** O `code` da rua no planograma é único por empresa: `WMS-<galpão>-<rua>`. A rua é o que vem depois do último hífen. */
export function streetCodeOf(planogramCode: string | null): string {
  return planogramCode?.split("-").pop() ?? "";
}

export function streetPlanogramCode(
  floorPlanId: string,
  street: string,
): string {
  return `WMS-${floorPlanId}-${street}`;
}

export type ExpiryBand = "expired" | "critical" | "medium" | "warning" | "ok";

export const EXPIRY_BAND_DAYS = {
  critical: 15,
  medium: 30,
  warning: 60,
} as const;

export const EXPIRY_BAND_LABELS: Record<ExpiryBand, string> = {
  expired: "Vencido",
  critical: "Vence em até 15 dias",
  medium: "Vence em até 30 dias",
  warning: "Vence em até 60 dias",
  ok: "Validade ok",
};

const DAY_MS = 86_400_000;

export function daysUntil(date: Date, now: Date): number {
  return Math.floor((date.getTime() - now.getTime()) / DAY_MS);
}

export function expiryBand(
  expiresAt: Date | string | null | undefined,
  now = new Date(),
): ExpiryBand | null {
  if (!expiresAt) return null;
  const days = daysUntil(new Date(expiresAt), now);
  if (days < 0) return "expired";
  if (days <= EXPIRY_BAND_DAYS.critical) return "critical";
  if (days <= EXPIRY_BAND_DAYS.medium) return "medium";
  if (days <= EXPIRY_BAND_DAYS.warning) return "warning";
  return "ok";
}
