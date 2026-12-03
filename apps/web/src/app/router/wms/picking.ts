import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { comporGalpao, comporGalpaoPor } from "@/features/wms/server/compor";
import { z } from "zod";

// Endereçamento variável ou misto (spec wms-p2c). Regras em `domain/enderecamento.ts`; gravação no adapter.

/** Onde guardar: no misto, o picking do produto até o máximo e o resto no pulmão; no variável, perto do produto. */
export const suggestAddress = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      warehouseId: z.string(),
      productId: z.string(),
      quantity: z.number().positive().max(1_000_000),
    }),
  )
  .handler(async ({ input, context }) => {
    const galpao = await comporGalpao(
      { organizationId: context.org.id, userId: context.user.id },
      input.warehouseId,
    );
    const suggestions = await galpao
      .comandos("enderecar")
      .sugerirEnderecos(input.warehouseId, input.productId, input.quantity);
    return { suggestions };
  });

/** Produto fixo, mínimo e máximo do endereço de picking. É estrutura do galpão: só no WMS do próprio NERP. */
export const setPicking = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      shelfId: z.string(),
      fixedProductId: z.string().nullable(),
      minQty: z.number().min(0).max(1_000_000).nullable(),
      maxQty: z.number().positive().max(1_000_000).nullable(),
    }),
  )
  .handler(async ({ input, context }) => {
    const escopo = { organizationId: context.org.id, userId: context.user.id };
    const galpao = await comporGalpaoPor(escopo, { shelfId: input.shelfId });
    await galpao.comandos("estrutura").definirPicking(input);
    return { ok: true };
  });
