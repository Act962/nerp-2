import { orpc } from "@/lib/orpc";
import { useUserStore } from "@/context/catalog/use-cart-session";
import { ORPCError } from "@orpc/client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

interface UseCustomerProps {
  subdomain: string;
  /** Só busca quando alguém diz estar logado; quem confere é o servidor. */
  enabled: boolean;
}

export function useCustomer({ subdomain, enabled }: UseCustomerProps) {
  const { data, isLoading, error } = useQuery(
    orpc.catalogSettings.getUser.queryOptions({
      input: { subdomain },
      enabled,
      retry: false,
    }),
  );
  return { data, isLoading, isSignedOut: isSignedOutError(error) };
}

/** A sessão do cliente acabou (ou nunca existiu neste aparelho). */
export const isSignedOutError = (error: unknown) =>
  error instanceof ORPCError && error.code === "FORBIDDEN";

/** Sai da conta: apaga a sessão no servidor e o cliente guardado no aparelho. */
export function useLogoutCustomer() {
  const queryClient = useQueryClient();
  const signOut = useUserStore((state) => state.signOut);
  return useMutation(
    orpc.catalogSettings.logoutCatalog.mutationOptions({
      onSuccess: () => {
        signOut();
        queryClient.removeQueries({
          queryKey: orpc.catalogSettings.getUser.key(),
        });
      },
      onError: () => toast.error("Não consegui sair. Tente de novo."),
    }),
  );
}

export function updateCustomer() {
  return useMutation(
    orpc.catalogSettings.updateCustomer.mutationOptions({
      onSuccess: () => {
        toast("Informações atualizadas!");
      },
      onError: () => {
        toast("Erro ao atualizar informações!");
      },
    }),
  );
}
