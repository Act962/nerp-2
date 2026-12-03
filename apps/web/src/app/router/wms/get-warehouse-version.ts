import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { comporGalpao } from "@/features/wms/server/compor";
import { z } from "zod";

// "O galpão mudou?" para o Órbita Station (chave S2S, escopo `stocks:rw`): só datas e contagens.
export const getWarehouseVersion = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({ id: z.string() }))
  .handler(async ({ input, context, errors }) => {
    const galpao = await comporGalpao(
      { organizationId: context.org.id, userId: context.user.id },
      input.id,
    );
    const result = await galpao.leitura.lerVersao(input.id);
    if (!result) throw errors.NOT_FOUND({ message: "Galpão não encontrado" });
    return result;
  });
