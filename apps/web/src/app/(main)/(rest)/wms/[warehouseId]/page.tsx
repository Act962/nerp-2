import { WarehouseView } from "@/features/wms/components/warehouse-view";
import { requirePermission } from "@/lib/auth-utils";

export default async function Page({
  params,
}: {
  params: Promise<{ warehouseId: string }>;
}) {
  await requirePermission("estoque");
  const { warehouseId } = await params;
  return <WarehouseView warehouseId={warehouseId} />;
}
