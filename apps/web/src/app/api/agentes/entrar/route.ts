import { NextResponse } from "next/server";

// `loginPage` do OAuth dos agentes. O Better Auth manda para cá o pedido de
// autorização assinado quando a pessoa ainda não entrou. Em vez de uma tela de
// login nova, devolvemos ao /login do app (e-mail ou Google) com a própria
// autorização como destino: com a sessão criada, ela segue para a escolha da
// empresa e o consentimento.
//
// A assinatura (`sig`/`exp`) só vale para as telas do fluxo; o /authorize
// recebe o pedido original e o valida de novo. `prompt` sai porque um
// `prompt=login` mandaria a pessoa de volta ao login para sempre.
const SO_DO_FLUXO = new Set(["sig", "exp", "prompt"]);

export function GET(request: Request): Response {
  const url = new URL(request.url);
  const pedido = new URLSearchParams();
  for (const [chave, valor] of url.searchParams) {
    if (!SO_DO_FLUXO.has(chave)) pedido.append(chave, valor);
  }
  const autorizar = `/api/auth/oauth2/authorize?${pedido.toString()}`;
  const login = new URL("/login", url.origin);
  login.searchParams.set("redirectTo", autorizar);
  return NextResponse.redirect(login);
}
