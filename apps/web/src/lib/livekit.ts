// Token do LiveKit para salas só de dados (presença do Station, spec station.md RF-6). Lido sob demanda: sem as
// variáveis o build e o resto do app seguem normais (CLAUDE.md, build sem segredos).
import "server-only";
import { AccessToken } from "livekit-server-sdk";

export function liveKitUrl(): string | null {
  return process.env.LIVEKIT_WS_URL ?? process.env.NEXT_PUBLIC_LIVEKIT_URL ?? null;
}

export function isLiveKitConfigured(): boolean {
  return Boolean(process.env.LIVEKIT_API_KEY && process.env.LIVEKIT_API_SECRET && liveKitUrl());
}

/** Só entra na sala e troca mensagens de dados: não publica áudio nem vídeo. */
export async function mintDataOnlyToken(input: { roomName: string; identity: string; name: string; ttlSeconds: number }) {
  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;
  if (!apiKey || !apiSecret) throw new Error("LIVEKIT_API_KEY/LIVEKIT_API_SECRET ausentes");
  const accessToken = new AccessToken(apiKey, apiSecret, { identity: input.identity, name: input.name, ttl: input.ttlSeconds });
  accessToken.addGrant({ roomJoin: true, room: input.roomName, canPublish: false, canSubscribe: true, canPublishData: true, canPublishSources: [] });
  return accessToken.toJwt();
}
