// Preferências do visitante da Loja 3D, só no aparelho (specs/loja-3d.md, D-2): o avatar e se já viu o passo a passo.
// O avatar do visitante nunca vai ao servidor.
import {
  avatarLookSchema,
  leadLook,
  type AvatarLook,
} from "@/features/station/lib/avatar-look";

const prefix = (subdomain: string) => `loja-3d:${subdomain}`;

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Aparelho sem armazenamento (aba anônima): o visitante só refaz a escolha da próxima vez.
  }
}

/** Visitante sem avatar salvo ganha um visual de cliente, sorteado uma vez e guardado. */
export function readVisitorLook(subdomain: string): AvatarLook {
  const saved = read(`${prefix(subdomain)}:avatar`);
  if (saved) {
    try {
      const parsed = avatarLookSchema.safeParse(JSON.parse(saved));
      if (parsed.success) return parsed.data;
    } catch {
      // Valor estragado: cai no sorteio abaixo.
    }
  }
  let visitorId = read(`${prefix(subdomain)}:visitor`);
  if (!visitorId) {
    visitorId = Math.random().toString(36).slice(2);
    write(`${prefix(subdomain)}:visitor`, visitorId);
  }
  return leadLook(visitorId);
}

export function saveVisitorLook(subdomain: string, look: AvatarLook) {
  write(`${prefix(subdomain)}:avatar`, JSON.stringify(look));
}

export function hasSeenOnboarding(subdomain: string): boolean {
  return read(`${prefix(subdomain)}:tour`) === "1";
}

export function markOnboardingSeen(subdomain: string) {
  write(`${prefix(subdomain)}:tour`, "1");
}
