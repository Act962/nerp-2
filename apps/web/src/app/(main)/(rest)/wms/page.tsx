import { PageHeader } from "@/components/page-header";
import { WmsHome } from "@/features/wms/components/wms-home";
import { requirePermission } from "@/lib/auth-utils";

export default async function Page() {
  await requirePermission("estoque");

  return (
    <div className="space-y-6">
      <PageHeader
        title="WMS"
        description="Galpões, porta-paletes e endereço de cada produto, com lote e validade"
      />
      <WmsHome />
    </div>
  );
}
