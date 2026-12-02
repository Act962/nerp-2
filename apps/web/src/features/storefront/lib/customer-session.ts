// Sessão do cliente do catálogo online: bilhete assinado, guardado num cookie que o navegador não deixa o JavaScript
// ler. A assinatura inclui o hash da senha: trocar a senha derruba as sessões antigas.
import { createHmac, timingSafeEqual } from "node:crypto";

export const CUSTOMER_SESSION_SECONDS = 60 * 60 * 24 * 30;
/** Separa este bilhete dos outros assinados com a mesma chave do app. */
const PURPOSE = "catalog-customer-session:v1";

interface SessionPayload {
  customerUserId: string;
  organizationId: string;
  expiresAtMs: number;
}

function sign(body: string, passwordHash: string, secret: string): string {
  return createHmac("sha256", secret)
    .update(`${PURPOSE}:${body}:${passwordHash}`)
    .digest("base64url");
}

/** Um cookie por loja: a mesma pessoa pode estar logada em duas lojas no mesmo endereço. */
export const customerSessionCookie = (organizationId: string) =>
  `catalog_session_${organizationId}`;

export function createCustomerSession({
  customerUserId,
  organizationId,
  passwordHash,
  secret,
  nowMs = Date.now(),
}: {
  customerUserId: string;
  organizationId: string;
  passwordHash: string;
  secret: string;
  nowMs?: number;
}): string {
  const payload: SessionPayload = {
    customerUserId,
    organizationId,
    expiresAtMs: nowMs + CUSTOMER_SESSION_SECONDS * 1000,
  };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${sign(body, passwordHash, secret)}`;
}

/** O que o bilhete diz, ainda sem conferir a assinatura (ela depende do hash da senha, que está no banco). */
export function readCustomerSession(
  token: string | undefined,
  organizationId: string,
  nowMs = Date.now(),
): { customerUserId: string } | null {
  const body = token?.split(".")[0];
  if (!body) return null;
  try {
    const payload = JSON.parse(
      Buffer.from(body, "base64url").toString(),
    ) as Partial<SessionPayload>;
    if (
      typeof payload.customerUserId !== "string" ||
      payload.organizationId !== organizationId ||
      typeof payload.expiresAtMs !== "number" ||
      payload.expiresAtMs <= nowMs
    )
      return null;
    return { customerUserId: payload.customerUserId };
  } catch {
    return null;
  }
}

export function isCustomerSessionSigned(
  token: string,
  passwordHash: string,
  secret: string,
): boolean {
  const [body, signature] = token.split(".");
  if (!body || !signature) return false;
  const provided = Buffer.from(signature);
  const expected = Buffer.from(sign(body, passwordHash, secret));
  return (
    provided.length === expected.length && timingSafeEqual(provided, expected)
  );
}

export function cookieFrom(headers: Headers, name: string): string | undefined {
  for (const part of (headers.get("cookie") ?? "").split(";")) {
    const separator = part.indexOf("=");
    if (separator > 0 && part.slice(0, separator).trim() === name)
      return part.slice(separator + 1).trim();
  }
  return undefined;
}
