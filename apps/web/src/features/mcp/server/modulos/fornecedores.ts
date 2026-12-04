import "server-only";
import { call, ORPCError } from "@orpc/server";
import { z } from "zod";
import { listMembers } from "@/app/router/members/list";
import { createSupplier } from "@/app/router/supplier/create";
import { getSupplier } from "@/app/router/supplier/get";
import { listSupplier } from "@/app/router/supplier/list";
import { updateSupplier } from "@/app/router/supplier/update";
import { constructUrl } from "@/hooks/use-construct-url";
import { isValidCnpj, isValidCpf, normalizeDocument } from "@/lib/document";
import {
  chaveDaFonte,
  exigirUmaFonte,
  FONTE_DA_IMAGEM,
  META_DO_ARQUIVO,
  pedirLinkDeEnvio,
} from "./compartilhadas";
import {
  contextoDoAgente,
  ferramenta,
  linkDoNerp,
  type ModuloDoMcp,
} from "./ferramenta";

// Módulo "Fornecedores": o cadastro de fornecedores, que no trade são as
// indústrias (as marcas que o promotor fotografa e o book atende). Ler, criar
// e editar; excluir fica na tela (apaga vínculos de promotor e books junto).

const TIPO_DE_PESSOA = { juridica: "JURIDICA", fisica: "FISICA" } as const;
const TIPO_DE_PESSOA_LIDO = { JURIDICA: "juridica", FISICA: "fisica" } as const;

const idDoFornecedor = z
  .string()
  .min(1)
  .describe("Id do fornecedor (veja listar_fornecedores).");

function imagem(chave: string | null | undefined): string | null {
  return chave ? constructUrl(chave) || null : null;
}

const dadosDoFornecedor = {
  nomeFantasia: z.string().optional(),
  tipoDePessoa: z.enum(["juridica", "fisica"]).optional(),
  documento: z.string().optional().describe("CNPJ ou CPF, com ou sem máscara."),
  telefone: z.string().optional(),
  email: z.string().optional(),
  contato: z.string().optional().describe("Pessoa de contato na indústria."),
  cidade: z.string().optional(),
  uf: z.string().length(2).optional(),
  cep: z.string().optional(),
  endereco: z.string().optional(),
  observacoes: z.string().optional(),
};

const listarFornecedores = ferramenta({
  nome: "listar_fornecedores",
  titulo: "Listar fornecedores",
  descricao:
    "Lista os fornecedores (indústrias) da empresa, em ordem alfabética: nome, nome fantasia, CNPJ/CPF, contato, cidade, se está ativo e se já tem logo e imagem da senha. Busca por nome, nome fantasia, documento ou e-mail. Paginado.",
  tipo: "leitura",
  entrada: {
    busca: z.string().optional(),
    tipoDePessoa: z.enum(["juridica", "fisica"]).optional(),
    pagina: z.number().int().min(1).default(1),
    porPagina: z.number().int().min(1).max(100).default(50),
  },
  executar: async (entrada, agente) => {
    const lista = await call(
      listSupplier,
      {
        search: entrada.busca,
        personType: entrada.tipoDePessoa
          ? TIPO_DE_PESSOA[entrada.tipoDePessoa]
          : undefined,
        page: entrada.pagina,
        pageSize: entrada.porPagina,
      },
      { context: contextoDoAgente(agente) },
    );
    return {
      total: lista.totalCount,
      pagina: lista.page,
      paginas: lista.totalPages,
      fornecedores: lista.suppliers.map((fornecedor) => ({
        id: fornecedor.id,
        nome: fornecedor.name,
        nomeFantasia: fornecedor.tradeName,
        tipoDePessoa: TIPO_DE_PESSOA_LIDO[fornecedor.personType],
        documento: fornecedor.document,
        telefone: fornecedor.phone,
        email: fornecedor.email,
        contato: fornecedor.contactPerson,
        cidade: fornecedor.city,
        uf: fornecedor.state,
        ativo: fornecedor.isActive,
        temLogo: Boolean(fornecedor.logo),
        temSenha: Boolean(fornecedor.actionCodeImage),
      })),
      tela: linkDoNerp("/fornecedores"),
    };
  },
});

const abrirFornecedor = ferramenta({
  nome: "abrir_fornecedor",
  titulo: "Abrir fornecedor",
  descricao:
    "Cadastro completo de um fornecedor (indústria): documento, contato, endereço, observações, logo, imagem da senha do mês e os promotores vinculados a ele.",
  tipo: "leitura",
  entrada: { id: idDoFornecedor },
  executar: async ({ id }, agente) => {
    const contexto = { context: contextoDoAgente(agente) };
    const [{ supplier }, membros] = await Promise.all([
      call(getSupplier, { id }, contexto),
      call(listMembers, {}, contexto),
    ]);
    return {
      id: supplier.id,
      nome: supplier.name,
      nomeFantasia: supplier.tradeName,
      tipoDePessoa: TIPO_DE_PESSOA_LIDO[supplier.personType],
      documento: supplier.document,
      telefone: supplier.phone,
      email: supplier.email,
      contato: supplier.contactPerson,
      endereco: supplier.address,
      cidade: supplier.city,
      uf: supplier.state,
      cep: supplier.zipCode,
      observacoes: supplier.notes,
      logo: imagem(supplier.logo),
      senha: imagem(supplier.actionCodeImage),
      pessoasVinculadas: membros
        .filter((membro) => membro.supplierIds.includes(supplier.id))
        .map((membro) => ({
          membroId: membro.id,
          nome: membro.name,
          cargoNoTrade: membro.tradeRole,
        })),
      tela: linkDoNerp("/fornecedores"),
    };
  },
});

/**
 * O documento é a chave da dedupe: um CNPJ digitado errado cria um fornecedor
 * "novo" e ocupa o número do dono real. Por isso o agente só grava documento
 * com os dígitos verificadores certos. Vazio continua valendo (sem documento).
 */
function documentoConferido(documento: string | undefined): string | undefined {
  if (!documento?.trim()) return undefined;
  const digitos = documento.replace(/\D/g, "");
  const valido =
    digitos.length === 14
      ? isValidCnpj(digitos)
      : digitos.length === 11 && isValidCpf(digitos);
  if (!valido) {
    throw new ORPCError("BAD_REQUEST", {
      message: `"${documento}" não é um CNPJ (14 dígitos) nem um CPF (11 dígitos) válido: os dígitos verificadores não conferem. Confira com a pessoa; sem o documento, o fornecedor pode ser cadastrado mesmo assim.`,
    });
  }
  return digitos;
}

const criarFornecedor = ferramenta({
  nome: "criar_fornecedor",
  titulo: "Cadastrar fornecedor",
  descricao:
    "Cadastra um fornecedor (indústria). Se o CNPJ/CPF já existir na empresa, não cria outro: devolve o existente. Para cadastrar uma lista (ex.: planilha colada na conversa), chame uma vez por fornecedor, depois de mostrar a lista ao usuário e ele confirmar. Logo e senha vêm depois, em definir_imagem_do_fornecedor.",
  tipo: "escrita",
  entrada: { nome: z.string().min(1), ...dadosDoFornecedor },
  executar: async (entrada, agente) => {
    const contexto = { context: contextoDoAgente(agente) };
    const documento = normalizeDocument(documentoConferido(entrada.documento));
    if (documento) {
      const { suppliers } = await call(
        listSupplier,
        { search: documento, page: 1, pageSize: 5 },
        contexto,
      );
      const existente = suppliers.find(
        (fornecedor) => fornecedor.document === documento,
      );
      if (existente) {
        return {
          criado: false,
          id: existente.id,
          nome: existente.name,
          aviso: "Já existe um fornecedor com este documento; nada foi criado.",
        };
      }
    }
    const criado = await call(
      createSupplier,
      {
        name: entrada.nome,
        tradeName: entrada.nomeFantasia,
        personType: TIPO_DE_PESSOA[entrada.tipoDePessoa ?? "juridica"],
        document: documento ?? undefined,
        phone: entrada.telefone,
        email: entrada.email,
        contactPerson: entrada.contato,
        city: entrada.cidade,
        state: entrada.uf?.toUpperCase(),
        cep: entrada.cep,
        address: entrada.endereco,
        notes: entrada.observacoes,
      },
      contexto,
    );
    return { criado: true, id: criado.id, nome: criado.name };
  },
});

const editarFornecedor = ferramenta({
  nome: "editar_fornecedor",
  titulo: "Editar fornecedor",
  descricao:
    "Altera o cadastro de um fornecedor. Só os campos enviados mudam; os outros ficam como estão. Mostre ao usuário o antes e o depois e espere a confirmação.",
  tipo: "idempotente",
  entrada: {
    id: idDoFornecedor,
    nome: z.string().min(1).optional(),
    ...dadosDoFornecedor,
  },
  executar: async (entrada, agente) => {
    const { supplier } = await call(
      updateSupplier,
      {
        id: entrada.id,
        name: entrada.nome,
        tradeName: entrada.nomeFantasia,
        personType: entrada.tipoDePessoa
          ? TIPO_DE_PESSOA[entrada.tipoDePessoa]
          : undefined,
        document: documentoConferido(entrada.documento),
        phone: entrada.telefone,
        email: entrada.email,
        contactPerson: entrada.contato,
        city: entrada.cidade,
        state: entrada.uf?.toUpperCase(),
        zipCode: entrada.cep,
        address: entrada.endereco,
        notes: entrada.observacoes,
      },
      { context: contextoDoAgente(agente) },
    );
    return { id: supplier.id, nome: supplier.name };
  },
});

const definirImagemDoFornecedor = ferramenta({
  nome: "definir_imagem_do_fornecedor",
  titulo: "Trocar logo ou senha do fornecedor",
  descricao:
    "Troca o logo do fornecedor ou a imagem da senha do mês (o selo que o App Promotor carimba em cada foto de PDV da indústria). Passe UMA fonte: `imagemUrl` (link https público), `arquivo` (a imagem desta conversa, no ChatGPT) ou `chave` (de pedir_link_de_envio). JPG, PNG ou WebP, até 15 MB. Trocar a senha muda o selo das PRÓXIMAS fotos: confirme com o usuário qual imagem e de qual mês.",
  tipo: "idempotente",
  entrada: {
    id: idDoFornecedor,
    qual: z.enum(["logo", "senha"]),
    ...FONTE_DA_IMAGEM,
  },
  meta: META_DO_ARQUIVO,
  executar: async (entrada, agente) => {
    exigirUmaFonte(entrada);
    const contexto = { context: contextoDoAgente(agente) };
    // Confere o fornecedor ANTES de baixar: id errado ou de outra empresa
    // não deve custar download nem cota.
    await call(getSupplier, { id: entrada.id }, contexto);
    const chave = await chaveDaFonte(entrada, agente);
    await call(
      updateSupplier,
      entrada.qual === "logo"
        ? { id: entrada.id, logo: chave }
        : { id: entrada.id, actionCodeImage: chave },
      contexto,
    );
    return { id: entrada.id, qual: entrada.qual, imagem: imagem(chave) };
  },
});

export const MODULO_FORNECEDORES: ModuloDoMcp = {
  id: "fornecedores",
  pagina: "fornecedores",
  instrucoes: `Módulo "Fornecedores": o cadastro das indústrias (marcas) — é o mesmo fornecedor que o book atende e que o promotor fotografa.
- Ache com listar_fornecedores (busca por nome, documento ou e-mail); detalhes e promotores vinculados em abrir_fornecedor.
- criar_fornecedor não duplica CNPJ/CPF. Para uma lista, mostre-a inteira, espere o "sim" e cadastre um por um, relatando os que já existiam.
- definir_imagem_do_fornecedor troca o logo ou a senha do mês (o selo carimbado nas fotos de PDV daquela indústria).
- Antes de criar_fornecedor, editar_fornecedor ou definir_imagem_do_fornecedor: mostre o que vai mudar e espere a confirmação.
- Excluir fornecedor não é feito por aqui (apaga vínculos e afeta books): mande o link da tela.`,
  ferramentas: [
    listarFornecedores,
    abrirFornecedor,
    criarFornecedor,
    editarFornecedor,
    definirImagemDoFornecedor,
    pedirLinkDeEnvio,
  ],
};
