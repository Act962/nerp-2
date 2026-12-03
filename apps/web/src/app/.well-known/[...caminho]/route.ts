import { auth } from "@/lib/auth";

// Descoberta OAuth dos agentes de IA, na RAIZ do domínio como as RFCs pedem:
// `/.well-known/oauth-protected-resource/api/mcp` (RFC 9728) e
// `/.well-known/oauth-authorization-server/api/auth` (RFC 8414). Quem responde
// é o próprio Better Auth (plugin `mcp`), que reconhece estes caminhos.
//
// CORS aberto: são documentos públicos, lidos pelo navegador do claude.ai e
// do ChatGPT antes de haver qualquer credencial.

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Mcp-Protocol-Version",
};

async function descoberta(request: Request): Promise<Response> {
  const resposta = await auth.handler(request);
  const comCors = new Response(resposta.body, resposta);
  for (const [nome, valor] of Object.entries(CORS)) {
    comCors.headers.set(nome, valor);
  }
  return comCors;
}

export function OPTIONS(): Response {
  return new Response(null, { status: 204, headers: CORS });
}

export { descoberta as GET, descoberta as HEAD };
