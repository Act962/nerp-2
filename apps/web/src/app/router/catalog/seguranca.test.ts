// Cliente do catálogo: ninguém vê, altera ou compra como outra pessoa só por saber o e-mail ou o id.
import { call } from "@orpc/server";
import { compare, hash } from "bcrypt";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createCustomerSession,
  customerSessionCookie,
} from "@/features/storefront/lib/customer-session";

vi.mock("server-only", () => ({}));
vi.hoisted(() => {
  process.env.BETTER_AUTH_SECRET = "chave-de-teste";
});

type Row = Record<string, unknown>;
const store = vi.hoisted(() => ({
  cookies: new Map<string, { value: string; options: Row }>(),
  users: [] as Row[],
  updates: [] as Row[],
  sales: [] as Row[],
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    set: (name: string, value: string, options: Row) =>
      store.cookies.set(name, { value, options }),
    delete: (name: string) => store.cookies.delete(name),
  }),
}));

vi.mock("@/features/storefront/server/create-pending-sale", () => ({
  PendingSaleError: class extends Error {},
  createPendingSale: vi.fn(async (input: Row) => {
    store.sales.push(input);
    return { saleId: "s", saleNumber: 1 };
  }),
}));

vi.mock("@/lib/db", () => {
  const matches = (where: Row) => (row: Row) =>
    Object.entries(where).every(([key, value]) => row[key] === value);
  return {
    default: {
      organization: {
        findUnique: vi.fn(async ({ where }: { where: Row }) =>
          ["loja-a", "loja-b"].includes(where.subdomain as string)
            ? { id: where.subdomain === "loja-a" ? "org-a" : "org-b" }
            : null,
        ),
      },
      catalogSettings: {
        findUnique: vi.fn(async () => ({
          operationMode: "APPROVAL",
          allowOrders: true,
        })),
      },
      catalogUser: {
        findFirst: vi.fn(
          async ({ where }: { where: Row }) =>
            store.users.find(matches(where)) ?? null,
        ),
        findUnique: vi.fn(
          async ({ where }: { where: { organizationId_email: Row } }) =>
            store.users.find(matches(where.organizationId_email)) ?? null,
        ),
      },
      customer: {
        update: vi.fn(async (args: Row) => {
          store.updates.push(args);
        }),
      },
    },
  };
});

const { getUserCatalog } = await import("./get-user");
const { updateCustomer } = await import("./update-customer");
const { loginCatalog } = await import("./login");
const { logoutCatalog } = await import("./logout");
const { approvalCheckout } = await import("../checkout/approval-checkout");

const run = (procedure: unknown, input: unknown, cookie = "") =>
  // biome-ignore lint/suspicious/noExplicitAny: contexto simulado.
  call(procedure as any, input as any, {
    context: { headers: new Headers({ cookie }) } as never,
  }) as Promise<Row>;

const PASSWORD = "senha-certa-1";
const passwordHash = await hash(PASSWORD, 4);
const sessionOf = (id: string, organizationId = "org-a") =>
  `${customerSessionCookie(organizationId)}=${createCustomerSession({
    customerUserId: id,
    organizationId,
    passwordHash,
    secret: "chave-de-teste",
  })}`;

beforeEach(() => {
  store.cookies.clear();
  store.updates = [];
  store.sales = [];
  store.users = ["ana", "bia"].map((id) => ({
    id,
    organizationId: "org-a",
    email: `${id}@x.com`,
    name: id,
    passwordHash,
    customer: {
      id: `c-${id}`,
      organizationId: "org-a",
      name: id,
      document: `doc-${id}`,
      notes: "anotação interna",
      creditLimit: 900,
    },
  }));
});

describe("ver o cadastro", () => {
  it("sem sessão é recusado, mesmo sabendo o e-mail", async () => {
    await expect(
      run(getUserCatalog, { subdomain: "loja-a", email: "ana@x.com" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("com a sessão da Ana, o e-mail da Bia no pedido não muda nada", async () => {
    const result = await run(
      getUserCatalog,
      { subdomain: "loja-a", email: "bia@x.com" },
      sessionOf("ana"),
    );
    expect(JSON.stringify(result)).toContain("doc-ana");
    expect(JSON.stringify(result)).not.toContain("bia");
  });

  it("não entrega anotação interna nem crédito", async () => {
    const result = JSON.stringify(
      await run(getUserCatalog, { subdomain: "loja-a" }, sessionOf("ana")),
    );
    expect(result).not.toContain("anotação interna");
    expect(result).not.toContain("creditLimit");
  });

  it("sessão de uma loja não vale em outra", async () => {
    await expect(
      run(getUserCatalog, { subdomain: "loja-b" }, sessionOf("ana")),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("trocar a senha derruba a sessão antiga", async () => {
    store.users[0].passwordHash = "outro-hash";
    await expect(
      run(getUserCatalog, { subdomain: "loja-a" }, sessionOf("ana")),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("alterar o cadastro", () => {
  it("sem sessão nada é gravado", async () => {
    await expect(
      run(updateCustomer, {
        subdomain: "loja-a",
        email: "ana@x.com",
        name: "X",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(store.updates).toEqual([]);
  });

  it("altera só o próprio, e ignora e-mail e anotação interna", async () => {
    await run(
      updateCustomer,
      { subdomain: "loja-a", email: "bia@x.com", name: "Ana", notes: "x" },
      sessionOf("ana"),
    );
    expect(store.updates).toEqual([
      { where: { id: "c-ana" }, data: { name: "Ana" } },
    ]);
  });
});

describe("entrar e sair", () => {
  it("senha errada e e-mail inexistente dão a mesma resposta e nenhum cookie", async () => {
    const attempts = [
      { email: "ana@x.com", password: "senha-errada" },
      { email: "ninguem@x.com", password: PASSWORD },
    ];
    for (const attempt of attempts)
      await expect(
        run(loginCatalog, { ...attempt, subdomain: "loja-a" }),
      ).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: "E-mail ou senha inválidos",
      });
    expect(store.cookies.size).toBe(0);
  });

  it("entra com cookie que o JavaScript não lê, e a sessão funciona", async () => {
    expect(await compare(PASSWORD, passwordHash)).toBe(true);
    const result = await run(loginCatalog, {
      email: "ana@x.com",
      password: PASSWORD,
      subdomain: "loja-a",
    });
    expect(JSON.stringify(result)).not.toContain(passwordHash);
    const cookie = store.cookies.get(customerSessionCookie("org-a"));
    expect(cookie?.options).toMatchObject({ httpOnly: true, sameSite: "lax" });
    await run(
      getUserCatalog,
      { subdomain: "loja-a" },
      `${customerSessionCookie("org-a")}=${cookie?.value}`,
    );
    await run(logoutCatalog, { subdomain: "loja-a" });
    expect(store.cookies.size).toBe(0);
  });
});

describe("comprar", () => {
  const order = {
    domain: "loja-a",
    products: [{ id: "p", quantity: 1 }],
  };

  it("com o id de outra pessoa, a compra vai para quem está logado ou é recusada", async () => {
    await expect(
      run(approvalCheckout, { ...order, customerId: "bia" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await run(
      approvalCheckout,
      { ...order, customerId: "bia" },
      sessionOf("ana"),
    );
    expect(store.sales).toMatchObject([{ customerId: "ana" }]);
  });

  it("convidado continua comprando sem login", async () => {
    await run(approvalCheckout, { ...order, guest: { name: "Zé" } });
    expect(store.sales).toMatchObject([{ guest: { name: "Zé" } }]);
    expect(store.sales[0].customerId).toBeUndefined();
  });
});
