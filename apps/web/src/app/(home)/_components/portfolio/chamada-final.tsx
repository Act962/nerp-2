"use client";

import { authClient } from "@/lib/auth-client";
import { ChamadaFinal } from "./integracoes";

export function ChamadaFinalComSessao() {
  const { data: sessao } = authClient.useSession();
  return <ChamadaFinal logado={Boolean(sessao?.user)} />;
}
