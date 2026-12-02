import type { Metadata } from "next";
import { Store3dClient } from "@/features/store-3d/components/store-3d-client";

// Loja 3D do catálogo (specs/loja-3d.md): pública, sem login, em tela cheia por cima do cabeçalho da vitrine.
export const metadata: Metadata = {
  title: "Loja 3D",
  robots: { index: false, follow: false },
};

export default async function Store3dPage({
  params,
}: {
  params: Promise<{ subdomain: string }>;
}) {
  const { subdomain } = await params;
  return <Store3dClient subdomain={subdomain} />;
}
