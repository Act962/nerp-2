// sales.get só abre venda da própria empresa (IDOR: antes a busca era só por id).
import { call } from "@orpc/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

type Row = Record<string, unknown>;
const store = vi.hoisted(() => ({ sales: [] as Row[] }));

vi.mock("@/lib/db", () => {
  const matches = (where: Row) => (row: Row) =>
    Object.entries(where).every(([key, value]) => row[key] === value);
  const find = async ({ where }: { where: Row }) =>
    store.sales.find(matches(where)) ?? null;
  return {
    default: {
      sale: { findFirst: vi.fn(find), findUnique: vi.fn(find) },
    },
  };
});
vi.mock("@/app/middlewares/auth", async () => {
  const { base } = await import("@/app/middlewares/base");
  return { requireAuthMiddleware: base.middleware(({ next }) => next({})) };
});
vi.mock("@/app/middlewares/org", async () => {
  const { base } = await import("@/app/middlewares/base");
  return { requireOrgMiddleware: base.middleware(({ next }) => next({})) };
});

const { getSale } = await import("./get");

const run = (saleId: string) =>
  // biome-ignore lint/suspicious/noExplicitAny: contexto simulado.
  call(getSale as any, { saleId } as any, {
    context: {
      headers: new Headers(),
      org: { id: "org-a" },
      user: { id: "eu" },
    } as never,
  }) as Promise<Row>;

const venda = (id: string, organizationId: string): Row => ({
  id,
  organizationId,
  saleNumber: 1,
  status: "COMPLETED",
  subtotal: 10,
  discount: 0,
  total: 10,
  paymentMethod: "DINHEIRO",
  customerId: null,
  customer: null,
  items: [],
  cancelledAt: null,
  createdAt: new Date("2026-12-01T12:00:00Z"),
});

beforeEach(() => {
  store.sales = [venda("da-a", "org-a"), venda("da-b", "org-b")];
});

describe("sales.get", () => {
  it("abre a venda da própria empresa", async () => {
    const sale = await run("da-a");
    expect(sale.id).toBe("da-a");
  });

  it("venda de outra empresa devolve NOT_FOUND", async () => {
    await expect(run("da-b")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
