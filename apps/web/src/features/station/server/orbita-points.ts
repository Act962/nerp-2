// Pontos de quem está no Station do NERP, lidos do Space Points do Órbita (spec station-galpao.md, RF-7). É a única
// leitura que sobra entre os dois sistemas: os pontos moram lá. Assinado com a chave da integração da empresa.
import "server-only";
import { buildOrbitaHeaders } from "@/features/orbita-orders/lib/sign";
import { ORBITA_STATION_POINTS_PATH, orbitaStepKeys, resolveOrbitaBaseUrl } from "@/features/wms/server/avisar-etapa-ao-orbita";
import { decryptSecret } from "@/lib/nasa-s2s-crypto";
import { z } from "zod";

const TIMEOUT_MS = 5_000;

const summarySchema = z.object({
  totalPoints: z.number(),
  level: z.object({ name: z.string(), badgeUrl: z.string() }).nullable(),
  nextLevel: z.object({ name: z.string(), requiredPoints: z.number() }).nullable(),
  progressPct: z.number(),
  monthlyRank: z.number().nullable(),
  activitiesToday: z.number(),
  isTaskGoalReachedToday: z.boolean(),
});
const responseSchema = z.union([z.object({ status: z.literal("ok"), summary: summarySchema }), z.object({ status: z.literal("unknown_member") })]);

export type StationPoints = z.infer<typeof summarySchema>;

async function readFromKey(organizationId: string, baseUrl: string, key: { apiKey: string; secretCiphertext: string }, body: string): Promise<StationPoints | null> {
  try {
    const response = await fetch(`${baseUrl}${ORBITA_STATION_POINTS_PATH}`, {
      method: "POST",
      headers: buildOrbitaHeaders({
        apiKey: key.apiKey,
        organizationId,
        secret: decryptSecret(key.secretCiphertext),
        body,
        timestamp: Date.now().toString(),
        path: ORBITA_STATION_POINTS_PATH,
      }),
      body,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) return null;
    const parsed = responseSchema.safeParse(await response.json());
    return parsed.success && parsed.data.status === "ok" ? parsed.data.summary : null;
  } catch (error) {
    console.warn("[station/pontos] Órbita não respondeu", error instanceof Error ? error.message : error);
    return null;
  }
}

/**
 * `null`: sem Órbita ligado, pessoa sem vínculo lá, ou o Órbita não respondeu. A estação abre sem os pontos.
 * Empresa do NERP ligada a mais de uma empresa do Órbita (reconexão por outra conta): cada uma responde pela pessoa
 * dela, e vale a que tem os pontos (é onde o aviso de etapa pontuou).
 */
export async function readStationPoints(organizationId: string, user: { id: string; email: string }): Promise<StationPoints | null> {
  const baseUrl = resolveOrbitaBaseUrl();
  if (!baseUrl) return null;
  const keys = await orbitaStepKeys(organizationId);
  const body = JSON.stringify({ userId: user.id, userEmail: user.email });
  const summaries = (await Promise.all(keys.map((key) => readFromKey(organizationId, baseUrl, key, body)))).filter((summary) => summary !== null);
  return summaries.reduce<StationPoints | null>((best, summary) => (!best || summary.totalPoints > best.totalPoints ? summary : best), null);
}
