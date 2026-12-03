import { PageHeader } from "@/components/page-header";
import { WarehouseTasks } from "@/features/wms/components/warehouse-tasks";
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
        title="Tarefas do galpão"
        description="Separação e conferência: fila, quem está com cada tarefa, atrasos e produtividade"
      />
      <WarehouseTasks warehouseId={warehouseId} />
    </div>
  );
}
