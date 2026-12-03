import prisma from "./db";

// O Better Auth (oauth-provider) grava `null` nas colunas de lista que um
// cliente não preencheu — `allowedScopes`, `contacts`, `resources`… No
// Postgres via Prisma, lista é `String[]` sem nulo: o Prisma recusa o `null`
// e o registro do agente dá 500. Esta extensão troca `null` por `[]` nessas
// colunas, só nas tabelas do OAuth e só no cliente que o Better Auth usa.

const LISTAS: Record<string, readonly string[]> = {
  oauthClient: [
    "scopes",
    "clientCredentialsScopes",
    "contacts",
    "redirectUris",
    "postLogoutRedirectUris",
    "grantTypes",
    "responseTypes",
  ],
  oauthResource: ["allowedScopes"],
  oauthRefreshToken: ["resources", "requestedUserInfoClaims", "scopes"],
  oauthAccessToken: ["resources", "requestedUserInfoClaims", "scopes"],
  oauthConsent: ["resources", "requestedUserInfoClaims", "scopes"],
};

function semListaNula(modelo: string, dados: unknown): unknown {
  const listas = LISTAS[modelo];
  if (!listas || !dados || typeof dados !== "object" || Array.isArray(dados)) {
    return dados;
  }
  const copia: Record<string, unknown> = { ...dados };
  for (const campo of listas) {
    if (campo in copia && copia[campo] === null) copia[campo] = [];
  }
  return copia;
}

function primeiraMinuscula(nome: string): string {
  return nome.charAt(0).toLowerCase() + nome.slice(1);
}

export const prismaDoAuth = prisma.$extends({
  query: {
    $allModels: {
      async create({ model, args, query }) {
        return query({
          ...args,
          data: semListaNula(primeiraMinuscula(model), args.data),
        } as typeof args);
      },
      async update({ model, args, query }) {
        return query({
          ...args,
          data: semListaNula(primeiraMinuscula(model), args.data),
        } as typeof args);
      },
      async updateMany({ model, args, query }) {
        return query({
          ...args,
          data: semListaNula(primeiraMinuscula(model), args.data),
        } as typeof args);
      },
    },
  },
});
