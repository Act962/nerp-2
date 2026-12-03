import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { ORPCError } from "@orpc/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Organization, User } from "@/generated/prisma/client";
import {
  ESCOPO_MAPEAMENTO,
  ESCOPO_MODULOS,
  type EscopoDoMcp,
} from "../../escopos";
import type { AgenteAutenticado } from "../autenticar";
import { criarServidorMcp } from "../servidor";

// As ferramentas chamam as procedures por `call()`; aqui ele é trocado por um
// dublê, então o teste cobre o protocolo e a tradução (entrada, saída, erro)
// sem banco. O filtro por organização é coberto pelos testes de integração
// das próprias procedures.
const { chamada } = vi.hoisted(() => ({ chamada: vi.fn() }));
vi.mock("@orpc/server", async (original) => ({
  ...(await original<typeof import("@orpc/server")>()),
  call: chamada,
}));

function agente(
  paginas: AgenteAutenticado["paginas"],
  habilidades: EscopoDoMcp[] = [ESCOPO_MODULOS],
): AgenteAutenticado {
  return {
    organizationId: "org-1",
    org: { id: "org-1", name: "Loja" } as Organization,
    usuario: { id: "u-1", email: "pessoa@loja.com", name: "Pessoa" } as User,
    credencial: { tipo: "conexao", clientId: "cliente-1" },
    habilidades,
    paginas,
  };
}

async function conectar(alvo: AgenteAutenticado) {
  const [doCliente, doServidor] = InMemoryTransport.createLinkedPair();
  await criarServidorMcp(alvo).connect(doServidor);
  const cliente = new Client({ name: "teste", version: "1.0.0" });
  await cliente.connect(doCliente);
  return cliente;
}

function jsonDe(resultado: Awaited<ReturnType<Client["callTool"]>>) {
  const [primeiro] = resultado.content as { type: string; text: string }[];
  return JSON.parse(primeiro.text);
}

const BOOK = {
  id: "b-1",
  name: "Nestlé — Maio",
  periodMonth: 5,
  periodYear: 2026,
  status: "READY",
  pdfKey: null,
  generatedAt: null,
  sentAt: null,
  supplierName: "Nestlé",
  folderId: null,
  starred: false,
  storeNames: ["Loja Centro"],
  itemsCount: 10,
  rejectedCount: 1,
  approvedCount: 8,
};

describe("módulos do MCP", () => {
  beforeEach(() => {
    chamada.mockReset();
  });

  it("dá o Book de PDV a quem abre a página de books", async () => {
    const cliente = await conectar(agente(new Set(["books"])));
    const { tools } = await cliente.listTools();
    const nomes = tools.map((tool) => tool.name);
    expect(nomes).toContain("listar_books");
    expect(nomes).toContain("revisar_foto");
    expect(nomes).not.toContain("excluir_book");
    expect(
      tools.find((tool) => tool.name === "listar_books")?.annotations
        ?.readOnlyHint,
    ).toBe(true);
    expect(
      tools.find((tool) => tool.name === "criar_book")?.annotations
        ?.readOnlyHint,
    ).toBe(false);
  });

  it("não dá módulo de página que o membro não abre", async () => {
    const cliente = await conectar(agente(new Set(["clientes"])));
    const { tools } = await cliente.listTools();
    expect(tools.map((tool) => tool.name)).toEqual(["conta_conectada"]);
    expect(cliente.getInstructions()).toContain("ainda não tem acesso");
  });

  it("owner e admin ganham todos os módulos", async () => {
    const cliente = await conectar(agente("todas"));
    const { tools } = await cliente.listTools();
    expect(tools.map((tool) => tool.name)).toContain("abrir_book");
  });

  it("chave só de mapeamento não ganha módulos", async () => {
    const cliente = await conectar(agente("todas", [ESCOPO_MAPEAMENTO]));
    const { tools } = await cliente.listTools();
    expect(tools.map((tool) => tool.name)).not.toContain("listar_books");
  });

  it("listar_books filtra e traduz para o vocabulário do agente", async () => {
    chamada.mockResolvedValue({
      books: [BOOK, { ...BOOK, id: "b-2", name: "Coca", supplierName: "Coca" }],
    });
    const cliente = await conectar(agente("todas"));
    const resultado = await cliente.callTool({
      name: "listar_books",
      arguments: { industria: "nestl" },
    });
    const corpo = jsonDe(resultado);
    expect(corpo.total).toBe(1);
    expect(corpo.books[0]).toMatchObject({
      id: "b-1",
      periodo: { mes: 5, ano: 2026 },
      aprovadas: 8,
      reprovadas: 1,
    });
    expect(corpo.books[0].link).toMatch(/\/books\/b-1$/);
    expect(resultado.structuredContent).toEqual(corpo);
  });

  it("a procedure recebe o contexto do agente, na org da conexão", async () => {
    chamada.mockResolvedValue({ id: "novo" });
    const cliente = await conectar(agente("todas"));
    await cliente.callTool({
      name: "criar_book",
      arguments: { nome: "Book", mes: 1, ano: 2027 },
    });
    const [, entrada, opcoes] = chamada.mock.calls[0];
    expect(entrada).toEqual({
      name: "Book",
      periodMonth: 1,
      periodYear: 2027,
      supplierId: undefined,
    });
    expect(opcoes.context).toMatchObject({
      isAgente: true,
      agenteOrg: { id: "org-1" },
      agenteUser: { id: "u-1" },
    });
  });

  it("erro da procedure volta como resposta da ferramenta, com a mensagem", async () => {
    chamada.mockImplementation(async () => {
      throw new ORPCError("NOT_FOUND", { message: "Book não encontrado" });
    });
    const cliente = await conectar(agente("todas"));
    const resultado = await cliente.callTool({
      name: "abrir_book",
      arguments: { id: "de-outra-org" },
    });
    expect(resultado.isError).toBe(true);
    expect(jsonDe(resultado)).toEqual({
      erro: { codigo: "NOT_FOUND", mensagem: "Book não encontrado" },
    });
  });

  it("erro inesperado não vaza detalhe interno", async () => {
    chamada.mockImplementation(async () => {
      throw new Error("connection refused 10.0.0.5");
    });
    const erroNoConsole = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const cliente = await conectar(agente("todas"));
    const resultado = await cliente.callTool({
      name: "painel_books",
      arguments: {},
    });
    expect(resultado.isError).toBe(true);
    expect(JSON.stringify(jsonDe(resultado))).not.toContain("10.0.0.5");
    erroNoConsole.mockRestore();
  });

  it("gerar_book_automatico chama o mesmo gerador do botão", async () => {
    chamada.mockResolvedValue({
      bookId: "b-9",
      storesCount: 2,
      pagesCount: 5,
      photosCount: 9,
    });
    const cliente = await conectar(agente("todas"));
    const resultado = await cliente.callTool({
      name: "gerar_book_automatico",
      arguments: {
        nome: "Nestlé — Nov/2026",
        industriaId: "s-1",
        mes: 11,
        ano: 2026,
        lojaIds: ["l-1"],
      },
    });
    const [, entrada] = chamada.mock.calls[0];
    expect(entrada).toEqual({
      name: "Nestlé — Nov/2026",
      supplierId: "s-1",
      photoSupplierId: undefined,
      periodMonth: 11,
      periodYear: 2026,
      storeIds: ["l-1"],
    });
    expect(jsonDe(resultado)).toMatchObject({ id: "b-9", paginas: 5 });
  });

  it("padrão faltando volta ao agente como erro legível", async () => {
    chamada.mockImplementation(async () => {
      throw new ORPCError("BAD_REQUEST", {
        message: "Faltam padrões para esta indústria: capa.",
      });
    });
    const cliente = await conectar(agente("todas"));
    const resultado = await cliente.callTool({
      name: "gerar_book_automatico",
      arguments: { nome: "X", industriaId: "s-1", mes: 11, ano: 2026 },
    });
    expect(resultado.isError).toBe(true);
    expect(jsonDe(resultado).erro.mensagem).toContain("capa");
  });

  it("reprovar foto do promotor sem motivo nem chega na procedure", async () => {
    const cliente = await conectar(agente("todas"));
    const resultado = await cliente.callTool({
      name: "aprovar_fotos_dos_promotores",
      arguments: { fotoIds: ["f-1"], decisao: "reprovada" },
    });
    expect(resultado.isError).toBe(true);
    expect(chamada).not.toHaveBeenCalled();
  });

  it("aprovação em massa conta o que a procedure ignorou", async () => {
    chamada.mockResolvedValue({ count: 1 });
    const cliente = await conectar(agente("todas"));
    const resultado = await cliente.callTool({
      name: "aprovar_fotos_dos_promotores",
      arguments: { fotoIds: ["f-1", "de-outra-org"], decisao: "aprovada" },
    });
    expect(chamada.mock.calls[0][1]).toMatchObject({ status: "APPROVED" });
    expect(jsonDe(resultado)).toEqual({ alteradas: 1, ignoradas: 1 });
  });
});
