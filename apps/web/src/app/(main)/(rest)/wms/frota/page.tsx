import { PageHeader } from "@/components/page-header";
import { FleetManager } from "@/features/wms/components/fleet-manager";
import { requirePermission } from "@/lib/auth-utils";

export default async function Page() {
  await requirePermission("estoque");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Frota"
        description="Veículos da entrega (próprios ou da transportadora) e motoristas, CLT ou terceiros"
      />
      <FleetManager />
    </div>
  );
}
