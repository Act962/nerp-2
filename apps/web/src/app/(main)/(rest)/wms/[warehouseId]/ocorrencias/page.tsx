import { PageHeader } from "@/components/page-header";
import { OccurrencesBoard } from "@/features/wms/components/occurrences-board";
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
        title="Ocorrências"
        description="Avarias, vencidos, bloqueios e devoluções: o que está fora do disponível e as perdas aprovadas"
      />
      <OccurrencesBoard warehouseId={warehouseId} />
    </div>
  );
}
