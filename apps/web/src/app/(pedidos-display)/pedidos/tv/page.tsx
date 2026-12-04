import type { Metadata } from "next";
import { TvPedidosOnline } from "@/features/pedidos/components/tv-pedidos-online";
import { requirePermission } from "@/lib/auth-utils";

export const metadata: Metadata = {
  title: "TV — pedidos da loja online",
};

// Logada, ao contrário do /painel/<org> da cozinha: aqui aparece nome e o que
// cada cliente comprou, e o slug da org é fácil de adivinhar. Fica fora do
// (main) para não herdar o menu lateral.
export default async function TvPedidosOnlinePage() {
  await requirePermission("pedidos");
  return <TvPedidosOnline />;
}
