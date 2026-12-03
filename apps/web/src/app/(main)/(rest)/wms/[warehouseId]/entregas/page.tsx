import { PageHeader } from "@/components/page-header";
import { DeliveriesBoard } from "@/features/wms/components/deliveries-board";
import { requirePermission } from "@/lib/auth-utils";

export default async function Page({
  params,
}: {
  params: Promise<{ warehouseId: string }>;
}) {
  await requirePermission("estoque");
  const { warehouseId } = await params;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Entregas"
        description="Caminhão em cada doca, motorista e os pedidos de cada carga"
      />
      <DeliveriesBoard warehouseId={warehouseId} />
    </div>
  );
}
