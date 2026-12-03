import prisma from "@/lib/db";

// Uma conexão de agente (consentimento OAuth) vale para UMA organização: o
// token só diz quem é o usuário, e num ERP multi-empresa o agente não pode
// seguir a org ativa da tela — trocar de empresa mudaria onde ele grava, sem
// aviso. A org escolhida vira o `referenceId` do consentimento e dos tokens.
//
// Quem tem uma empresa só não passa pela tela de escolha; quem tem mais de uma
// escolhe em /conectar-agente/empresa, que ativa a org na sessão e retoma o
// fluxo (`/oauth2/continue` com `postLogin: true`).

async function empresasDoUsuario(userId: string): Promise<string[]> {
  const membros = await prisma.member.findMany({
    where: { userId },
    select: { organizationId: true },
  });
  return membros.map((membro) => membro.organizationId);
}

export async function precisaEscolherEmpresa(contexto: {
  userId: string;
  orgAtiva: string | null | undefined;
  voltandoDaEscolha: boolean;
}): Promise<boolean> {
  const empresas = await empresasDoUsuario(contexto.userId);
  if (empresas.length === 1) return false;
  // Na volta da tela, o cliente é quem manda `postLogin: true`: não prova que
  // escolheu. Só segue se a org ativa for mesmo uma das dele.
  if (contexto.voltandoDaEscolha) {
    return !(contexto.orgAtiva && empresas.includes(contexto.orgAtiva));
  }
  return true;
}

export async function empresaDaConexao(contexto: {
  userId: string;
  orgAtiva: string | null | undefined;
}): Promise<string> {
  const empresas = await empresasDoUsuario(contexto.userId);
  if (contexto.orgAtiva && empresas.includes(contexto.orgAtiva)) {
    return contexto.orgAtiva;
  }
  if (empresas.length === 1) return empresas[0];
  // Sem empresa não há o que o agente acessar: falhar aqui impede um
  // consentimento sem organização, que o MCP recusaria de qualquer forma.
  throw new Error("Escolha a empresa antes de conectar o agente.");
}
