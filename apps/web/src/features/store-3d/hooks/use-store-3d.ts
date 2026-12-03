import { orpc } from "@/lib/orpc";
import { useQuery } from "@tanstack/react-query";

// Loja 3D do catálogo (specs/loja-3d.md): pública, lida pelo subdomínio do catálogo.
export function useStore3d(subdomain: string) {
  return useQuery({
    ...orpc.catalogSettings.store3d.queryOptions({ input: { subdomain } }),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
}
