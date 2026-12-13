import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { POST } from "@/app/api/sync/nasa/route";
import type { Organization, User } from "@/generated/prisma/client";
import prisma from "@/lib/db";
import { buildSyncHeaders } from "@/lib/sync-system-cred";
import { createOrg, createUser, resetDb } from "./helpers";

/**
 * Sync de auth ÓRBITA → NERP quando a pessoa já tem conta no NERP com outro id
 * (spec 0181 do nasaex-wey). O membro entra ligado ao usuário local de mesmo
 * e-mail, e a conta (senha) do ÓRBITA não é gravada por cima.
 */

process.env.SYNC_SHARED_SECRET ??= "segredo-de-teste-do-sync";
process.env.SYNC_API_KEY ??= "chave-de-teste-do-sync";

const CAMINHO_SYNC = "/api/sync/nasa";
const SENHA_DO_NERP = "hash-da-senha-do-nerp";

async function enviarSync(type: string, data: Record<string, unknown>) {
  const body = JSON.stringify({ type, data });
  const headers = buildSyncHeaders({
    method: "POST",
    path: CAMINHO_SYNC,
    body,
  });
  const response = await POST(
    new Request(`http://localhost${CAMINHO_SYNC}`, {
      method: "POST",
      headers,
      body,
    }),
  );
  return {
    status: response.status,
    corpo: (await response.json()) as Record<string, unknown>,
  };
}

let org: Organization;
let usuarioLocal: User;

beforeAll(async () => {
  await resetDb();
  org = await createOrg("Empresa vinda do Órbita");
  usuarioLocal = await createUser();
  await prisma.account.create({
    data: {
      accountId: usuarioLocal.id,
      providerId: "credential",
      userId: usuarioLocal.id,
      password: SENHA_DO_NERP,
    },
  });
});

afterAll(resetDb);

describe("sync ÓRBITA → NERP com mesmo e-mail e id diferente", () => {
  const idNoOrbita = "id-do-usuario-no-orbita-0181";
  const agora = new Date().toISOString();

  it("CA-2: a conta do ÓRBITA é pulada sem retry e a senha do NERP continua a mesma", async () => {
    const resposta = await enviarSync("account", {
      id: "conta-do-orbita-0181",
      accountId: idNoOrbita,
      providerId: "credential",
      userId: idNoOrbita,
      accessToken: null,
      refreshToken: null,
      idToken: null,
      accessTokenExpiresAt: null,
      refreshTokenExpiresAt: null,
      scope: null,
      password: "hash-da-senha-do-orbita",
      createdAt: agora,
      updatedAt: agora,
      userEmail: usuarioLocal.email,
    });

    expect(resposta.status).toBe(200);
    expect(resposta.corpo.skipped).toBe("email_collision");
    const contas = await prisma.account.findMany({
      where: { userId: usuarioLocal.id },
    });
    expect(contas.map((conta) => conta.password)).toEqual([SENHA_DO_NERP]);
    expect(
      await prisma.account.findUnique({
        where: { id: "conta-do-orbita-0181" },
      }),
    ).toBeNull();
  });

  it("CA-1: o membro entra na empresa ligado ao usuário local, com o papel do ÓRBITA", async () => {
    const resposta = await enviarSync("member", {
      id: "membro-do-orbita-0181",
      organizationId: org.id,
      userId: idNoOrbita,
      role: "admin",
      createdAt: agora,
      userEmail: usuarioLocal.email,
    });

    expect(resposta.status).toBe(200);
    const membro = await prisma.member.findUnique({
      where: { id: "membro-do-orbita-0181" },
    });
    expect(membro?.userId).toBe(usuarioLocal.id);
    expect(membro?.organizationId).toBe(org.id);
    expect(membro?.role).toBe("admin");
  });

  it("CA-1: a atualização do mesmo membro continua no usuário local", async () => {
    await enviarSync("member", {
      id: "membro-do-orbita-0181",
      organizationId: org.id,
      userId: idNoOrbita,
      role: "member",
      createdAt: agora,
      userEmail: usuarioLocal.email,
    });

    const membro = await prisma.member.findUnique({
      where: { id: "membro-do-orbita-0181" },
    });
    expect(membro?.userId).toBe(usuarioLocal.id);
    expect(membro?.role).toBe("member");
  });

  it("CA-4: se o usuário local já é membro com outro id, nada é duplicado", async () => {
    const resposta = await enviarSync("member", {
      id: "outro-membro-do-orbita-0181",
      organizationId: org.id,
      userId: idNoOrbita,
      role: "admin",
      createdAt: agora,
      userEmail: usuarioLocal.email,
    });

    expect(resposta.corpo.skipped).toBe("member_collision");
    expect(
      await prisma.member.count({
        where: { organizationId: org.id, userId: usuarioLocal.id },
      }),
    ).toBe(1);
  });

  it("RF-4: envio sem e-mail e sem usuário continua pedindo nova tentativa", async () => {
    const resposta = await enviarSync("member", {
      id: "membro-sem-email-0181",
      organizationId: org.id,
      userId: "usuario-que-nao-existe-0181",
      role: "member",
      createdAt: agora,
    });

    expect(resposta.status).toBe(409);
    expect(resposta.corpo.retryable).toBe(true);
  });
});
