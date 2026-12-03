"use client";

import dynamic from "next/dynamic";

// Three.js só no navegador e só nesta rota (specs/loja-3d-equipe.md).
const Store3dStaffView = dynamic(
  () => import("./store-3d-view").then((module) => module.Store3dStaffView),
  {
    ssr: false,
    loading: () => (
      <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900 text-sm text-white">
        Abrindo a loja…
      </div>
    ),
  },
);

export function Store3dStaffClient({ storeId }: { storeId: string }) {
  return <Store3dStaffView storeId={storeId} />;
}
