import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { sincronizarEspelho } from "@/features/wms/adapters/espelho-erp/sincronizar";
import { z } from "zod";

// Galpão espelhado do ERP (spec wms-espelho-swms): lê o WMS do cliente pelo mapeamento de banco (só SELECT) e
// atualiza o espelho. As medidas físicas são de quem sincroniza: o ERP não tem posição nem tamanho de porta-palete.
export const syncErpWarehouse = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      warehouseId: z.string(),
      positionWidthMm: z.number().int().min(500).max(5_000),
      depthMm: z.number().int().min(500).max(3_000),
      levelHeightMm: z.number().int().min(300).max(5_000),
      aisleMm: z.number().int().min(1_000).max(10_000),
      ladosOpostos: z.boolean().default(false),
      redesenhar: z.boolean().default(false),
    }),
  )
  .handler(async ({ input, context }) => {
    const { warehouseId, ladosOpostos, redesenhar, ...medidas } = input;
    return sincronizarEspelho(
      { organizationId: context.org.id, userId: context.user.id },
      warehouseId,
      medidas,
      { ladosOpostos, redesenhar },
    );
  });
