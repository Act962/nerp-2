import { PageHeader } from "@/components/page-header";
import { MyTasks } from "@/features/wms/components/my-tasks";
import { StoreOrders } from "@/features/wms/components/store-orders";
import { requirePermission } from "@/lib/auth-utils";

export default async function Page() {
  await requirePermission("estoque");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Minhas tarefas"
        description="Pegue da fila, leia o QR do endereço e conclua"
      />
      <StoreOrders />
      <MyTasks />
    </div>
  );
}
