import { orpc } from "@/lib/orpc";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export function useWarehouses() {
  return useQuery(orpc.wms.listWarehouses.queryOptions({ input: {} }));
}

export function useWarehouse(id: string) {
  return useQuery(orpc.wms.getWarehouse.queryOptions({ input: { id } }));
}

export function useWmsStores(search: string) {
  return useQuery(
    orpc.store.list.queryOptions({
      input: { search: search || undefined, page: 1, pageSize: 50 },
    }),
  );
}

export function useWmsProductSearch(query: string) {
  return useQuery({
    ...orpc.planogram.searchProducts.queryOptions({
      input: { q: query, limit: 20 },
    }),
    enabled: query.trim().length >= 2,
  });
}

function useInvalidateWms() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: orpc.wms.key() });
}

export function useSaveWarehouse() {
  const invalidate = useInvalidateWms();
  return useMutation(
    orpc.wms.saveWarehouse.mutationOptions({ onSuccess: invalidate }),
  );
}

export function useAddStreet() {
  const invalidate = useInvalidateWms();
  return useMutation(
    orpc.wms.addStreet.mutationOptions({ onSuccess: invalidate }),
  );
}

export function useAddRacks() {
  const invalidate = useInvalidateWms();
  return useMutation(
    orpc.wms.addRacks.mutationOptions({ onSuccess: invalidate }),
  );
}

export function useDeleteRack() {
  const invalidate = useInvalidateWms();
  return useMutation(
    orpc.wms.deleteRack.mutationOptions({ onSuccess: invalidate }),
  );
}

// Planta do galpão com arrastar (spec wms-planta-arrastar).
export function useSaveWarehouseAreas() {
  const invalidate = useInvalidateWms();
  return useMutation(
    orpc.wms.saveAreas.mutationOptions({ onSuccess: invalidate }),
  );
}

export function useMoveRacks() {
  const invalidate = useInvalidateWms();
  return useMutation(
    orpc.wms.moveRacks.mutationOptions({ onSuccess: invalidate }),
  );
}

export function useSetupFloorArea() {
  const invalidate = useInvalidateWms();
  return useMutation(
    orpc.wms.setupFloorArea.mutationOptions({ onSuccess: invalidate }),
  );
}

export function useDeleteStreet() {
  const invalidate = useInvalidateWms();
  return useMutation(
    orpc.wms.deleteStreet.mutationOptions({ onSuccess: invalidate }),
  );
}

export function usePutAway() {
  const invalidate = useInvalidateWms();
  return useMutation(
    orpc.wms.putAway.mutationOptions({ onSuccess: invalidate }),
  );
}

/** Spec wms-p2c: onde guardar a quantidade do produto (picking até o máximo e o resto no pulmão, ou perto do produto). */
export function useSuggestAddress(input: {
  warehouseId: string;
  productId: string | null;
  quantity: number;
}) {
  return useQuery({
    ...orpc.wms.suggestAddress.queryOptions({
      input: {
        warehouseId: input.warehouseId,
        productId: input.productId ?? "",
        quantity: input.quantity,
      },
    }),
    enabled: !!input.productId && input.quantity > 0,
  });
}

/** Spec wms-espelho-swms: atualiza o galpão espelhado com o WMS do ERP (só leitura lá). */
export function useSyncErpWarehouse() {
  const invalidate = useInvalidateWms();
  return useMutation(
    orpc.wms.syncErpWarehouse.mutationOptions({ onSuccess: invalidate }),
  );
}

export function useSetPicking() {
  const invalidate = useInvalidateWms();
  return useMutation(
    orpc.wms.setPicking.mutationOptions({ onSuccess: invalidate }),
  );
}

export function useMoveItem() {
  const invalidate = useInvalidateWms();
  return useMutation(
    orpc.wms.moveItem.mutationOptions({ onSuccess: invalidate }),
  );
}

// Entregas (spec wms-entregas): frota, motoristas e cargas nas docas.
export function useVehicles(onlyActive = false) {
  return useQuery(
    orpc.wms.listVehicles.queryOptions({ input: { onlyActive } }),
  );
}

export function useSaveVehicle() {
  const invalidate = useInvalidateWms();
  return useMutation(
    orpc.wms.saveVehicle.mutationOptions({ onSuccess: invalidate }),
  );
}

export function useSaveVehicleLook() {
  const invalidate = useInvalidateWms();
  return useMutation(
    orpc.wms.saveVehicleLook.mutationOptions({ onSuccess: invalidate }),
  );
}

export function useDrivers() {
  return useQuery(orpc.wms.listDrivers.queryOptions({ input: {} }));
}

export function useSaveDriver() {
  const invalidate = useInvalidateWms();
  return useMutation(
    orpc.wms.saveDriver.mutationOptions({ onSuccess: invalidate }),
  );
}

export function useCarriers() {
  return useQuery(
    orpc.supplier.list.queryOptions({ input: { page: 1, pageSize: 100 } }),
  );
}

export function useDeliveryLoads(warehouseId: string) {
  return useQuery({
    ...orpc.wms.listLoads.queryOptions({ input: { warehouseId } }),
    refetchInterval: 30_000,
  });
}

export function useLoadableSales(query: string, enabled: boolean) {
  return useQuery({
    ...orpc.wms.searchLoadableSales.queryOptions({ input: { query } }),
    enabled,
  });
}

export function useOpenLoad() {
  const invalidate = useInvalidateWms();
  return useMutation(
    orpc.wms.openLoad.mutationOptions({ onSuccess: invalidate }),
  );
}

export function useAddSalesToLoad() {
  const invalidate = useInvalidateWms();
  return useMutation(
    orpc.wms.addSalesToLoad.mutationOptions({ onSuccess: invalidate }),
  );
}

export function useRemoveSaleFromLoad() {
  const invalidate = useInvalidateWms();
  return useMutation(
    orpc.wms.removeSaleFromLoad.mutationOptions({ onSuccess: invalidate }),
  );
}

export function useAdvanceLoad() {
  const invalidate = useInvalidateWms();
  return useMutation(
    orpc.wms.advanceLoad.mutationOptions({ onSuccess: invalidate }),
  );
}

export function useCancelLoad() {
  const invalidate = useInvalidateWms();
  return useMutation(
    orpc.wms.cancelLoad.mutationOptions({ onSuccess: invalidate }),
  );
}

export function useOccurrences(
  warehouseId: string,
  status: "OPEN" | "DESCARTADA" | "RECUPERADA" | "CANCELADA",
) {
  return useQuery(
    orpc.wms.listOccurrences.queryOptions({ input: { warehouseId, status } }),
  );
}

export function useRegisterOccurrence() {
  const invalidate = useInvalidateWms();
  return useMutation(
    orpc.wms.registerOccurrence.mutationOptions({ onSuccess: invalidate }),
  );
}

export function useRequestDiscard() {
  const invalidate = useInvalidateWms();
  return useMutation(
    orpc.wms.requestDiscard.mutationOptions({ onSuccess: invalidate }),
  );
}

export function useApproveDiscard() {
  const invalidate = useInvalidateWms();
  return useMutation(
    orpc.wms.approveDiscard.mutationOptions({ onSuccess: invalidate }),
  );
}

export function useRecoverOccurrence() {
  const invalidate = useInvalidateWms();
  return useMutation(
    orpc.wms.recoverOccurrence.mutationOptions({ onSuccess: invalidate }),
  );
}

export function useCancelOccurrence() {
  const invalidate = useInvalidateWms();
  return useMutation(
    orpc.wms.cancelOccurrence.mutationOptions({ onSuccess: invalidate }),
  );
}

export function useRegisterReturn() {
  const invalidate = useInvalidateWms();
  return useMutation(
    orpc.wms.registerReturn.mutationOptions({ onSuccess: invalidate }),
  );
}

export function useTasks(input: {
  warehouseId?: string;
  mine?: boolean;
  scope?: "OPEN" | "DONE_TODAY";
}) {
  return useQuery({
    ...orpc.wms.listTasks.queryOptions({
      input: {
        warehouseId: input.warehouseId,
        mine: input.mine ?? false,
        scope: input.scope ?? "OPEN",
      },
    }),
    refetchInterval: 20_000,
  });
}

export function useTaskProductivity(warehouseId: string, enabled: boolean) {
  return useQuery({
    ...orpc.wms.taskProductivity.queryOptions({ input: { warehouseId } }),
    enabled,
  });
}

export function useGeneratePicking() {
  const invalidate = useInvalidateWms();
  return useMutation(
    orpc.wms.generatePicking.mutationOptions({ onSuccess: invalidate }),
  );
}

export function useClaimTask() {
  const invalidate = useInvalidateWms();
  return useMutation(
    orpc.wms.claimTask.mutationOptions({ onSuccess: invalidate }),
  );
}

export function useScanTaskAddress() {
  const invalidate = useInvalidateWms();
  return useMutation(
    orpc.wms.scanTaskAddress.mutationOptions({ onSuccess: invalidate }),
  );
}

export function useCompleteTask() {
  const invalidate = useInvalidateWms();
  return useMutation(
    orpc.wms.completeTask.mutationOptions({ onSuccess: invalidate }),
  );
}

export function useReleaseTask() {
  const invalidate = useInvalidateWms();
  return useMutation(
    orpc.wms.releaseTask.mutationOptions({ onSuccess: invalidate }),
  );
}

export function useCancelTask() {
  const invalidate = useInvalidateWms();
  return useMutation(
    orpc.wms.cancelTask.mutationOptions({ onSuccess: invalidate }),
  );
}

/** Fila de pedidos online da loja (spec station-separacao-de-pedidos). Quem não tem a permissão não vê a seção. */
export function useStoreOrders() {
  return useQuery({
    ...orpc.wms.listStoreOrders.queryOptions({ input: {} }),
    refetchInterval: 20_000,
    retry: false,
  });
}

export function useStoreOrderIndicators(days: 7 | 30 | 90, enabled: boolean) {
  return useQuery({
    ...orpc.wms.storeOrderIndicators.queryOptions({ input: { days } }),
    enabled,
  });
}

export function useClaimStoreOrder() {
  const invalidate = useInvalidateWms();
  return useMutation(
    orpc.wms.claimStoreOrder.mutationOptions({ onSuccess: invalidate }),
  );
}

export function useReleaseStoreOrder() {
  const invalidate = useInvalidateWms();
  return useMutation(
    orpc.wms.releaseStoreOrder.mutationOptions({ onSuccess: invalidate }),
  );
}

export function usePickStoreOrderItem() {
  const invalidate = useInvalidateWms();
  return useMutation(
    orpc.wms.pickStoreOrderItem.mutationOptions({ onSuccess: invalidate }),
  );
}

export function useCheckStoreOrderItem() {
  const invalidate = useInvalidateWms();
  return useMutation(
    orpc.wms.checkStoreOrderItem.mutationOptions({ onSuccess: invalidate }),
  );
}

export function useDeliverStoreOrder() {
  const invalidate = useInvalidateWms();
  return useMutation(
    orpc.wms.deliverStoreOrder.mutationOptions({ onSuccess: invalidate }),
  );
}
