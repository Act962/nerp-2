/**
 * Ficha de app do promotor: no "Adicionar à tela inicial" o celular ganha o
 * atalho com o cubo do NERP, abrindo direto em `/promotor`, em tela cheia. O
 * escopo fica em `/promotor` para o atalho não engolir o resto do ERP — mesma
 * regra do manifest da força de vendas.
 */
export function GET() {
  const manifest = {
    name: "NERP Promotor",
    short_name: "NERP Promotor",
    description: "Rota, check-in e fotos do PDV do promotor.",
    id: "/promotor",
    start_url: "/promotor",
    scope: "/promotor",
    display: "standalone",
    orientation: "portrait",
    lang: "pt-BR",
    theme_color: "#1c1c1a",
    background_color: "#ffffff",
    icons: [
      { src: "/brand/nerp-icone-192.png", sizes: "192x192", type: "image/png" },
      { src: "/brand/nerp-icone-512.png", sizes: "512x512", type: "image/png" },
      { src: "/brand/nerp-icone.svg", sizes: "any", type: "image/svg+xml" },
    ],
  };
  return new Response(JSON.stringify(manifest), {
    headers: {
      "Content-Type": "application/manifest+json",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
