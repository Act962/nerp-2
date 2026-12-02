import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { avatarLookSchema } from "@/features/station/lib/avatar-look";
import { Prisma } from "@/generated/prisma/client";
import prisma from "@/lib/db";
import { memberHasPermission } from "@/lib/permissions";
import { z } from "zod";

/** Aparência do próprio avatar nesta empresa (spec station.md, RF-5). Só grava no membro da sessão. */
export const saveAvatar = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({ look: avatarLookSchema, onlyIfEmpty: z.boolean().default(false) }))
  .handler(async ({ input, context }) => {
    // `onlyIfEmpty`: o avatar guardado no navegador não sobrescreve um avatar já salvo no servidor.
    const { count } = await prisma.member.updateMany({
      where: { organizationId: context.org.id, userId: context.user.id, ...(input.onlyIfEmpty ? { stationAvatar: { equals: Prisma.AnyNull } } : {}) },
      data: { stationAvatar: input.look },
    });
    return { isSaved: count > 0 };
  });

/** Aparência de um colaborador sem login, escolhida por quem cuida do cadastro de colaboradores (RF-5). */
export const saveCollaboratorAvatar = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({ collaboratorId: z.string().min(1).max(64), look: avatarLookSchema }))
  .handler(async ({ input, context, errors }) => {
    const member = await prisma.member.findFirst({ where: { organizationId: context.org.id, userId: context.user.id }, select: { role: true, permissions: true } });
    if (!memberHasPermission(member, "colaboradores")) throw errors.FORBIDDEN({ message: "Sem permissão para editar colaboradores." });
    const { count } = await prisma.collaborator.updateMany({ where: { id: input.collaboratorId, organizationId: context.org.id }, data: { stationAvatar: input.look } });
    if (count === 0) throw errors.NOT_FOUND({ message: "Colaborador não encontrado." });
    return { isSaved: true };
  });
