import { base } from "@/app/middlewares/base";
import { lojaV1Schema } from "@/features/store-3d/domain/loja-v1";
import { montarLoja } from "@/features/store-3d/server/montar-loja";
import z from "zod";

// Loja 3D do catálogo (specs/loja-3d.md): pública e só de leitura, como a vitrine. Sem login (D-2).
export const store3dCatalog = base
  .route({
    method: "GET",
    summary: "Loja 3D do catálogo",
    tags: ["settings-catalog-public"],
  })
  .input(z.object({ subdomain: z.string() }))
  .output(
    z.discriminatedUnion("status", [
      z.object({ status: z.literal("ok"), loja: lojaV1Schema }),
      z.object({
        status: z.literal("indisponivel"),
        reason: z.enum(["catalogo", "desligada", "sem-mapa"]),
      }),
    ]),
  )
  .handler(async ({ input }) => {
    const result = await montarLoja(input.subdomain);
    return "loja" in result
      ? { status: "ok" as const, loja: result.loja }
      : { status: "indisponivel" as const, reason: result.indisponivel };
  });
