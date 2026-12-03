import type { Metadata } from "next";
import { StoreBuilder } from "@/features/store-builder/components/store-builder";
import { requirePermission } from "@/lib/auth-utils";

export const metadata: Metadata = { title: "Montar loja" };

// Editor 3D da loja em tela cheia, como a Loja 3D (specs/loja-3d-montar-loja.md, D-17): sem o menu e o cabeçalho do
// sistema, para caber no celular.
export default async function MontarLojaPage({
  params,
}: {
  params: Promise<{ storeId: string }>;
}) {
  await requirePermission("lojas");
  const { storeId } = await params;
  return <StoreBuilder storeId={storeId} />;
}
