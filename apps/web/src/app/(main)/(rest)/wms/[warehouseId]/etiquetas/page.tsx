import { AddressLabelsPrint } from "@/features/wms/components/address-labels-print";
import { requirePermission } from "@/lib/auth-utils";

export default async function Page({
  params,
}: {
  params: Promise<{ warehouseId: string }>;
}) {
  await requirePermission("estoque");
  const { warehouseId } = await params;
  return <AddressLabelsPrint warehouseId={warehouseId} />;
}
