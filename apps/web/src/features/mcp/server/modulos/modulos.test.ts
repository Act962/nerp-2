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

  it("Fornecedores: ler, criar e editar, sem excluir", async () => {
    const cliente = await conectar(agente(new Set(["fornecedores"])));
    const nomes = (await cliente.listTools()).tools.map((tool) => tool.name);
    expect(nomes).toEqual(
      expect.arrayContaining([
        "listar_fornecedores",
        "criar_fornecedor",
        "definir_imagem_do_fornecedor",
        "pedir_link_de_envio",
      ]),
    );
    expect(nomes).not.toContain("excluir_fornecedor");
    expect(nomes).not.toContain("listar_books");
  });

  it("ferramenta de dois módulos entra uma vez só", async () => {
    const cliente = await conectar(
      agente(
        new Set(["books", "promotor-vinculos", "fornecedores", "promotor"]),
      ),
    );
    const nomes = (await cliente.listTools()).tools.map((tool) => tool.name);
    expect(nomes.filter((nome) => nome === "fotos_para_aprovar")).toHaveLength(
      1,
    );
    expect(nomes.filter((nome) => nome === "pedir_link_de_envio")).toHaveLength(
      1,
    );
  });

  it("App Promotor e Mapa de Campo vêm cada um da sua página", async () => {
    const campo = await conectar(agente(new Set(["promotor"])));
    const doCampo = (await campo.listTools()).tools.map((tool) => tool.name);
    expect(doCampo).toEqual(
      expect.arrayContaining(["enviar_foto_de_pdv", "otimizar_rota"]),
    );
    expect(doCampo).not.toContain("listar_equipe_de_campo");
    expect(doCampo).not.toContain("onde_estao_os_promotores");

    const mapa = await conectar(agente(new Set(["mapa-de-campo"])));
    const doMapa = (await mapa.listTools()).tools.map((tool) => tool.name);
    expect(doMapa).toContain("trajeto_dos_promotores");
    expect(doMapa).not.toContain("enviar_foto_de_pdv");
  });

  it("criar_fornecedor não duplica documento", async () => {
    chamada.mockResolvedValueOnce({
      suppliers: [{ id: "s-1", name: "Nestlé", document: "60409075000152" }],
    });
    const cliente = await conectar(agente("todas"));
    const resultado = await cliente.callTool({
      name: "criar_fornecedor",
      arguments: { nome: "Nestle", documento: "60.409.075/0001-52" },
    });
    expect(chamada).toHaveBeenCalledTimes(1);
    expect(jsonDe(resultado)).toMatchObject({ criado: false, id: "s-1" });
  });

  it("alterar vínculos acrescenta e tira sem apagar o resto", async () => {
    chamada
      .mockResolvedValueOnce({
        supplierIds: ["s-1"],
        storeIds: ["l-1", "l-2"],
        distributorIds: ["d-1"],
      })
      .mockResolvedValueOnce({
        supplierIds: ["s-1"],
        storeIds: ["l-2"],
        distributorIds: ["d-1"],
      });
    const cliente = await conectar(agente("todas"));
    const resultado = await cliente.callTool({
      name: "alterar_vinculos_do_promotor",
      arguments: {
        membroId: "m-1",
        adicionar: { industriaIds: ["de-outra-org"] },
        remover: { lojaIds: ["l-1"] },
      },
    });
    expect(chamada.mock.calls[1][1]).toEqual({
      memberId: "m-1",
      supplierIds: ["s-1", "de-outra-org"],
      storeIds: ["l-2"],
      distributorIds: ["d-1"],
    });
    expect(jsonDe(resultado)).toMatchObject({
      lojas: 1,
      idsIgnorados: ["de-outra-org"],
    });
  });

  it("trajeto usa o dia de trabalho em Fortaleza (UTC−3)", async () => {
    chamada.mockResolvedValue({
      canSeeAll: true,
      truncated: false,
      trails: [],
    });
    const cliente = await conectar(agente("todas"));
    await cliente.callTool({
      name: "trajeto_dos_promotores",
      arguments: { de: "2026-12-01" },
    });
    expect(chamada.mock.calls[0][1]).toMatchObject({
      from: "2026-12-01T03:00:00.000Z",
      to: "2026-12-02T02:59:59.999Z",
    });
  });

  it("foto de PDV sem fonte (ou com duas) nem chega no banco", async () => {
    const cliente = await conectar(agente("todas"));
    const resultado = await cliente.callTool({
      name: "enviar_foto_de_pdv",
      arguments: { lojaId: "l-1", industriaId: "s-1" },
    });
    expect(resultado.isError).toBe(true);
    expect(jsonDe(resultado).erro.codigo).toBe("BAD_REQUEST");
    expect(chamada).not.toHaveBeenCalled();
  });

  it("Lojas e Mapas: cadastro e pino, sem excluir", async () => {
    const cliente = await conectar(agente(new Set(["lojas"])));
    const nomes = (await cliente.listTools()).tools.map((tool) => tool.name);
    expect(nomes).toEqual(
      expect.arrayContaining([
        "listar_lojas",
        "criar_loja",
        "corrigir_localizacao_da_loja",
        "espacos_das_lojas",
      ]),
    );
    expect(nomes).not.toContain("excluir_loja");
    expect(nomes).not.toContain("listar_equipe_de_campo");
  });

  it("criar_loja não duplica nome na mesma cidade", async () => {
    chamada.mockResolvedValueOnce({
      stores: [{ id: "l-1", name: "Atacadão", city: "Teresina" }],
    });
    const cliente = await conectar(agente("todas"));
    const resultado = await cliente.callTool({
      name: "criar_loja",
      arguments: { nome: "atacadão ", cidade: "teresina" },
    });
    expect(chamada).toHaveBeenCalledTimes(1);
    expect(jsonDe(resultado)).toMatchObject({ criada: false, id: "l-1" });
  });

  it("criar_loja sem ponto usa o geocode e o catálogo do formulário", async () => {
    chamada
      .mockResolvedValueOnce({ stores: [] })
      .mockResolvedValueOnce({
        geocoded: true,
        latitude: -5.08,
        longitude: -42.8,
        match: {
          directoryStoreId: "d-9",
          name: "Atacadão",
          address: null,
          city: "Teresina",
          state: "PI",
          distanceM: 10,
        },
      })
      .mockResolvedValueOnce({ id: "l-novo", name: "Atacadão" });
    const cliente = await conectar(agente("todas"));
    const resultado = await cliente.callTool({
      name: "criar_loja",
      arguments: { nome: "Atacadão", cidade: "Teresina", uf: "pi" },
    });
    expect(chamada.mock.calls[2][1]).toMatchObject({
      name: "Atacadão",
      state: "PI",
      latitude: -5.08,
      longitude: -42.8,
      directoryStoreId: "d-9",
    });
    expect(jsonDe(resultado)).toMatchObject({ criada: true, noMapa: true });
  });

  it("logo da loja sem fonte nem chega na procedure", async () => {
    const cliente = await conectar(agente("todas"));
    const resultado = await cliente.callTool({
      name: "definir_logo_da_loja",
      arguments: { id: "l-1" },
    });
    expect(resultado.isError).toBe(true);
    expect(chamada).not.toHaveBeenCalled();
  });

  const ACAO = {
    canManage: true,
    event: {
      id: "e-1",
      title: "Ponta Nestlé",
      description: null,
      type: "ACAO_PDV",
      status: "PLANEJADO",
      visibility: "ORG",
      color: null,
      startsAt: "2026-12-10T11:30:00.000Z",
      endsAt: "2026-12-10T14:00:00.000Z",
      isAllDay: false,
      location: null,
      stores: [{ id: "l-1", name: "Loja Centro" }],
      suppliers: [{ id: "s-1", name: "Nestlé" }],
      assignees: [{ id: "m-1", name: "Ana" }],
      checklistItems: [],
    },
  };

  it("Calendário vem da página trade-calendario, sem excluir", async () => {
    const cliente = await conectar(agente(new Set(["trade-calendario"])));
    const nomes = (await cliente.listTools()).tools.map((tool) => tool.name);
    expect(nomes).toEqual(
      expect.arrayContaining([
        "agenda_do_periodo",
        "criar_acao",
        "remarcar_acao",
      ]),
    );
    expect(nomes).not.toContain("excluir_acao");
  });

  it("criar_acao de dia inteiro vai de 00:00 a 23:59 em Fortaleza", async () => {
    chamada.mockResolvedValue({ id: "e-novo" });
    const cliente = await conectar(agente("todas"));
    await cliente.callTool({
      name: "criar_acao",
      arguments: {
        titulo: "Natal Nestlé",
        dia: "2026-12-20",
        lojaIds: ["l-1"],
      },
    });
    expect(chamada.mock.calls[0][1]).toMatchObject({
      title: "Natal Nestlé",
      type: "ACAO_PDV",
      visibility: "ORG",
      isAllDay: true,
      startsAt: "2026-12-20T03:00:00.000Z",
      endsAt: "2026-12-21T02:59:00.000Z",
      storeIds: ["l-1"],
      supplierIds: [],
    });
  });

  it("editar_acao muda só o que veio e mantém o resto", async () => {
    chamada.mockResolvedValueOnce(ACAO).mockResolvedValueOnce({ id: "e-1" });
    const cliente = await conectar(agente("todas"));
    await cliente.callTool({
      name: "editar_acao",
      arguments: { id: "e-1", titulo: "Ponta Nestlé (Natal)" },
    });
    expect(chamada.mock.calls[1][1]).toMatchObject({
      id: "e-1",
      title: "Ponta Nestlé (Natal)",
      startsAt: ACAO.event.startsAt,
      storeIds: ["l-1"],
      supplierIds: ["s-1"],
      memberIds: ["m-1"],
    });
  });

  it("remarcar_acao mantém a hora local", async () => {
    chamada.mockResolvedValueOnce(ACAO).mockResolvedValueOnce({
      id: "e-1",
      startsAt: "2026-12-12T11:30:00.000Z",
      endsAt: "2026-12-12T14:00:00.000Z",
    });
    const cliente = await conectar(agente("todas"));
    const resultado = await cliente.callTool({
      name: "remarcar_acao",
      arguments: { id: "e-1", novoDia: "2026-12-12" },
    });
    expect(chamada.mock.calls[1][1]).toEqual({
      id: "e-1",
      startsAt: "2026-12-12T11:30:00.000Z",
    });
    expect(jsonDe(resultado)).toMatchObject({
      de: "2026-12-12 08:30",
      ate: "2026-12-12 11:00",
    });
  });

  it("agenda traz as datas comemorativas do período", async () => {
    chamada
      .mockResolvedValueOnce({ canManage: true, events: [], notes: [] })
      .mockResolvedValueOnce({
        canManage: true,
        stores: [],
        suppliers: [],
        members: [],
        ufs: [],
      });
    const cliente = await conectar(agente("todas"));
    const resultado = await cliente.callTool({
      name: "agenda_do_periodo",
      arguments: { de: "2026-12-24", ate: "2026-12-26" },
    });
    const corpo = jsonDe(resultado);
    expect(chamada.mock.calls[0][1]).toMatchObject({
      from: "2026-12-24T03:00:00.000Z",
      to: "2026-12-27T02:59:59.999Z",
    });
    expect(
      corpo.datasComemorativas.some(
        (data: { dia: string }) => data.dia === "2026-12-25",
      ),
    ).toBe(true);
  });
});
