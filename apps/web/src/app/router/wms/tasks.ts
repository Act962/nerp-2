import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { avisarTarefaConcluida } from "@/features/wms/server/avisar-etapa-ao-orbita";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { getOccurrenceAccess } from "@/features/wms/adapters/nativo/ocorrencias-leitura";
import {
  listarTarefas,
  produtividade,
} from "@/features/wms/adapters/nativo/tarefas-leitura";
import { comporGalpao, comporGalpaoPor } from "@/features/wms/server/compor";
import prisma from "@/lib/db";
import { requireMemberPermission } from "@/lib/org-access";
import { z } from "zod";

// Tarefas de armazém (spec wms-p2a). Regras no adapter (`adapters/nativo/tarefas-comandos.ts`); aqui só a entrada, o
// galpão composto e a capacidade da origem (galpão espelhado do ERP é só leitura).

const escopoDe = (context: { org: { id: string }; user: { id: string } }) => ({
  organizationId: context.org.id,
  userId: context.user.id,
});

/** Reposição aceita quem repõe ou quem entrega; as outras tarefas são de quem trabalha no depósito. */
async function requireTaskPermission(
  context: Parameters<typeof requireMemberPermission>[0],
  taskId: string,
) {
  const task = await prisma.warehouseTask.findFirst({
    where: { id: taskId, organizationId: context.org.id },
    select: { type: true },
  });
  await requireMemberPermission(
    context,
    task?.type === "REPOSICAO"
      ? ["estoque-entregar", "estoque-repor"]
      : ["estoque-entregar"],
  );
}

/** Fila de tarefas. `mine`: só as que estão comigo. Sem galpão: de todos os galpões da empresa ("Minhas tarefas"). */
export const listTasks = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      warehouseId: z.string().optional(),
      mine: z.boolean().default(false),
      scope: z.enum(["OPEN", "DONE_TODAY"]).default("OPEN"),
    }),
  )
  .handler(async ({ input, context }) => {
    if (input.warehouseId)
      await comporGalpao(escopoDe(context), input.warehouseId);
    const [tasks, access] = await Promise.all([
      listarTarefas(context.org.id, {
        floorPlanId: input.warehouseId,
        assigneeId: input.mine ? context.user.id : undefined,
        scope: input.scope,
      }),
      getOccurrenceAccess(context.org.id, context.user.id),
    ]);
    return { tasks, userId: context.user.id, isManager: access.canDecide };
  });

/** Produtividade por pessoa: só para o gestor (dono, administrador ou quem aprova perdas). */
export const taskProductivity = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({ warehouseId: z.string() }))
  .handler(async ({ input, context, errors }) => {
    if (
      !(await getOccurrenceAccess(context.org.id, context.user.id)).canDecide
    ) {
      throw errors.FORBIDDEN({
        message: "A produtividade por pessoa é só para o gestor",
      });
    }
    await comporGalpao(escopoDe(context), input.warehouseId);
    return { people: await produtividade(context.org.id, input.warehouseId) };
  });

export const generatePicking = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({ loadId: z.string() }))
  .handler(async ({ input, context }) => {
    await requireMemberPermission(context, ["estoque-entregar"]);
    const galpao = await comporGalpaoPor(escopoDe(context), {
      deliveryLoadId: input.loadId,
    });
    return galpao.comandos("tarefas").gerarSeparacao(input.loadId);
  });

const taskInput = z.object({ taskId: z.string() });

export const claimTask = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(taskInput)
  .handler(async ({ input, context }) => {
    await requireTaskPermission(context, input.taskId);
    const galpao = await comporGalpaoPor(escopoDe(context), {
      taskId: input.taskId,
    });
    await galpao.comandos("tarefas").pegarTarefa(input.taskId);
    return { id: input.taskId };
  });

export const scanTaskAddress = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({ taskId: z.string(), address: z.string().trim().min(2).max(40) }),
  )
  .handler(async ({ input, context }) => {
    await requireTaskPermission(context, input.taskId);
    const galpao = await comporGalpaoPor(escopoDe(context), {
      taskId: input.taskId,
    });
    return galpao.comandos("tarefas").lerEndereco(input.taskId, input.address);
  });

export const completeTask = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      taskId: z.string(),
      doneQuantity: z.number().min(0).max(1_000_000),
      notes: z.string().trim().max(500).nullable().optional(),
    }),
  )
  .handler(async ({ input, context }) => {
    await requireTaskPermission(context, input.taskId);
    const galpao = await comporGalpaoPor(escopoDe(context), {
      taskId: input.taskId,
    });
    await galpao.comandos("tarefas").concluirTarefa(input);
    await avisarTarefaConcluida(context.org.id, input.taskId);
    return { id: input.taskId };
  });

export const releaseTask = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(taskInput)
  .handler(async ({ input, context }) => {
    await requireTaskPermission(context, input.taskId);
    const galpao = await comporGalpaoPor(escopoDe(context), {
      taskId: input.taskId,
    });
    await galpao.comandos("tarefas").devolverTarefa(input.taskId);
    return { id: input.taskId };
  });

export const cancelTask = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(taskInput)
  .handler(async ({ input, context }) => {
    await requireTaskPermission(context, input.taskId);
    const galpao = await comporGalpaoPor(escopoDe(context), {
      taskId: input.taskId,
    });
    await galpao.comandos("tarefas").cancelarTarefa(input.taskId);
    return { id: input.taskId };
  });
