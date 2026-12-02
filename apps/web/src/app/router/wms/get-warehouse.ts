import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { comporGalpao } from "@/features/wms/server/compor";
import { z } from "zod";

// Galpão v1 (spec wms-p2a). Também é a leitura do Órbita Station (chave S2S, escopo `stocks:rw`): só lê.
export const getWarehouse = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({ id: z.string() }))
  .handler(async ({ input, context, errors }) => {
    const galpao = await comporGalpao(
      { organizationId: context.org.id, userId: context.user.id },
      input.id,
    );
    const snapshot = await galpao.leitura.lerGalpao(input.id);
    if (!snapshot) throw errors.NOT_FOUND({ message: "Galpão não encontrado" });
    return snapshot;
  });
