import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/db";
import { isOrgAdmin, requirePerson } from "@/lib/org-access";
import { sanitizePermissions } from "@/lib/permissions";
import z from "zod";

export const updateMemberPermissions = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({
    method: "POST",
    summary: "Atualizar permissões de um membro",
    tags: ["members"],
  })
  .input(
    z.object({
      memberId: z.string(),
      permissions: z.array(z.string()),
    }),
  )
  .output(z.object({ success: z.boolean() }))
  .handler(async ({ context, input, errors }) => {
    requirePerson(context);
    if (!(await isOrgAdmin(context.org.id, context.user.id))) {
      throw errors.FORBIDDEN({
        message: "Apenas administradores podem alterar permissões.",
      });
    }

    const member = await prisma.member.findFirst({
      where: { id: input.memberId, organizationId: context.org.id },
      select: { id: true, userId: true, role: true, permissions: true },
    });

    if (!member) {
      throw errors.NOT_FOUND({ message: "Membro não encontrado!" });
    }

    if (member.userId === context.user.id) {
      throw errors.FORBIDDEN({
        message: "Você não pode alterar as próprias permissões.",
      });
    }
    if (member.role === "owner") {
      throw errors.FORBIDDEN({
        message: "As permissões do dono não podem ser alteradas.",
      });
    }

    const { permissions, unknown } = sanitizePermissions(
      input.permissions,
      member.permissions,
    );
    if (unknown.length > 0) {
      throw errors.BAD_REQUEST({
        message: `Permissão desconhecida: ${unknown.join(", ")}`,
      });
    }

    await prisma.member.update({
      where: { id: member.id },
      data: { permissions },
    });

    return { success: true };
  });
