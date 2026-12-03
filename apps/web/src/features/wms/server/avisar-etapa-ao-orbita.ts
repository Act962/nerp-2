// Avisa o Órbita que uma etapa da operação terminou, para dar os pontos a quem fez (spec wms-pontos-pelo-orbita).
// Melhor esforço: roda depois do commit, sem a tela esperar, e nunca derruba a etapa.
import "server-only";
import prisma from "@/lib/db";
import { decryptSecret } from "@/lib/nasa-s2s-crypto";
import { S2S_ESCOPO_TOTAL } from "@/lib/s2s-scopes";
import { buildOrbitaHeaders } from "@/features/orbita-orders/lib/sign";
import { taskGoalOfWarehouse } from "@/features/station/server/task-goal";

export const ORBITA_WMS_STEP_PATH = "/api/integrations/nerp/wms-step";
export const ORBITA_STATION_POINTS_PATH = "/api/integrations/nerp/station-points";

// O aviso roda depois da resposta ao usuário: o tempo só limita quanto a conexão fica presa.
const TIMEOUT_MS = 8_000;
const STEP_SCOPES = ["stocks:rw", S2S_ESCOPO_TOTAL];

export const ETAPAS_COM_PONTOS = [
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

export type EtapaComPontos = (typeof ETAPAS_COM_PONTOS)[number];

export type AvisoDeEtapa = {
  organizationId: string;
  step: EtapaComPontos;
  refId: string;
  userId: string;
  warehouseId?: string | null;
  saleNumber?: number | null;
};

const ETAPA_DA_TAREFA: Record<string, EtapaComPontos> = {
  SEPARACAO: "separacao",
  CONFERENCIA: "conferencia",
  REPOSICAO: "reposicao",
  ARMAZENAGEM: "armazenagem",
  CARREGAMENTO: "carregamento",
  MOVIMENTACAO: "movimentacao",
  INVENTARIO: "inventario",
};

export function etapaDaTarefa(taskType: string): EtapaComPontos | null {
  return ETAPA_DA_TAREFA[taskType] ?? null;
}

export function resolveOrbitaBaseUrl(): string | null {
  return process.env.NASA_SYNC_BASE_URL?.replace(/\/$/, "") ?? null;
}

/**
 * Chaves da empresa que podem falar de galpão com o Órbita. Uma empresa do NERP pode estar ligada a mais de uma empresa
 * do Órbita (reconexão por outra conta): cada chave é uma empresa, e só a empresa em que a pessoa é membro responde.
 */
export async function orbitaStepKeys(organizationId: string) {
  const keys = await prisma.nasaIntegrationKey.findMany({
    where: { organizationId, revokedAt: null },
    select: { apiKey: true, secretCiphertext: true, scopes: true },
  });
  return keys.filter((candidate) => candidate.scopes.some((scope) => STEP_SCOPES.includes(scope)));
}

async function postAvisoDeEtapa(aviso: AvisoDeEtapa): Promise<void> {
  const baseUrl = resolveOrbitaBaseUrl();
  if (!baseUrl) return;
  // O Órbita não pontua a mesma etapa duas vezes: tentar cada chave é seguro.
  const stepKeys = await orbitaStepKeys(aviso.organizationId);
  if (stepKeys.length === 0) return;
  const [user, taskGoalPerDay] = await Promise.all([
    prisma.user.findUnique({ where: { id: aviso.userId }, select: { email: true } }),
    // A meta do dia mora na sala do galpão do Station do NERP e vai junto, para o Órbita dar o bônus.
    aviso.warehouseId ? taskGoalOfWarehouse(aviso.organizationId, aviso.warehouseId) : Promise.resolve(undefined),
  ]);
  const body = JSON.stringify({
    step: aviso.step,
    refId: aviso.refId,
    userId: aviso.userId,
    userEmail: user?.email ?? null,
    warehouseId: aviso.warehouseId ?? null,
    saleNumber: aviso.saleNumber ?? null,
    occurredAt: new Date().toISOString(),
    ...(taskGoalPerDay !== undefined ? { taskGoalPerDay } : {}),
  });
  for (const key of stepKeys) {
    const isAwarded = await postToOrbitaKey(baseUrl, aviso, key, body);
    if (isAwarded) return;
  }
}

async function postToOrbitaKey(
  baseUrl: string,
  aviso: AvisoDeEtapa,
  key: { apiKey: string; secretCiphertext: string },
  body: string,
): Promise<boolean> {
  try {
    const response = await fetch(`${baseUrl}${ORBITA_WMS_STEP_PATH}`, {
      method: "POST",
      headers: buildOrbitaHeaders({
        apiKey: key.apiKey,
        organizationId: aviso.organizationId,
        secret: decryptSecret(key.secretCiphertext),
        body,
        timestamp: Date.now().toString(),
        path: ORBITA_WMS_STEP_PATH,
      }),
      body,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const responseText = await response.text().catch(() => "");
    if (!response.ok) {
      console.warn(
        `[wms/pontos] Órbita respondeu ${response.status} para ${aviso.step}:${aviso.refId} ${responseText.slice(0, 200)}`,
      );
      return false;
    }
    return responseText.includes('"awarded"');
  } catch (error) {
    console.warn(
      `[wms/pontos] aviso ${aviso.step}:${aviso.refId} não chegou ao Órbita`,
      error instanceof Error ? error.message : error,
    );
    return false;
  }
}

/** Dispara sem esperar: quem chama já gravou a etapa e responde ao usuário na hora. */
export function avisarEtapaAoOrbita(aviso: AvisoDeEtapa): void {
  void postAvisoDeEtapa(aviso).catch((error: unknown) => {
    console.warn(
      `[wms/pontos] aviso ${aviso.step}:${aviso.refId} não chegou ao Órbita`,
      error instanceof Error ? error.message : error,
    );
  });
}

/** Tarefa concluída: lê o tipo, o galpão e o pedido e avisa. */
export async function avisarTarefaConcluida(
  organizationId: string,
  taskId: string,
): Promise<void> {
  const task = await prisma.warehouseTask.findFirst({
    where: { id: taskId, organizationId, status: "CONCLUIDA" },
    select: {
      type: true,
      floorPlanId: true,
      assigneeId: true,
      sale: { select: { saleNumber: true } },
    },
  });
  const step = task ? etapaDaTarefa(task.type) : null;
  if (!task?.assigneeId || !step) return;
  avisarEtapaAoOrbita({
    organizationId,
    step,
    refId: taskId,
    userId: task.assigneeId,
    warehouseId: task.floorPlanId,
    saleNumber: task.sale?.saleNumber ?? null,
  });
}
