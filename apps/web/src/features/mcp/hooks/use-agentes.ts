"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { orpc } from "@/lib/orpc";

export function useResumoDaConexao(clientId: string | null) {
  return useQuery(
    orpc.mcp.agentes.resumoDaConexao.queryOptions({
      input: { clientId: clientId ?? "" },
      enabled: Boolean(clientId),
      retry: false,
    }),
  );
}

export function useAgentes() {
  return useQuery(orpc.mcp.agentes.listar.queryOptions({ input: {} }));
}

function useInvalidarAgentes() {
  const queryClient = useQueryClient();
  return () =>
    queryClient.invalidateQueries({ queryKey: orpc.mcp.agentes.listar.key() });
}

export function useDesconectarAgente() {
  const invalidar = useInvalidarAgentes();
  return useMutation(
    orpc.mcp.agentes.desconectar.mutationOptions({
      onSuccess: () => {
        toast.success("Agente desconectado");
        invalidar();
      },
      onError: (error) => toast.error(error.message),
    }),
  );
}

// Sem toast de sucesso: a chave aparece na própria janela, que é onde a pessoa
// precisa copiá-la.
export function useCriarChaveDeAgente() {
  const invalidar = useInvalidarAgentes();
  return useMutation(
    orpc.mcp.agentes.criarChave.mutationOptions({
      onSuccess: () => invalidar(),
      onError: (error) => toast.error(error.message),
    }),
  );
}

export function useRevogarChaveDeAgente() {
  const invalidar = useInvalidarAgentes();
  return useMutation(
    orpc.mcp.agentes.revogarChave.mutationOptions({
      onSuccess: () => {
        toast.success("Chave revogada");
        invalidar();
      },
      onError: (error) => toast.error(error.message),
    }),
  );
}
