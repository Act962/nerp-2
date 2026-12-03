import { auth } from "@/lib/auth";
import { deviceCanAccess } from "@/lib/device-scopes";
import { s2sPodeAcessar } from "@/lib/s2s-scopes";
import { base } from "./base";

export const requireAuthMiddleware = base.middleware(
  async ({ context, next, errors, path }) => {
    if (context.isDevice && context.deviceUser && context.deviceOrg) {
      // Autorização do terminal: fail-closed. O bearer de device só alcança as
      // procedures listadas em `device-scopes.ts` e para as quais ele tem o
      // escopo — sem isto, o token vale como o login inteiro do operador.
      if (!deviceCanAccess(path, context.deviceScopes ?? [])) {
        throw errors.FORBIDDEN({
          message: "Este dispositivo não tem permissão para esta operação",
        });
      }

      const now = new Date();
      const session = {
        id: `device-${context.deviceOrg.id}`,
        token: "device",
        userId: context.deviceUser.id,
        activeOrganizationId: context.deviceOrg.id,
        ipAddress: null,
        userAgent: null,
        expiresAt: new Date(now.getTime() + 60 * 1000),
        createdAt: now,
        updatedAt: now,
      };
      return next({
        context: {
          session,
          user: context.deviceUser,
        },
      });
    }

    if (context.isS2S && context.s2sUser && context.s2sOrg) {
      // Mesma regra do terminal: a chave de integração só alcança o que está
      // em `s2s-scopes.ts` e para o qual tem escopo. Sem isto, qualquer chave
      // válida da org valia como o login inteiro do dono.
      if (!s2sPodeAcessar(path, context.s2sScopes ?? [])) {
        throw errors.FORBIDDEN({
          message: "Esta integração não tem permissão para esta operação",
        });
      }

      const now = new Date();
      const session = {
        id: `s2s-${context.s2sOrg.id}`,
        token: "s2s",
        userId: context.s2sUser.id,
        activeOrganizationId: context.s2sOrg.id,
        ipAddress: null,
        userAgent: null,
        expiresAt: new Date(now.getTime() + 60 * 1000),
        createdAt: now,
        updatedAt: now,
      };
      return next({
        context: {
          session,
          user: context.s2sUser,
        },
      });
    }

    if (context.isAgente && context.agenteUser && context.agenteOrg) {
      const now = new Date();
      const session = {
        id: `agente-${context.agenteOrg.id}`,
        token: "agente",
        userId: context.agenteUser.id,
        activeOrganizationId: context.agenteOrg.id,
        ipAddress: null,
        userAgent: null,
        expiresAt: new Date(now.getTime() + 60 * 1000),
        createdAt: now,
        updatedAt: now,
      };
      return next({ context: { session, user: context.agenteUser } });
    }

    const sessionData = await auth.api.getSession({
      headers: context.headers,
    });

    if (!sessionData?.session || !sessionData?.user) {
      throw errors.UNAUTHORIZED();
    }

    // Adds session and user to the context
    return next({
      context: {
        session: sessionData.session,
        user: sessionData.user,
      },
    });
  },
);
