"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";

export function useStoreBuilder(storeId: string) {
  return useQuery({
    ...orpc.storeBuilder.get.queryOptions({ input: { storeId } }),
    enabled: !!storeId,
    // O editor é dono do rascunho depois de abrir: refetch em segundo plano não pode trocar a cena.
    refetchOnWindowFocus: false,
  });
}

function useInvalidateBuilder() {
  const queryClient = useQueryClient();
  return () =>
    queryClient.invalidateQueries({ queryKey: orpc.storeBuilder.key() });
}

export function useSetStoreSize() {
  const invalidate = useInvalidateBuilder();
  return useMutation(
    orpc.storeBuilder.setSize.mutationOptions({ onSuccess: invalidate }),
  );
}

export function usePublishStore() {
  const invalidate = useInvalidateBuilder();
  return useMutation(
    orpc.storeBuilder.publish.mutationOptions({ onSuccess: invalidate }),
  );
}

export function useFillStore() {
  const invalidate = useInvalidateBuilder();
  return useMutation(
    orpc.storeBuilder.fillAll.mutationOptions({ onSuccess: invalidate }),
  );
}

/** Produtos para os espaços do móvel em foco (por categoria, nome ou ids). */
export function useSlotProducts(
  input: {
    categoryId: string | null;
    search: string | null;
    ids: string[] | null;
  },
  enabled = true,
) {
  return useQuery({
    ...orpc.storeBuilder.products.queryOptions({ input }),
    enabled,
    staleTime: 60_000,
    placeholderData: (previous) => previous,
  });
}
