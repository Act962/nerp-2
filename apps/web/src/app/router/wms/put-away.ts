import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { comporGalpaoPor } from "@/features/wms/server/compor";
import { z } from "zod";

// Endereçar: diz em que apartamento está parte do saldo. Regra no adapter (`adapters/nativo/enderecamento.ts`).
export const putAway = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      shelfId: z.string(),
      productId: z.string(),
      quantity: z.number().positive().max(1_000_000),
      lot: z.string().trim().max(60).nullable(),
      expiresAt: z.coerce.date().nullable(),
    }),
  )
  .handler(async ({ input, context }) => {
    const escopo = { organizationId: context.org.id, userId: context.user.id };
    const galpao = await comporGalpaoPor(escopo, { shelfId: input.shelfId });
    return galpao.comandos("enderecar").enderecar(input);
  });
