"use client";

import { memberCan } from "@/lib/permissions";
import { useCurrentMember } from "./use-members";

/** Permissões de quem está logado, para mostrar ou esconder botões (a trava de verdade é a rota). */
export function useCan() {
  const { member, isLoading } = useCurrentMember();
  return {
    can: (...keys: string[]) => keys.some((key) => memberCan(member, key)),
    isOwner: member?.role === "owner",
    isLoading,
  };
}
