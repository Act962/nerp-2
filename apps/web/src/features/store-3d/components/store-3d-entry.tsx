"use client";

// Botão "Loja 3D" do catálogo (specs/loja-3d.md, RF-1): ao lado de "Ofertas" no computador; no celular, flutuando
// acima da barra de baixo, que já tem cinco itens.
import { Box } from "lucide-react";
import Link from "next/link";
import { useCatalogHref } from "@/features/storefront/lib/catalog-base";

export function Store3dEntry({
  tema,
  flutuante = false,
}: {
  tema: string;
  flutuante?: boolean;
}) {
  const href = useCatalogHref("/loja-3d");
  if (flutuante) {
    return (
      <Link
        href={href}
        className="fixed bottom-20 left-3 z-40 flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold text-white shadow-lg sm:hidden"
        style={{ backgroundColor: tema }}
      >
        <Box className="size-4" /> Loja 3D
      </Link>
    );
  }
  return (
    <Link
      href={href}
      className="flex items-center gap-2 rounded-md px-3 py-2 text-sm font-semibold hover:bg-current/10"
    >
      <Box className="size-4" /> Loja 3D
    </Link>
  );
}
