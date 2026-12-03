// Quem fez a ação no Órbita Station (chave S2S): membro da empresa pelo id ou pelo e-mail. Com o sync de login o id é o
// mesmo nos dois sistemas; empresa ligada só por Satélites tem ids diferentes, então vale também o e-mail.
import "server-only";
import prisma from "@/lib/db";

export async function membroPeloOrbita(
  organizationId: string,
  actor: { actorUserId: string; actorEmail?: string },
): Promise<string | null> {
  const member = await prisma.member.findFirst({
    where: {
      organizationId,
      OR: [
        { userId: actor.actorUserId },
        ...(actor.actorEmail
          ? [{ user: { email: actor.actorEmail.toLowerCase() } }]
          : []),
      ],
    },
    select: { userId: true },
  });
  return member?.userId ?? null;
}

/**
 * Autor da ação de galpão: pela chave S2S, o membro informado pelo Órbita; pela sessão do NERP (Station do NERP), sempre
 * o usuário logado. O `actorUserId` do input é ignorado na sessão: senão um membro gravaria em nome de outro.
 */
export async function autorDaAcao(
  context: { isS2S?: true; org: { id: string }; user: { id: string } },
  actor: { actorUserId?: string; actorEmail?: string },
): Promise<string | null> {
  if (!context.isS2S) return context.user.id;
  if (!actor.actorUserId) return null;
  return membroPeloOrbita(context.org.id, { actorUserId: actor.actorUserId, actorEmail: actor.actorEmail });
}
