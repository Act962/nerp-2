// Pontos das etapas do galpão (spec 0143). Puro: usado no servidor (rota do aviso do NERP) e no navegador (efeitos).
import { z } from "zod";

export const WMS_STEPS = [
  "separacao",
  "conferencia",
  "reposicao",
  "armazenagem",
  "carregamento",
  "movimentacao",
  "inventario",
  "carregamento_carga",
  "entrega",
  "recebimento",
  "ocorrencia",
] as const;

export type WmsStep = (typeof WMS_STEPS)[number];

/** Etapas que são tarefas do WMS: só elas contam para a meta do dia. */
export const WMS_TASK_STEPS: readonly WmsStep[] = ["separacao", "conferencia", "reposicao", "armazenagem", "carregamento", "movimentacao", "inventario"];

export const WMS_DAILY_GOAL_ACTION = "wms_daily_goal";

export const WMS_STEP_LABELS: Record<WmsStep, string> = {
  separacao: "Separação concluída",
  conferencia: "Conferência concluída",
  reposicao: "Reposição concluída",
  armazenagem: "Armazenagem concluída",
  carregamento: "Carregamento concluído",
  movimentacao: "Movimentação concluída",
  inventario: "Contagem de inventário concluída",
  carregamento_carga: "Carga carregada",
  entrega: "Entrega feita",
  recebimento: "Compra recebida",
  ocorrencia: "Ocorrência registrada",
};

const WMS_STEP_POINTS: Record<WmsStep, number> = {
  separacao: 10,
  conferencia: 10,
  reposicao: 5,
  armazenagem: 5,
  carregamento: 10,
  movimentacao: 5,
  inventario: 5,
  carregamento_carga: 10,
  entrega: 15,
  recebimento: 10,
  ocorrencia: 5,
};

export function wmsStepAction(step: WmsStep): string {
  return `wms_step_${step}`;
}

export function isWmsAction(action: string): boolean {
  return action.startsWith("wms_step_") || action === WMS_DAILY_GOAL_ACTION;
}

/** Regras padrão, no mesmo formato do `DEFAULT_RULES` do Space Points (valor editável nas configurações). */
export const WMS_POINT_RULES = [
  ...WMS_STEPS.map((step) => ({
    action: wmsStepAction(step),
    label: `Galpão: ${WMS_STEP_LABELS[step].toLowerCase()}`,
    points: WMS_STEP_POINTS[step],
    cooldownHours: null as number | null,
    category: "wms",
  })),
  { action: WMS_DAILY_GOAL_ACTION, label: "Galpão: meta do dia batida", points: 50, cooldownHours: null as number | null, category: "wms" },
];

export const wmsStepPayloadSchema = z.object({
  step: z.enum(WMS_STEPS),
  refId: z.string().min(1).max(64),
  userId: z.string().min(1).max(64),
  userEmail: z.string().email().max(254).nullable().optional(),
  warehouseId: z.string().min(1).max(64).nullable().optional(),
  saleNumber: z.number().int().nullable().optional(),
  occurredAt: z.string().datetime().optional(),
});

export type WmsStepPayload = z.infer<typeof wmsStepPayloadSchema>;

export const TASK_GOAL_PER_DAY_MAX = 500;
