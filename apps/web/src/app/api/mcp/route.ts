import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { autenticarAgente } from "@/features/mcp/server/autenticar";
import { criarServidorMcp } from "@/features/mcp/server/servidor";

// MCP do NERP por HTTP (Streamable HTTP, sem sessão): cada requisição monta o
// servidor com as habilidades do agente e responde em JSON. Sem sessão porque
// o app roda em mais de uma instância — não há onde guardar estado entre
// chamadas, e nenhuma ferramenta precisa dele.
//
// Autenticação: `Authorization: Bearer <token>` — o JWT de uma conexão OAuth
// (ChatGPT, Claude…) ou uma chave de acesso. Ver `features/mcp/server/autenticar.ts`
// e specs/mcp-agentes.md.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Leitura do schema inteiro no ERP do cliente pode levar dezenas de segundos.
export const maxDuration = 120;

/** Corpo maior que isto não é pedido de ferramenta: é abuso ou engano. */
const LIMITE_DO_CORPO = 1_000_000;

// CORS aberto: a credencial é sempre o Bearer, nunca cookie — o claude.ai e o
// ChatGPT chamam direto do navegador.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "Authorization, Content-Type, Accept, Mcp-Protocol-Version, Mcp-Session-Id, Last-Event-ID",
  "Access-Control-Expose-Headers":
    "WWW-Authenticate, Mcp-Session-Id, Mcp-Protocol-Version",
};

function comCors(resposta: Response): Response {
  const saida = new Response(resposta.body, resposta);
  for (const [nome, valor] of Object.entries(CORS)) {
    saida.headers.set(nome, valor);
  }
  return saida;
}

function erroJsonRpc(
  status: number,
  mensagem: string,
  cabecalhos: Record<string, string> = {},
): Response {
  return Response.json(
    { jsonrpc: "2.0", error: { code: -32001, message: mensagem }, id: null },
    { status, headers: cabecalhos },
  );
}

async function tratar(request: Request): Promise<Response> {
  const tamanho = Number(request.headers.get("content-length") ?? 0);
  if (tamanho > LIMITE_DO_CORPO) {
    return comCors(erroJsonRpc(413, "Pedido grande demais."));
  }

  const autenticacao = await autenticarAgente(request);
  if (!autenticacao.ok) {
    // RFC 9728: o 401 aponta para os metadados do recurso, e é daí que o
    // agente descobre o servidor OAuth e abre a tela de conectar. A origem vem
    // do BETTER_AUTH_URL, não da requisição: atrás do proxy do Coolify a
    // `request.url` chega como `localhost:3000`, e o ChatGPT (que, ao contrário
    // do Claude, não tenta a raiz do domínio) desistia por não achar o OAuth.
    const origem = (
      process.env.BETTER_AUTH_URL ?? new URL(request.url).origin
    ).replace(/\/$/, "");
    const metadados = `${origem}/.well-known/oauth-protected-resource/api/mcp`;
    const desafio = autenticacao.tokenInvalido
      ? `Bearer error="invalid_token", resource_metadata="${metadados}"`
      : `Bearer resource_metadata="${metadados}"`;
    return comCors(
      erroJsonRpc(autenticacao.status, autenticacao.motivo, {
        "WWW-Authenticate": desafio,
      }),
    );
  }

  const servidor = criarServidorMcp(autenticacao.agente);
  const transporte = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await servidor.connect(transporte);
  try {
    return comCors(await transporte.handleRequest(request));
  } finally {
    // Sem sessão, nada sobrevive à requisição: fechar libera o servidor.
    void servidor.close().catch(() => {});
  }
}

export function OPTIONS(): Response {
  return new Response(null, { status: 204, headers: CORS });
}

export { tratar as DELETE, tratar as GET, tratar as POST };
