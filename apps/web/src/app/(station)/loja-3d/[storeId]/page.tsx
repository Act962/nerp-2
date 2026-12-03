import type { Metadata } from "next";
import { Store3dStaffClient } from "@/features/store-3d/components/store-3d-staff-client";
import { requirePermission } from "@/lib/auth-utils";

export const metadata: Metadata = { title: "Loja 3D · equipe" };

// Loja 3D da equipe (specs/loja-3d-equipe.md, D-1): estoquista e repositor, em tela cheia, com a permissão de estoque.
export default async function Store3dStaffPage({
  params,
}: {
  params: Promise<{ storeId: string }>;
}) {
  await requirePermission("estoque");
  const { storeId } = await params;
  return <Store3dStaffClient storeId={storeId} />;
}
