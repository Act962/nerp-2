import {
  desconectarAgente,
  listarAgentes,
  resumoDaConexao,
} from "@/app/router/mcp/agentes";
import type { Organization, User } from "@/generated/prisma/client";
import prisma from "@/lib/db";
import { call } from "@orpc/server";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createMember,
  createOrg,
  createUser,
  resetDb,
  s2sContext,
} from "./helpers";

/**
 * Uma conexão de agente vale para todas as empresas da pessoa. As antigas,
 * feitas quando se escolhia uma empresa, ficam presas a ela até a pessoa
 * permitir de novo — e então o mesmo agente tem dois consentimentos.
 */
describe("conexões de agente de IA", () => {
  const clientId = `cliente-${randomUUID()}`;
  let orgA: Organization;
  let orgB: Organization;
  let pessoa: User;

  const consentimento = (referenceId: string | null) =>
    prisma.oauthConsent.create({
      data: {
        id: randomUUID(),
        clientId,
        userId: pessoa.id,
        referenceId,
        scopes: ["openid"],
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    });

  beforeAll(async () => {
    await resetDb();
    orgA = await createOrg("Distribuidora A");
    orgB = await createOrg("Armazém B");
    pessoa = await createUser();
    await createMember(pessoa, orgA);
    await createMember(pessoa, orgB);

    await prisma.oauthClient.create({
      data: {
        id: randomUUID(),
        clientId,
        name: "Claude",
        redirectUris: ["https://claude.ai/api/mcp/auth_callback"],
      },
    });
    await consentimento(orgA.id);
    await consentimento(null);
  });

  afterAll(async () => {
    await resetDb();
    await prisma.oauthClient.deleteMany({ where: { clientId } });
  });

  it("a tela de permitir mostra todas as empresas da pessoa", async () => {
    const resumo = await call(
      resumoDaConexao,
      { clientId },
      { context: s2sContext(pessoa, orgA) },
    );
    expect(resumo.empresas.map((empresa) => empresa.id).sort()).toEqual(
      [orgA.id, orgB.id].sort(),
    );
  });

  it("lista o agente uma vez, em qualquer empresa", async () => {
    for (const org of [orgA, orgB]) {
      const { conexoes } = await call(
        listarAgentes,
        {},
        { context: s2sContext(pessoa, org) },
      );
      expect(conexoes.map((conexao) => conexao.clientId)).toEqual([clientId]);
    }
  });

  it("desconectar tira o acesso em todas as empresas", async () => {
    await call(
      desconectarAgente,
      { clientId },
      { context: s2sContext(pessoa, orgB) },
    );
    expect(
      await prisma.oauthConsent.count({
        where: { clientId, userId: pessoa.id },
      }),
    ).toBe(0);
  });
});
