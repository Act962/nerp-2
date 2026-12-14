// sales.cancel: desfaz estoque, caixa e Financeiro, guarda quem/quando/por quê
// e só mexe em venda da própria empresa.
import { call } from "@orpc/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

type Row = Record<string, unknown>;

const db = vi.hoisted(() => {
  const state = {
    member: null as Row | null,
    sales: [] as Row[],
    ownOpenSession: null as Row | null,
    stockOut: [] as Row[],
  };
  const tx = {
    sale: { updateMany: vi.fn() },
    stockMovement: { findMany: vi.fn(), create: vi.fn() },
    product: { update: vi.fn() },
    cashMovement: { create: vi.fn() },
    paymentEntry: { updateMany: vi.fn() },
  };
  return { state, tx };
});

vi.mock("@/lib/db", () => ({
  default: {
    member: { findFirst: vi.fn(async () => db.state.member) },
    sale: {
      findFirst: vi.fn(
        async ({ where }: { where: Row }) =>
          db.state.sales.find(
            (sale) =>
              sale.id === where.id &&
              sale.organizationId === where.organizationId,
          ) ?? null,
      ),
    },
    cashSession: { findFirst: vi.fn(async () => db.state.ownOpenSession) },
    $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(db.tx)),
  },
}));
vi.mock("@/app/middlewares/auth", async () => {
  const { base } = await import("@/app/middlewares/base");
  return { requireAuthMiddleware: base.middleware(({ next }) => next({})) };
});
vi.mock("@/app/middlewares/org", async () => {
  const { base } = await import("@/app/middlewares/base");
  return { requireOrgMiddleware: base.middleware(({ next }) => next({})) };
});

const { cancelSale } = await import("./cancel");

const run = (saleId: string, reason = "venda de teste") =>
  // biome-ignore lint/suspicious/noExplicitAny: contexto simulado.
  call(cancelSale as any, { saleId, reason } as any, {
    context: {
      headers: new Headers(),
      org: { id: "org-a" },
      user: { id: "gerente" },
    } as never,
  }) as Promise<Row>;

const venda = (id: string, organizationId: string, extra: Row = {}): Row => ({
  id,
  organizationId,
  saleNumber: 10,
  status: "COMPLETED",
  cashSessionId: "caixa-da-venda",
  cashSession: { status: "OPEN" },
  fiscalDocument: null,
  cashMovements: [
    { amount: 30, paymentMethod: "DINHEIRO" },
    { amount: 46.89, paymentMethod: "PIX" },
  ],
  ...extra,
});

beforeEach(() => {
  vi.clearAllMocks();
  db.state.member = {
    id: "m1",
    role: "member",
    permissions: ["autorizar-cancelamento"],
  };
  db.state.sales = [venda("da-a", "org-a"), venda("da-b", "org-b")];
  db.state.ownOpenSession = null;
  db.tx.sale.updateMany.mockResolvedValue({ count: 1 });
  db.tx.stockMovement.findMany.mockResolvedValue([
    { productId: "picanha", quantity: 1.25 },
  ]);
  db.tx.product.update.mockResolvedValue({ currentStock: 11.25 });
});

describe("sales.cancel", () => {
  it("marca a venda com quem cancelou, quando e o motivo", async () => {
    const result = await run("da-a", "venda de teste");
    expect(result).toEqual({ saleNumber: 10 });

    const { where, data } = db.tx.sale.updateMany.mock.calls[0][0];
    expect(where).toEqual({
      id: "da-a",
      organizationId: "org-a",
      status: "COMPLETED",
    });
    expect(data).toMatchObject({
      status: "CANCELLED",
      cancelledById: "gerente",
      cancellationReason: "venda de teste",
    });
    expect(data.cancelledAt).toBeInstanceOf(Date);
  });

  it("devolve ao estoque o que a venda baixou", async () => {
    await run("da-a");
    expect(db.tx.product.update).toHaveBeenCalledWith({
      where: { id: "picanha" },
      data: { currentStock: { increment: 1.25 } },
      select: { currentStock: true },
    });
    expect(db.tx.stockMovement.create.mock.calls[0][0].data).toMatchObject({
      type: "DEVOLUCAO",
      quantity: 1.25,
      previousStock: 10,
      newStock: 11.25,
      saleId: "da-a",
    });
  });

  it("estorna cada forma no caixa da venda e cancela o Financeiro", async () => {
    await run("da-a");
    const estornos = db.tx.cashMovement.create.mock.calls.map(
      ([arg]) => arg.data,
    );
    expect(estornos).toEqual([
      expect.objectContaining({
        sessionId: "caixa-da-venda",
        type: "ESTORNO",
        amount: 30,
        paymentMethod: "DINHEIRO",
      }),
      expect.objectContaining({
        sessionId: "caixa-da-venda",
        type: "ESTORNO",
        amount: 46.89,
        paymentMethod: "PIX",
      }),
    ]);
    expect(db.tx.paymentEntry.updateMany).toHaveBeenCalledWith({
      where: {
        organizationId: "org-a",
        saleId: "da-a",
        status: { not: "CANCELLED" },
      },
      data: { status: "CANCELLED" },
    });
  });

  it("caixa da venda fechado: o estorno vai para o caixa aberto de quem cancela", async () => {
    db.state.sales = [
      venda("da-a", "org-a", { cashSession: { status: "CLOSED" } }),
    ];
    db.state.ownOpenSession = { id: "meu-caixa" };
    await run("da-a");
    expect(db.tx.cashMovement.create.mock.calls[0][0].data.sessionId).toBe(
      "meu-caixa",
    );
  });

  it("caixa da venda fechado e nenhum aberto: recusa sem mexer em nada", async () => {
    db.state.sales = [
      venda("da-a", "org-a", { cashSession: { status: "CLOSED" } }),
    ];
    await expect(run("da-a")).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(db.tx.sale.updateMany).not.toHaveBeenCalled();
  });

  it("venda de outra empresa devolve NOT_FOUND", async () => {
    await expect(run("da-b")).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(db.tx.sale.updateMany).not.toHaveBeenCalled();
  });

  it("sem a permissão de cancelamento devolve FORBIDDEN", async () => {
    db.state.member = { id: "m1", role: "member", permissions: [] };
    await expect(run("da-a")).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("venda já cancelada não estorna de novo", async () => {
    db.state.sales = [venda("da-a", "org-a", { status: "CANCELLED" })];
    await expect(run("da-a")).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(db.tx.sale.updateMany).not.toHaveBeenCalled();
  });

  it("venda com nota fiscal autorizada pede para cancelar a nota antes", async () => {
    db.state.sales = [
      venda("da-a", "org-a", { fiscalDocument: { status: "AUTHORIZED" } }),
    ];
    await expect(run("da-a")).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("exige o motivo", async () => {
    await expect(run("da-a", " ")).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
  });
});
