import { redirect } from "next/navigation";

// O editor foi para a tela cheia (junto da Loja 3D); o endereço antigo continua valendo.
export default async function MontarLojaRedirect({
  params,
}: {
  params: Promise<{ storeId: string }>;
}) {
  const { storeId } = await params;
  redirect(`/loja-3d/${storeId}/montar`);
}
