import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { getOccurrenceAccess } from "@/features/wms/adapters/nativo/ocorrencias-leitura";
import { MOTIVOS_DE_FALTA } from "@/features/wms/domain/pedido-da-loja";
import {
  conferirItem,
  devolverPedido,
  entregarPedido,
  indicadoresDaLoja,
  listarPedidosDaLoja,
  pegarPedido,
  separarItem,
} from "@/features/wms/server/pedidos-da-loja";
import { requireMemberPermission } from "@/lib/org-access";
import { z } from "zod";

// Separação de pedidos online na loja (spec station-separacao-de-pedidos, etapa 1). Regras em
// `features/wms/server/pedidos-da-loja.ts`; aqui só a entrada, a empresa da sessão e a permissão de tarefas.

const STORE_ORDER_PERMISSION = ["estoque-entregar"] as const;

const escopoDe = (context: { org: { id: string }; user: { id: string } }) => ({
  organizationId: context.org.id,
  userId: context.user.id,
});

const p = base.use(requireAuthMiddleware).use(requireOrgMiddleware);
const stage = z.enum(["SEPARACAO", "CONFERENCIA"]);
const quantity = z.number().min(0).max(1_000_000);

export const listStoreOrders = p
  .input(z.object({}))
  .handler(async ({ context }) => {
    await requireMemberPermission(context, STORE_ORDER_PERMISSION);
    const [queue, access] = await Promise.all([
      listarPedidosDaLoja(escopoDe(context)),
      getOccurrenceAccess(context.org.id, context.user.id),
    ]);
    return { ...queue, isManager: access.canDecide };
  });

export const claimStoreOrder = p
  .input(
    z.object({
      saleId: z.string(),
      stage,
      reason: z.string().trim().max(500).nullable().optional(),
    }),
  )
  .handler(async ({ input, context }) => {
    await requireMemberPermission(context, STORE_ORDER_PERMISSION);
    await pegarPedido(escopoDe(context), input);
    return { saleId: input.saleId };
  });

export const releaseStoreOrder = p
  .input(z.object({ saleId: z.string(), stage }))
  .handler(async ({ input, context }) => {
    await requireMemberPermission(context, STORE_ORDER_PERMISSION);
    await devolverPedido(escopoDe(context), input);
    return { saleId: input.saleId };
  });

export const pickStoreOrderItem = p
  .input(
    z.object({
      taskId: z.string(),
      doneQuantity: quantity,
      reason: z.enum(MOTIVOS_DE_FALTA).nullable().optional(),
      scannedBarcode: z.string().trim().max(60).nullable().optional(),
    }),
  )
  .handler(async ({ input, context }) => {
    await requireMemberPermission(context, STORE_ORDER_PERMISSION);
    await separarItem(escopoDe(context), input);
    return { taskId: input.taskId };
  });

export const checkStoreOrderItem = p
  .input(
    z.object({
      taskId: z.string(),
      doneQuantity: quantity,
      notes: z.string().trim().max(500).nullable().optional(),
    }),
  )
  .handler(async ({ input, context }) => {
    await requireMemberPermission(context, STORE_ORDER_PERMISSION);
    await conferirItem(escopoDe(context), input);
    return { taskId: input.taskId };
  });

export const deliverStoreOrder = p
  .input(z.object({ saleId: z.string() }))
  .handler(async ({ input, context }) => {
    await requireMemberPermission(context, STORE_ORDER_PERMISSION);
    await entregarPedido(escopoDe(context), input.saleId);
    return { saleId: input.saleId };
  });

/** Indicadores e valores a devolver: só para o gestor (dono, administrador ou quem aprova perdas). */
export const storeOrderIndicators = p
  .input(
    z.object({ days: z.union([z.literal(7), z.literal(30), z.literal(90)]) }),
  )
  .handler(async ({ input, context, errors }) => {
    if (
      !(await getOccurrenceAccess(context.org.id, context.user.id)).canDecide
    ) {
      throw errors.FORBIDDEN({
        message: "Os indicadores da separação são só para o gestor",
      });
    }
    return indicadoresDaLoja(context.org.id, input.days);
  });
