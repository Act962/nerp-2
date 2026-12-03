"use client";

import { Building2Icon, ChevronRightIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

// Passo do OAuth dos agentes para quem está em mais de uma empresa: a conexão
// vale para UMA. Escolher ativa a empresa na sessão e retoma o fluxo
// (`/oauth2/continue` com `postLogin: true`), que segue para "Permitir".

export function EmpresaDoAgente() {
  const { data: empresas, isPending } = authClient.useListOrganizations();
  const [escolhida, setEscolhida] = useState<string | null>(null);

  const escolher = async (organizationId: string) => {
    setEscolhida(organizationId);
    const ativou = await authClient.organization.setActive({ organizationId });
    if (ativou.error) {
      setEscolhida(null);
      toast.error(
        ativou.error.message ?? "Não foi possível escolher a empresa.",
      );
      return;
    }
    const { data, error } = await authClient.oauth2.continue({
      postLogin: true,
    });
    if (error || !data?.url) {
      setEscolhida(null);
      toast.error(error?.message ?? "Não foi possível seguir com a conexão.");
      return;
    }
    window.location.assign(data.url);
  };

  return (
    <Card>
      <CardHeader className="text-center">
        <CardTitle className="text-xl">
          Conectar o agente a qual empresa?
        </CardTitle>
        <CardDescription>
          O agente vai trabalhar só na empresa escolhida. Para usar em outra,
          conecte de novo.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {isPending &&
          ["a", "b"].map((chave) => (
            <Skeleton key={chave} className="h-14 w-full" />
          ))}
        {empresas?.map((empresa) => (
          <button
            key={empresa.id}
            type="button"
            disabled={escolhida !== null}
            onClick={() => escolher(empresa.id)}
            className={cn(
              "flex items-center gap-3 rounded-lg border p-3 text-left transition-colors hover:bg-accent disabled:opacity-60",
              escolhida === empresa.id && "border-primary bg-accent",
            )}
          >
            <Building2Icon className="size-5 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate font-medium">
              {empresa.name}
            </span>
            <ChevronRightIcon className="size-4 text-muted-foreground" />
          </button>
        ))}
      </CardContent>
    </Card>
  );
}
