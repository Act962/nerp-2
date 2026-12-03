import z from "zod";
import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { ESCOPO_MODULOS, PLATAFORMA_DO_AGENTE } from "@/features/mcp/escopos";
import { empresaDaConexao } from "@/features/mcp/server/organizacao-da-conexao";
import prisma from "@/lib/db";
import { generateDeviceToken, hashDeviceToken } from "@/lib/device-token";

// Agentes de IA da PESSOA na organização ativa: as conexões OAuth (ChatGPT,
// Claude…) e as chaves de acesso fixas. Cada um vê e desliga só o que é seu —
// o agente age em nome de quem o conectou, com as permissões dessa pessoa.

const tags = ["mcp"];

/** Teto de chaves por pessoa e empresa: chave esquecida é porta aberta. */
export const LIMITE_DE_CHAVES = 20;

function dominioDe(uri: string | null | undefined): string | null {
  if (!uri) return null;
  try {
    return new URL(uri).host || null;
  } catch {
    return null;
  }
}

/** Tela "Conectar ao NERP": quem pede e em qual empresa vai entrar. */
export const resumoDaConexao = base
  .use(requireAuthMiddleware)
  .route({ summary: "Agente e empresa de um pedido de conexão", tags })
  .input(z.object({ clientId: z.string().min(1) }))
  .handler(async ({ input, context, errors }) => {
    const cliente = await prisma.oauthClient.findUnique({
      where: { clientId: input.clientId },
      select: { name: true, icon: true, uri: true, redirectUris: true },
    });
    if (!cliente) {
      throw errors.NOT_FOUND({
        message: "Este pedido de conexão não é válido.",
      });
    }

    let organizacaoId: string;
    try {
      organizacaoId = await empresaDaConexao({
        userId: context.user.id,
        orgAtiva: context.session.activeOrganizationId,
      });
    } catch (erro) {
      throw errors.BAD_REQUEST({
        message: erro instanceof Error ? erro.message : String(erro),
      });
    }
    const organizacao = await prisma.organization.findUniqueOrThrow({
      where: { id: organizacaoId },
      select: { id: true, name: true, logo: true },
    });
    const empresas = await prisma.member.count({
      where: { userId: context.user.id },
    });

    // O nome vem do próprio agente (registro dinâmico): pode ser qualquer
    // coisa. O domínio de retorno é o que a pessoa confere de verdade.
    const retorno = dominioDe(cliente.redirectUris[0]);
    return {
      agente: {
        nome: cliente.name ?? retorno ?? "Agente de IA",
        icone: cliente.icon,
        dominio: retorno ?? dominioDe(cliente.uri),
      },
      empresa: { id: organizacao.id, nome: organizacao.name },
      podeTrocarDeEmpresa: empresas > 1,
    };
  });

const procedimentoDaOrg = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware);

export const listarAgentes = procedimentoDaOrg
  .route({ summary: "Agentes conectados e chaves de acesso da pessoa", tags })
  .input(z.object({}))
  .handler(async ({ context }) => {
    const [consentimentos, usos, chaves] = await Promise.all([
      prisma.oauthConsent.findMany({
        where: { userId: context.user.id, referenceId: context.org.id },
        orderBy: { createdAt: "desc" },
        select: {
          clientId: true,
          createdAt: true,
          client: { select: { name: true, uri: true, redirectUris: true } },
        },
      }),
      prisma.agentConnectionUsage.findMany({
        where: { userId: context.user.id, organizationId: context.org.id },
        select: { clientId: true, lastUsedAt: true },
      }),
      prisma.device.findMany({
        where: {
          userId: context.user.id,
          organizationId: context.org.id,
          platform: PLATAFORMA_DO_AGENTE,
          revokedAt: null,
          scopes: { has: ESCOPO_MODULOS },
        },
        orderBy: { createdAt: "desc" },
        select: { id: true, name: true, createdAt: true, lastSeenAt: true },
      }),
    ]);
    const usoPorCliente = new Map(
      usos.map((uso) => [uso.clientId, uso.lastUsedAt]),
    );

    return {
      conexoes: consentimentos.map((consentimento) => ({
        clientId: consentimento.clientId,
        nome:
          consentimento.client.name ??
          dominioDe(consentimento.client.redirectUris[0]) ??
          "Agente de IA",
        conectadoEm: consentimento.createdAt.toISOString(),
        usadoEm:
          usoPorCliente.get(consentimento.clientId)?.toISOString() ?? null,
      })),
      chaves: chaves.map((chave) => ({
        id: chave.id,
        nome: chave.name,
        criadaEm: chave.createdAt.toISOString(),
        usadaEm: chave.lastSeenAt?.toISOString() ?? null,
      })),
      limiteDeChaves: LIMITE_DE_CHAVES,
    };
  });

/**
 * Desconectar tira o acesso NA HORA: apaga o consentimento e os tokens desse
 * agente nesta empresa. O JWT já emitido continua assinado, mas o MCP confere
 * o consentimento a cada chamada — sem ele, recusa.
 */
export const desconectarAgente = procedimentoDaOrg
  .route({ summary: "Desconectar um agente de IA", tags })
  .input(z.object({ clientId: z.string().min(1) }))
  .handler(async ({ input, context, errors }) => {
    const filtro = {
      clientId: input.clientId,
      userId: context.user.id,
      referenceId: context.org.id,
    };
    const existe = await prisma.oauthConsent.findFirst({
      where: filtro,
      select: { id: true },
    });
    if (!existe) {
      throw errors.NOT_FOUND({ message: "Este agente já não está conectado." });
    }
    await prisma.$transaction([
      prisma.oauthAccessToken.deleteMany({ where: filtro }),
      prisma.oauthRefreshToken.deleteMany({ where: filtro }),
      prisma.oauthConsent.deleteMany({ where: filtro }),
      prisma.agentConnectionUsage.deleteMany({
        where: {
          clientId: input.clientId,
          userId: context.user.id,
          organizationId: context.org.id,
        },
      }),
    ]);
    return { clientId: input.clientId };
  });

/**
 * Chave fixa para agentes e scripts que não fazem OAuth. Sai UMA vez, nesta
 * resposta; no banco fica só o hash (tabela `Device`, como os terminais).
 */
export const criarChaveDeAgente = procedimentoDaOrg
  .route({ summary: "Criar chave de acesso para agente de IA", tags })
  .input(
    z.object({
      nome: z.string().trim().min(1, "Dê um nome à chave").max(50),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    const ativas = await prisma.device.count({
      where: {
        userId: context.user.id,
        organizationId: context.org.id,
        platform: PLATAFORMA_DO_AGENTE,
        revokedAt: null,
        scopes: { has: ESCOPO_MODULOS },
      },
    });
    if (ativas >= LIMITE_DE_CHAVES) {
      throw errors.BAD_REQUEST({
        message: `Você chegou ao limite de ${LIMITE_DE_CHAVES} chaves. Revogue uma que não usa mais.`,
      });
    }
    const chave = generateDeviceToken();
    const criada = await prisma.device.create({
      data: {
        organizationId: context.org.id,
        userId: context.user.id,
        name: input.nome,
        platform: PLATAFORMA_DO_AGENTE,
        tokenHash: hashDeviceToken(chave),
        scopes: [ESCOPO_MODULOS],
      },
      select: { id: true },
    });
    return { id: criada.id, chave };
  });

export const revogarChaveDeAgente = procedimentoDaOrg
  .route({ summary: "Revogar chave de acesso de agente de IA", tags })
  .input(z.object({ id: z.string().min(1) }))
  .handler(async ({ input, context, errors }) => {
    // Id revalidado contra a pessoa, a org e a plataforma: daqui não se mexe
    // em caixa nem na chave de outro membro.
    const chave = await prisma.device.findFirst({
      where: {
        id: input.id,
        userId: context.user.id,
        organizationId: context.org.id,
        platform: PLATAFORMA_DO_AGENTE,
        revokedAt: null,
      },
      select: { id: true },
    });
    if (!chave) throw errors.NOT_FOUND({ message: "Chave não encontrada." });
    await prisma.device.update({
      where: { id: chave.id },
      data: { revokedAt: new Date() },
    });
    return { id: chave.id };
  });
