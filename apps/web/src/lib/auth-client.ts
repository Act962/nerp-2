import { oauthProviderClient } from "@better-auth/oauth-provider/client";
import {
  anonymousClient,
  organizationClient,
} from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient({
  // `oauthProviderClient` só age nas telas do OAuth dos agentes: anexa o
  // pedido assinado da URL às chamadas de consentimento e de continuar.
  plugins: [organizationClient(), anonymousClient(), oauthProviderClient()],
});
