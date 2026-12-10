import type { MissingField } from "@/features/products/lib/missing-filters";
import type { ProductSortKey } from "@/features/products/lib/product-list-options";
import type { ProductListFilter } from "@/features/products/server/product-list-where";
import { orpc } from "@/lib/orpc";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";
import { avisarErro } from "@/features/billing/hooks/use-limite-do-plano";

interface UseProductsProps {
  category?: string[];
  name?: string;
  sku?: string;
  search?: string;
  minValue?: string;
  maxValue?: string;
  dateInit?: Date;
  dateEnd?: Date;
  cursor?: string;
  limit?: number;
  /** Lacuna de cadastro vinda dos cards do painel. */
  missing?: MissingField;
  stock?: ProductListFilter["stock"];
  status?: ProductListFilter["status"];
  image?: ProductListFilter["image"];
  withPromotion?: boolean;
  catalog?: ProductListFilter["catalog"];
  branchCode?: string;
  sort?: ProductSortKey;
}

export function useProducts({
  cursor,
  limit = 10,
  category,
  name,
  sku,
  search,
  minValue,
  maxValue,
  dateInit,
  dateEnd,
  missing,
  stock,
  status,
  image,
  withPromotion,
  catalog,
  branchCode,
  sort,
}: UseProductsProps) {
  const { data, isLoading } = useQuery(
    orpc.products.list.queryOptions({
      input: {
        category,
        name,
        sku,
        search,
        minValue,
        maxValue,
        dateInit,
        dateEnd,
        cursor,
        limit,
        missing,
        stock,
        status,
        image,
        withPromotion,
        catalog,
        branchCode,
        sort,
      },
      // Mantém os resultados anteriores durante o refetch (busca por
      // digitação): a grade não pisca a cada tecla.
      placeholderData: keepPreviousData,
    }),
  );
  return {
    data: data?.products || [],
    totalCount: data?.totalCount,
    nextCursor: data?.nextCursor ?? null,
    hasNextPage: data?.hasNextPage ?? false,
    isLoading,
  };
}

/**
 * Grade do PDV: paginação por PÁGINA (não cursor) e ordenação que põe primeiro
 * quem começa com o termo buscado. Ver `router/products/search-pdv.ts`.
 */
export function usePdvProducts({
  search,
  categorySlug,
  page,
  pageSize = 9,
}: {
  search?: string;
  categorySlug?: string;
  page: number;
  pageSize?: number;
}) {
  const { data, isLoading } = useQuery(
    orpc.products.searchPdv.queryOptions({
      input: { search, categorySlug, page, pageSize },
      // Mantém a página anterior enquanto a nova carrega: a grade não pisca a
      // cada tecla digitada na busca.
      placeholderData: keepPreviousData,
    }),
  );

  return {
    data: data?.products ?? [],
    totalCount: data?.totalCount ?? 0,
    totalPages: data?.totalPages ?? 1,
    isLoading,
  };
}

interface useQueryProductsOfCartProps {
  subdomain: string;
  productIds: string[];
}

export function useQueryProductsOfCart({
  subdomain,
  productIds,
}: useQueryProductsOfCartProps) {
  const { data, isLoading, isSuccess } = useQuery(
    orpc.catalogSettings.listProductsOfCart.queryOptions({
      input: {
        subdomain,
        productIds,
      },
    }),
  );
  return {
    data: data?.products || [],
    isLoading,
    /** A resposta é dos ids pedidos agora (não o vazio de antes de carregar). */
    isSuccess,
  };
}

export const useCreateProduct = () => {
  const queryClient = useQueryClient();

  return useMutation(
    orpc.products.create.mutationOptions({
      onSuccess: ({ isStockIgnored }) => {
        // router.push("/produtos");
        if (isStockIgnored)
          toast.warning(
            "Produto criado com saldo zero: você não tem permissão para movimentar estoque.",
          );

        queryClient.invalidateQueries({
          queryKey: orpc.products.list.key(),
        });
      },
      onError: avisarErro,
    }),
  );
};

// Atualiza um patch (isActive / trackStock / showInCatalog) em vários
// produtos de uma vez. Usado pela toolbar de seleção em /produtos.
export const useBulkUpdateProducts = () => {
  const queryClient = useQueryClient();

  return useMutation(
    orpc.products.bulkUpdate.mutationOptions({
      onSuccess: (data) => {
        queryClient.invalidateQueries({
          queryKey: orpc.products.list.key(),
        });
        toast.success(
          data.updated === 1
            ? "1 produto atualizado"
            : `${data.updated} produtos atualizados`,
        );
      },
      onError: avisarErro,
    }),
  );
};

// Reajuste de preço de venda em massa (percentual sobre a venda ou margem
// sobre o custo). Toast e fechamento da janela ficam no componente.
export const useBulkAdjustProductPrice = () => {
  const queryClient = useQueryClient();
  return useMutation(
    orpc.products.bulkAdjustPrice.mutationOptions({
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: orpc.products.list.key() });
        queryClient.invalidateQueries({ queryKey: orpc.products.get.key() });
      },
    }),
  );
};

export function useSetProductThumbnail() {
  const queryClient = useQueryClient();
  return useMutation(
    orpc.products.setThumbnail.mutationOptions({
      onSuccess: () => {
        toast.success("Foto salva");
        queryClient.invalidateQueries({ queryKey: orpc.products.list.key() });
        queryClient.invalidateQueries({ queryKey: orpc.products.get.key() });
        queryClient.invalidateQueries({
          queryKey: orpc.products.gapsSummary.key(),
        });
      },
      onError: avisarErro,
    }),
  );
}

export function useRemoveProductBackground() {
  const queryClient = useQueryClient();
  return useMutation(
    orpc.products.removeBackground.mutationOptions({
      onSuccess: (result) => {
        // `applied: false` não é erro — o motor achou o fundo pouco confiável e
        // preservou a foto original de propósito. Dizer "pronto" aqui faria o
        // usuário achar que deu certo e seguir com a imagem intacta.
        if (result.applied) toast.success("Fundo removido");
        else
          toast.warning(result.reason ?? "Não consegui recortar com segurança");
        queryClient.invalidateQueries({ queryKey: orpc.products.list.key() });
        queryClient.invalidateQueries({ queryKey: orpc.products.get.key() });
      },
      onError: avisarErro,
    }),
  );
}
