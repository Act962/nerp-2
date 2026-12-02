import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { comporGalpaoPor } from "@/features/wms/server/compor";
import { z } from "zod";

// Mover entre endereços. Sem `quantity` (ou com tudo) o lote muda de lugar; com parte, divide em dois. Destino vazio de
// `toShelfId` = retirar do endereço.
export const moveItem = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      itemId: z.string(),
      toShelfId: z.string().nullable(),
      quantity: z.number().positive().optional(),
    }),
  )
  .handler(async ({ input, context }) => {
    const escopo = { organizationId: context.org.id, userId: context.user.id };
    const galpao = await comporGalpaoPor(escopo, { lotId: input.itemId });
    return galpao.comandos("enderecar").moverLote({
      lotId: input.itemId,
      toShelfId: input.toShelfId,
      quantity: input.quantity,
    });
  });
