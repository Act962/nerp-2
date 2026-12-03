import "server-only";
import {
  createLocalJWKSet,
  errors as erroDoJose,
  type JSONWebKeySet,
  jwtVerify,
} from "jose";
import type { Organization, User } from "@/generated/prisma/client";
import { podeMapearBanco } from "@/features/mapeamento-banco/server/acesso";
import { auth } from "@/lib/auth";
import prisma from "@/lib/db";
import { verifyDeviceAuth } from "@/lib/device-auth-verify";
import { hasFullAccess } from "@/lib/permissions";
import {
  CAMINHO_DO_MCP,
  ESCOPO_MODULOS,
  ESCOPOS_DO_MCP,
  type EscopoDoMcp,
  PLATAFORMA_DO_AGENTE,
} from "../escopos";

export type CredencialDoAgente =
  | { tipo: "conexao"; clientId: string }
  | { tipo: "chave"; tokenId: string };

type Paginas = ReadonlySet<string> | "todas";

export interface EmpresaDoAgente {
  org: Organization;
  /**
   * Páginas do NERP que o membro abre nesta empresa — decide quais módulos do
   * MCP ele ganha nela. `"todas"` para owner/admin, como no resto do app.
   */
  paginas: Paginas;
}

/**
 * Quem chamou o MCP. Uma conexão OAuth vale para TODAS as empresas da pessoa
 * (cada ferramenta diz em qual age); uma chave de acesso é criada dentro de
 * uma empresa e só vale nela.
 */
export interface AgenteConectado {
  usuario: User;
  credencial: CredencialDoAgente;
  /** Escopos que a credencial concede e que o usuário AINDA pode exercer. */
  habilidades: EscopoDoMcp[];
  empresas: EmpresaDoAgente[];
}

/** O agente dentro de UMA empresa: é o que cada ferramenta recebe. */
export interface AgenteAutenticado {
  organizationId: string;
  org: Organization;
  usuario: User;
  credencial: CredencialDoAgente;
  habilidades: EscopoDoMcp[];
  paginas: Paginas;
}

export function naEmpresa(
  agente: AgenteConectado,
  empresa: EmpresaDoAgente,
): AgenteAutenticado {
  return {
    organizationId: empresa.org.id,
    org: empresa.org,
    usuario: agente.usuario,
    credencial: agente.credencial,
    habilidades: agente.habilidades,
    paginas: empresa.paginas,
  };
}

export type Autenticacao =
  | { ok: true; agente: AgenteConectado }
  | { ok: false; status: 401 | 403; motivo: string; tokenInvalido: boolean };

const ORIGEM = (process.env.BETTER_AUTH_URL ?? "http://localhost:3000").replace(
  /\/$/,
  "",
);
const EMISSOR = `${ORIGEM}/api/auth`;
const RECURSO = `${ORIGEM}${CAMINHO_DO_MCP}`;

const MOTIVO_DO_401 =
  "Credencial ausente, inválida ou desconectada. Conecte de novo o agente ou crie uma chave em Configurações › Agentes de IA.";

function ehEscopoDoMcp(escopo: string): escopo is EscopoDoMcp {
  return (ESCOPOS_DO_MCP as readonly string[]).includes(escopo);
}

function pareceJwt(token: string): boolean {
  return token.split(".").length === 3;
}

// As chaves de assinatura moram no próprio Better Auth (plugin `jwt`): lidas
// em processo, sem HTTP, e guardadas 5 min. Chave desconhecida força uma
// releitura antes de recusar — é o que acontece logo depois de uma rotação.
let jwksEmCache: {
  chaves: ReturnType<typeof createLocalJWKSet>;
  ate: number;
} | null = null;

async function chavesDeAssinatura(forcar = false) {
  if (!forcar && jwksEmCache && jwksEmCache.ate > Date.now()) {
    return jwksEmCache.chaves;
  }
  const jwks = (await auth.api.getJwks()) as JSONWebKeySet;
  jwksEmCache = {
    chaves: createLocalJWKSet(jwks),
    ate: Date.now() + 5 * 60_000,
  };
  return jwksEmCache.chaves;
}

async function verificarJwt(token: string) {
  const opcoes = { issuer: EMISSOR, audience: RECURSO };
  try {
    return (await jwtVerify(token, await chavesDeAssinatura(), opcoes)).payload;
  } catch (erro) {
    if (!(erro instanceof erroDoJose.JWKSNoMatchingKey)) return null;
    try {
      return (await jwtVerify(token, await chavesDeAssinatura(true), opcoes))
        .payload;
    } catch {
      return null;
    }
  }
}

function paginasDoPapel(role: string, permissions: string[]): Paginas {
  return hasFullAccess(role) ? "todas" : new Set(permissions);
}

async function paginasDoMembro(
  organizationId: string,
  userId: string,
): Promise<Paginas | null> {
  const membro = await prisma.member.findFirst({
    where: { organizationId, userId },
    select: { role: true, permissions: true },
  });
  if (!membro) return null;
  return paginasDoPapel(membro.role, membro.permissions);
}

/**
 * Carimba o "último uso" da conexão na empresa em que ela agiu, no máximo uma
 * vez por minuto.
 */
export async function carimbarUso(
  userId: string,
  clientId: string,
  organizationId: string,
) {
  const agora = new Date();
  const umMinutoAtras = new Date(agora.getTime() - 60_000);
  const chave = { userId, clientId, organizationId };
  const atualizados = await prisma.agentConnectionUsage.updateMany({
    where: { ...chave, lastUsedAt: { lt: umMinutoAtras } },
    data: { lastUsedAt: agora },
  });
  if (atualizados.count > 0) return;
  await prisma.agentConnectionUsage
    .create({ data: { ...chave, lastUsedAt: agora } })
    .catch(() => {
      // Já existe e foi usado há menos de um minuto: nada a fazer.
    });
}

async function porConexao(token: string): Promise<Autenticacao> {
  const claims = await verificarJwt(token);
  const userId = typeof claims?.sub === "string" ? claims.sub : null;
  const clientId =
    typeof claims?.client_id === "string"
      ? claims.client_id
      : typeof claims?.azp === "string"
        ? claims.azp
        : null;
  if (!userId || !clientId) {
    return {
      ok: false,
      status: 401,
      motivo: MOTIVO_DO_401,
      tokenInvalido: true,
    };
  }

  // JWT não se revoga: "Desconectar" apaga o consentimento, e é ele que se
  // confere aqui a cada chamada.
  const [consentimentos, usuario, membros] = await Promise.all([
    prisma.oauthConsent.findMany({
      where: { userId, clientId },
      select: { referenceId: true },
    }),
    prisma.user.findUnique({ where: { id: userId } }),
    prisma.member.findMany({
      where: { userId },
      orderBy: { createdAt: "asc" },
      select: { role: true, permissions: true, organization: true },
    }),
  ]);
  if (consentimentos.length === 0 || !usuario) {
    return {
      ok: false,
      status: 401,
      motivo: MOTIVO_DO_401,
      tokenInvalido: true,
    };
  }

  // Consentimento sem empresa = todas as da pessoa, hoje e as que vierem.
  // Conexões antigas, feitas quando se escolhia UMA empresa, continuam
  // presas a ela: a pessoa não consentiu com as outras.
  const todas = consentimentos.some((c) => !c.referenceId);
  const permitidas = new Set(
    consentimentos.flatMap((c) => (c.referenceId ? [c.referenceId] : [])),
  );
  const empresas = membros
    .filter((membro) => todas || permitidas.has(membro.organization.id))
    .map((membro) => ({
      org: membro.organization,
      paginas: paginasDoPapel(membro.role, membro.permissions),
    }));
  if (empresas.length === 0) {
    return {
      ok: false,
      status: 403,
      motivo: "Você não faz parte de nenhuma empresa no NERP.",
      tokenInvalido: false,
    };
  }

  return {
    ok: true,
    agente: {
      usuario,
      credencial: { tipo: "conexao", clientId },
      habilidades: [ESCOPO_MODULOS],
      empresas,
    },
  };
}

async function porChave(request: Request): Promise<Autenticacao> {
  const principal = await verifyDeviceAuth(request);
  if (!principal) {
    return {
      ok: false,
      status: 401,
      motivo: MOTIVO_DO_401,
      tokenInvalido: true,
    };
  }
  // Token de caixa do desktop não vira agente, mesmo sendo um `Device` válido.
  if (principal.device.platform !== PLATAFORMA_DO_AGENTE) {
    return {
      ok: false,
      status: 403,
      motivo: "Este token é de um terminal, não de um agente de IA.",
      tokenInvalido: false,
    };
  }
  const paginas = await paginasDoMembro(principal.org.id, principal.user.id);
  if (!paginas) {
    return {
      ok: false,
      status: 401,
      motivo: MOTIVO_DO_401,
      tokenInvalido: true,
    };
  }

  // Mapear e importar o banco do ERP têm portão próprio (equipe interna +
  // admin da org); os módulos seguem a permissão de página, no servidor.
  const habilidades: EscopoDoMcp[] = [];
  const escopos = principal.scopes.filter(ehEscopoDoMcp);
  const pedeBanco = escopos.some((escopo) => escopo !== ESCOPO_MODULOS);
  const podeUsarOBanco = pedeBanco
    ? await podeMapearBanco(principal.org.id, principal.user)
    : false;
  for (const escopo of escopos) {
    if (escopo === ESCOPO_MODULOS || podeUsarOBanco) habilidades.push(escopo);
  }
  if (habilidades.length === 0) {
    return {
      ok: false,
      status: 403,
      motivo:
        "O dono desta chave não tem mais acesso a nenhuma habilidade do MCP nesta organização.",
      tokenInvalido: false,
    };
  }

  return {
    ok: true,
    agente: {
      usuario: principal.user,
      credencial: { tipo: "chave", tokenId: principal.device.id },
      habilidades,
      empresas: [{ org: principal.org, paginas }],
    },
  };
}

/**
 * Quem está chamando o MCP e o que pode fazer. Dois jeitos de entrar, um só
 * agente: o token OAuth de uma conexão (ChatGPT, Claude…) ou uma chave de
 * acesso. A cada chamada se reconfere que a conexão existe e que a pessoa
 * continua na empresa — tirar alguém da equipe derruba o agente na hora.
 */
export async function autenticarAgente(
  request: Request,
): Promise<Autenticacao> {
  const cabecalho = request.headers.get("authorization") ?? "";
  const token = /^Bearer\s+(.+)$/i.exec(cabecalho)?.[1]?.trim();
  if (!token) {
    return {
      ok: false,
      status: 401,
      motivo: MOTIVO_DO_401,
      tokenInvalido: false,
    };
  }
  return pareceJwt(token) ? porConexao(token) : porChave(request);
}

export function podeAbrirPagina(
  agente: Pick<AgenteAutenticado, "paginas">,
  pagina: string,
): boolean {
  return agente.paginas === "todas" || agente.paginas.has(pagina);
}
