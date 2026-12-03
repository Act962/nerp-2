import { orpc } from "@/lib/orpc";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

// Loja 3D da equipe (specs/loja-3d-equipe.md): com sessão, por loja.
export function useStaffStore3d(storeId: string, enabled = true) {
  return useQuery({
    ...orpc.store3d.staff.queryOptions({ input: { storeId } }),
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    enabled,
  });
}

/** Ficha de um produto da loja para a equipe (editor da loja): só o produto clicado. */
export function useStaffProduct(storeId: string, productId: string | null) {
  return useQuery({
    ...orpc.store3d.staffProduct.queryOptions({
      input: { storeId, productId: productId ?? "" },
    }),
    enabled: productId !== null,
    staleTime: 30_000,
  });
}

export function useRequestRestock() {
  const queryClient = useQueryClient();
  return useMutation(
    orpc.store3d.requestRestock.mutationOptions({
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: orpc.store3d.key() }),
    }),
  );
}

/** Últimas movimentações do produto (a mesma lista de Estoque → Movimentações). */
export function useProductMovements(productId: string, enabled: boolean) {
  return useQuery({
    ...orpc.stocks.list.queryOptions({
      input: { productId, offset: 1, limit: 10 },
    }),
    enabled,
  });
}

export function useSetProductImages() {
  const queryClient = useQueryClient();
  return useMutation(
    orpc.products.setImages.mutationOptions({
      // A foto nova aparece na Loja 3D e nas gôndolas do editor.
      onSuccess: () =>
        Promise.all([
          queryClient.invalidateQueries({ queryKey: orpc.store3d.key() }),
          queryClient.invalidateQueries({ queryKey: orpc.storeBuilder.key() }),
        ]),
    }),
  );
}
