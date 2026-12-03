"use client";

import dynamic from "next/dynamic";

// Three.js só no navegador e só nesta rota: o resto do catálogo não carrega o 3D (specs/loja-3d.md, D-4).
const Store3dView = dynamic(
  () => import("./store-3d-view").then((module) => module.Store3dView),
  {
    ssr: false,
    loading: () => (
      <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900 text-sm text-white">
        Abrindo a loja…
      </div>
    ),
  },
);

export function Store3dClient({ subdomain }: { subdomain: string }) {
  return <Store3dView subdomain={subdomain} />;
}
