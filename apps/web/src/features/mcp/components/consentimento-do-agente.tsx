"use client";

import { BotIcon, Building2Icon, CheckIcon } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { authClient } from "@/lib/auth-client";
import { useResumoDaConexao } from "../hooks/use-agentes";

// Tela "Conectar ao NERP" do OAuth dos agentes. O Better Auth chega aqui com o
// pedido assinado na URL; o `oauthProviderClient` do authClient o anexa ao
// POST de consentimento. Permitir ou cancelar devolve a pessoa ao agente.

const PODE = [
  "Ler e alterar dados do NERP nos módulos que você já pode abrir em cada empresa",
  "Agir em seu nome: o que ele fizer fica registrado como feito por você",
];

export function ConsentimentoDoAgente() {
  const params = useSearchParams();
  const clientId = params.get("client_id");
  const { data, isPending, error } = useResumoDaConexao(clientId);
  const [enviando, setEnviando] = useState<"permitir" | "cancelar" | null>(
    null,
  );

  const responder = async (aceitar: boolean) => {
    setEnviando(aceitar ? "permitir" : "cancelar");
    const { data: resposta, error: falha } = await authClient.oauth2.consent({
      accept: aceitar,
    });
    if (falha || !resposta?.url) {
      setEnviando(null);
      toast.error(falha?.message ?? "Não foi possível concluir a conexão.");
      return;
    }
    window.location.assign(resposta.url);
  };

  if (!clientId || error) {
    return (
      <Card>
        <CardHeader className="text-center">
          <CardTitle className="text-xl">Pedido inválido</CardTitle>
          <CardDescription>
            {error?.message ?? "Este pedido de conexão não é válido."} Volte ao
            agente e tente conectar de novo.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  if (isPending || !data) {
    return (
      <Card>
        <CardContent className="flex flex-col gap-3 py-6">
          <Skeleton className="h-6 w-3/4 self-center" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-10 w-full" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="items-center text-center">
        <div className="mx-auto mb-2 flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
          <BotIcon className="size-6" />
        </div>
        <CardTitle className="text-xl">
          {data.agente.nome} quer acessar o NERP
        </CardTitle>
        <CardDescription>
          Confira as empresas e o que ele vai poder fazer antes de permitir.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex items-start gap-3 rounded-lg border p-3">
          <Building2Icon className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
          <div className="flex min-w-0 flex-col gap-0.5">
            <p className="text-xs text-muted-foreground">
              {data.empresas.length === 1
                ? "Empresa"
                : `Todas as suas ${data.empresas.length} empresas`}
            </p>
            {data.empresas.map((empresa) => (
              <p key={empresa.id} className="truncate font-medium">
                {empresa.nome}
              </p>
            ))}
            {data.empresas.length > 1 && (
              <p className="text-xs text-muted-foreground">
                O agente pergunta em qual empresa agir quando você não disser.
              </p>
            )}
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">O agente vai poder:</p>
          <ul className="flex flex-col gap-1.5">
            {PODE.map((item) => (
              <li key={item} className="flex gap-2 text-sm">
                <CheckIcon className="mt-0.5 size-4 shrink-0 text-primary" />
                {item}
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted-foreground">
            Ele não poderá excluir dados, mexer em membros e permissões nem
            trocar sua senha. Você desconecta quando quiser em Configurações ›
            Agentes de IA.
          </p>
        </div>
        {data.agente.dominio && (
          <p className="text-xs text-muted-foreground">
            Depois, você volta para{" "}
            <span className="font-medium">{data.agente.dominio}</span>.
          </p>
        )}
      </CardContent>
      <CardFooter className="flex gap-2">
        <Button
          variant="outline"
          className="flex-1"
          disabled={enviando !== null}
          onClick={() => responder(false)}
        >
          Cancelar
        </Button>
        <Button
          className="flex-1"
          disabled={enviando !== null}
          onClick={() => responder(true)}
        >
          {enviando === "permitir" ? "Conectando…" : "Permitir"}
        </Button>
      </CardFooter>
    </Card>
  );
}
