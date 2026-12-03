import "server-only";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type {
  CallToolResult,
  ToolAnnotations,
} from "@modelcontextprotocol/sdk/types.js";
import { ORPCError } from "@orpc/server";
import type { z } from "zod";
import type { BaseContext } from "@/app/middlewares/base";
import type { AgenteAutenticado } from "../autenticar";

// Como um módulo do NERP vira ferramentas do MCP. Cada ferramenta é uma
// procedure oRPC chamada com o contexto do agente (`isAgente`): o filtro por
// organização, as validações e as permissões de ação (ex.: `books-aprovar`)
// são as MESMAS da tela. Regra nova entra na procedure, nunca aqui.

/** Leitura, escrita (cria algo novo) ou alteração repetível (idempotente). */
export type TipoDeFerramenta = "leitura" | "escrita" | "idempotente";

export interface Ferramenta<Entrada extends z.ZodRawShape> {
  /** snake_case, verbo primeiro, em português: `listar_books`. */
  nome: string;
  titulo: string;
  descricao: string;
  tipo: TipoDeFerramenta;
  entrada: Entrada;
  /**
   * `_meta` do MCP, para recursos de um cliente específico — ex.:
   * `openai/fileParams`, que faz o ChatGPT mandar o arquivo da conversa.
   */
  meta?: Record<string, unknown>;
  // Método (não propriedade) de propósito: assim a lista do módulo aceita
  // ferramentas com entradas diferentes sem cair em `any`.
  executar(
    entrada: z.infer<z.ZodObject<Entrada>>,
    agente: AgenteAutenticado,
  ): Promise<unknown>;
}

/** Ajuda a inferir o tipo da entrada sem repetir o genérico em cada módulo. */
export function ferramenta<Entrada extends z.ZodRawShape>(
  definicao: Ferramenta<Entrada>,
): Ferramenta<Entrada> {
  return definicao;
}

export interface ModuloDoMcp {
  id: string;
  /** Chave de `PAGE_PERMISSIONS`: só ganha o módulo quem abre esta página. */
  pagina: string;
  /** Trecho das instruções do servidor que explica o módulo ao agente. */
  instrucoes: string;
  ferramentas: Ferramenta<z.ZodRawShape>[];
}

const ANOTACOES: Record<TipoDeFerramenta, ToolAnnotations> = {
  leitura: { readOnlyHint: true, openWorldHint: false },
  escrita: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
  idempotente: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
};

export function contextoDoAgente(agente: AgenteAutenticado): BaseContext {
  return {
    headers: new Headers(),
    isAgente: true,
    agenteUser: agente.usuario,
    agenteOrg: agente.org,
  };
}

const ORIGEM = (process.env.BETTER_AUTH_URL ?? "http://localhost:3000").replace(
  /\/$/,
  "",
);

/** Link de uma tela do NERP, para o agente devolver à pessoa. */
export function linkDoNerp(caminho: string): string {
  return `${ORIGEM}${caminho}`;
}

function sucesso(valor: unknown): CallToolResult {
  // Ida e volta pelo JSON: Date vira texto ISO e o que não serializa some,
  // igual ao que o agente vai ler no `text`.
  const estruturado = JSON.parse(JSON.stringify(valor ?? null));
  const objeto =
    estruturado &&
    typeof estruturado === "object" &&
    !Array.isArray(estruturado)
      ? (estruturado as Record<string, unknown>)
      : { resultado: estruturado };
  return {
    content: [{ type: "text", text: JSON.stringify(objeto) }],
    structuredContent: objeto,
  };
}

function falha(codigo: string, mensagem: string): CallToolResult {
  return {
    content: [
      { type: "text", text: JSON.stringify({ erro: { codigo, mensagem } }) },
    ],
    isError: true,
  };
}

/**
 * Erro vira resposta da ferramenta (`isError`), não exceção: o agente lê o
 * motivo e corrige o pedido, em vez de a conversa quebrar. Erro tipado da
 * procedure leva a mensagem dela (já em português, para a pessoa); o resto vira
 * genérico — detalhe interno não vaza para o agente.
 *
 * `registradas` é dividido entre os módulos: uma ferramenta compartilhada
 * (ex.: a fila de aprovação, no Book e em Promotores) entra uma vez só — o SDK
 * recusa nome repetido.
 */
export function registrarModulo(
  servidor: McpServer,
  modulo: ModuloDoMcp,
  agente: AgenteAutenticado,
  registradas: Set<string>,
): void {
  for (const definicao of modulo.ferramentas) {
    if (registradas.has(definicao.nome)) continue;
    registradas.add(definicao.nome);
    servidor.registerTool(
      definicao.nome,
      {
        title: definicao.titulo,
        description: definicao.descricao,
        inputSchema: definicao.entrada,
        annotations: ANOTACOES[definicao.tipo as TipoDeFerramenta],
        ...(definicao.meta ? { _meta: definicao.meta } : {}),
      },
      async (entrada: Record<string, unknown>) => {
        try {
          return sucesso(await definicao.executar(entrada, agente));
        } catch (erro) {
          if (erro instanceof ORPCError) {
            return falha(String(erro.code), erro.message);
          }
          console.error(`[mcp] ${definicao.nome} falhou:`, erro);
          return falha(
            "INTERNO",
            "Algo deu errado no NERP ao executar esta ferramenta. Tente de novo; se insistir, avise o suporte.",
          );
        }
      },
    );
  }
}
