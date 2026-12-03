// Quem é o cliente logado no catálogo. As rotas públicas usam isto em vez de acreditar no e-mail ou no id enviados.
import "server-only";
import { ORPCError } from "@orpc/server";
import { cookies } from "next/headers";
import prisma from "@/lib/db";
import {
  cookieFrom,
  CUSTOMER_SESSION_SECONDS,
  createCustomerSession,
  customerSessionCookie,
  isCustomerSessionSigned,
  readCustomerSession,
} from "../lib/customer-session";

function sessionSecret(): string {
  const secret = process.env.BETTER_AUTH_SECRET ?? process.env.AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET ausente");
  return secret;
}

export async function startCustomerSession(user: {
  id: string;
  organizationId: string;
  passwordHash: string;
}): Promise<void> {
  const jar = await cookies();
  jar.set(
    customerSessionCookie(user.organizationId),
    createCustomerSession({
      customerUserId: user.id,
      organizationId: user.organizationId,
      passwordHash: user.passwordHash,
      secret: sessionSecret(),
    }),
    {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: CUSTOMER_SESSION_SECONDS,
    },
  );
}

export async function endCustomerSession(
  organizationId: string,
): Promise<void> {
  (await cookies()).delete(customerSessionCookie(organizationId));
}

/** O cliente logado nesta loja, com o cadastro dele; `null` se não há sessão válida. */
export async function catalogCustomerOf(
  headers: Headers,
  organizationId: string,
) {
  const token = cookieFrom(headers, customerSessionCookie(organizationId));
  const session = readCustomerSession(token, organizationId);
  if (!token || !session) return null;
  const user = await prisma.catalogUser.findFirst({
    where: { id: session.customerUserId, organizationId },
    include: { customer: true },
  });
  if (
    !user ||
    !isCustomerSessionSigned(token, user.passwordHash, sessionSecret())
  )
    return null;
  return user;
}

export async function requireCatalogCustomer(
  headers: Headers,
  organizationId: string,
) {
  const user = await catalogCustomerOf(headers, organizationId);
  // FORBIDDEN, não UNAUTHORIZED: o 401 abre o aviso de sessão do painel da empresa.
  if (!user)
    throw new ORPCError("FORBIDDEN", {
      message: "Entre na sua conta para continuar.",
    });
  return user;
}

/** Id do comprador só se for mesmo o da sessão: o preço da tabela dele não sai para quem apenas sabe o id. */
export async function verifiedBuyerId(
  headers: Headers,
  organizationId: string,
  claimedId: string | undefined,
): Promise<string | undefined> {
  if (!claimedId) return undefined;
  const user = await catalogCustomerOf(headers, organizationId);
  return user?.id === claimedId ? user.id : undefined;
}
