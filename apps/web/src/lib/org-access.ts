import "server-only";

import { ORPCError } from "@orpc/server";
import prisma from "@/lib/db";
import { hasFullAccess, memberCan } from "@/lib/permissions";

export async function getMemberRole(
  orgId: string,
  userId: string,
): Promise<string | null> {
  const member = await prisma.member.findFirst({
    where: { organizationId: orgId, userId },
    select: { role: true },
  });
  return member?.role ?? null;
}

// Handlers checam isto e lançam via o `errors` tipado do procedure.
export async function isOrgAdmin(
  orgId: string,
  userId: string,
): Promise<boolean> {
  return hasFullAccess(await getMemberRole(orgId, userId));
}

// Versão genérica pra qualquer feature nova (ranking tem a própria, com
// mensagem específica, em src/app/router/ranking/_access.ts — não duplicar
// aqui, só reaproveitar este quem ainda não tem wrapper próprio).
export async function requireOrgAdmin(
  orgId: string,
  userId: string,
): Promise<void> {
  if (!(await isOrgAdmin(orgId, userId))) {
    throw new ORPCError("FORBIDDEN", {
      message: "Apenas administradores podem executar esta operação.",
    });
  }
}

interface PermissionContext {
  org: { id: string };
  user: { id: string };
  isS2S?: true;
  isDevice?: true;
}

interface PermissionOptions {
  message?: string;
  /**
   * Rotas que integração ou terminal já usam: eles seguem os escopos próprios (`s2s-scopes`, `device-scopes`). Nas
   * outras são recusados, inclusive a chave de escopo total.
   */
  allowIntegration?: boolean;
}

/** Recusa chamada de integração ou de terminal: a ação é de uma pessoa logada. */
export function requirePerson(
  context: Pick<PermissionContext, "isS2S" | "isDevice">,
): void {
  if (context.isS2S || context.isDevice) {
    throw new ORPCError("FORBIDDEN", {
      message: "Esta operação só pode ser feita por uma pessoa logada.",
    });
  }
}

/** A pessoa tem a permissão na empresa (para decidir, não para recusar). */
export async function memberHasAction(
  organizationId: string,
  userId: string,
  key: string,
): Promise<boolean> {
  const member = await prisma.member.findFirst({
    where: { organizationId, userId },
    select: { role: true, permissions: true },
  });
  return memberCan(member, key);
}

/** Quem chama é da empresa e tem ao menos uma das permissões (dono e administrador têm todas). */
export async function requireMemberPermission(
  context: PermissionContext,
  keys: readonly string[],
  { message, allowIntegration = false }: PermissionOptions = {},
): Promise<void> {
  if (context.isS2S || context.isDevice) {
    if (allowIntegration) return;
    requirePerson(context);
  }
  const member = await prisma.member.findFirst({
    where: { organizationId: context.org.id, userId: context.user.id },
    select: { role: true, permissions: true },
  });
  if (!keys.some((key) => memberCan(member, key))) {
    throw new ORPCError("FORBIDDEN", {
      message:
        message ??
        "Você não tem permissão para isso. Peça a um administrador para liberar.",
    });
  }
}
