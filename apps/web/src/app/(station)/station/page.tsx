import type { Metadata } from "next";
import { StationClient } from "@/features/station/components/station-client";
import { requireAuth, requirePermission } from "@/lib/auth-utils";

export const metadata: Metadata = { title: "Station" };

// Station do NERP em tela cheia, fora do layout com menu (spec station.md, RF-1). Sem a permissão `station`, o
// `requirePermission` leva à primeira página liberada ou a "/sem-acesso".
export default async function StationPage() {
  await requirePermission("station");
  const session = await requireAuth();
  return <StationClient userId={session.user.id} />;
}
