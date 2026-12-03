"use client";

import dynamic from "next/dynamic";

// Three.js e LiveKit só entram no bundle desta rota e nunca rodam no servidor (spec station.md, RF-8).
const StationView = dynamic(() => import("./station-view").then((module) => module.StationView), {
  ssr: false,
  loading: () => <div className="h-dvh w-full bg-black" />,
});

export function StationClient({ userId }: { userId: string }) {
  return <StationView userId={userId} />;
}
