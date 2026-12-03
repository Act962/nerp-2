// Spec estoque-seguranca-repositor, etapa 0.
import { call } from "@orpc/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/inngest/client", () => ({
  inngest: { send: vi.fn() },
  shopperPriceChanged: { create: vi.fn() },
}));

type Row = Record<string, unknown>;
const decimal = (value: number) => ({ toNumber: () => value, value });

const store = vi.hoisted(() => ({
  member: null as Row | null,
  target: null as Row | null,
  product: null as Row | null,
  stock: 10,
  /** Saldo no banco quando o outro movimento grava entre a leitura e a escrita. */
  beforeWrite: null as null | (() => void),
  count: null as Row | null,
  countOpen: true,
  movements: [] as Row[],
  updates: [] as Row[],
  deleted: [] as string[],
}));

vi.mock("@/lib/db", () => {
  const prisma = {
    member: {
      findFirst: vi.fn(async ({ where }: { where: Row }) =>
        where.userId ? store.member : store.target,
      ),
      update: vi.fn(async ({ data }: { data: Row }) => {
        store.updates.push(data);
        return {};
      }),
    },
    product: {
      findFirst: vi.fn(async ({ where }: { where: Row }) =>
        store.product && where.organizationId === store.product.organizationId
          ? { ...store.product, currentStock: decimal(store.stock) }
          : null,
      ),
      updateMany: vi.fn(async ({ where, data }: { where: Row; data: Row }) => {
        store.beforeWrite?.();
        const expected = (where.currentStock as { value: number }).value;
        if (expected !== store.stock) return { count: 0 };
        store.stock = data.currentStock as number;
        return { count: 1 };
      }),
      update: vi.fn(async ({ data }: { data: Row }) => {
        const change = data.currentStock as { increment: number };
        store.stock += change?.increment ?? 0;
        return { currentStock: decimal(store.stock) };
      }),
      delete: vi.fn(async ({ where }: { where: Row }) => {
        store.deleted.push(where.id as string);
      }),
    },
    stockMovement: {
      create: vi.fn(async ({ data }: { data: Row }) => {
        store.movements.push(data);
        return { id: `mov-${store.movements.length}` };
      }),
    },
    storeProduct: { upsert: vi.fn() },
    store: { findFirst: vi.fn(async () => ({ id: "loja" })) },
    inventoryCount: {
      findFirst: vi.fn(async () => store.count),
      updateMany: vi.fn(async () => {
        const wasOpen = store.countOpen;
        store.countOpen = false;
        return { count: wasOpen ? 1 : 0 };
      }),
    },
    inventoryCountItem: { upsert: vi.fn(async () => ({ id: "i" })) },
    $transaction: vi.fn(async (run: (tx: unknown) => unknown) => run(prisma)),
  };
  return { default: prisma };
});

vi.mock("@/app/middlewares/auth", async () => {
  const { base } = await import("@/app/middlewares/base");
  return { requireAuthMiddleware: base.middleware(({ next }) => next({})) };
});
vi.mock("@/app/middlewares/org", async () => {
  const { base } = await import("@/app/middlewares/base");
  return { requireOrgMiddleware: base.middleware(({ next }) => next({})) };
});

const { registerEntry } = await import("./register-entry");
const { registerOutput } = await import("./register-output");
const { registerAdjustment } = await import("./register-adjustment");
const { applyInventoryCount } = await import("../inventory/apply");
const { countInventoryItem } = await import("../inventory/count-item");
const { updateMemberPermissions } = await import(
  "../members/update-permissions"
);
const { setProductImages } = await import("../products/set-images");
const { deleteProduct } = await import("../products/delete");
const { setClearance } = await import("../store-inventory/rupture");
const { updateProductDimensions } = await import(
  "../planogram/update-product-dimensions"
);

// O contexto que os middlewares de verdade montam.
const run = (procedure: unknown, input: unknown, extra: Row = {}) =>
  // biome-ignore lint/suspicious/noExplicitAny: as rotas têm tipos diferentes e o contexto é simulado.
  call(procedure as any, input as any, {
    context: {
      headers: new Headers(),
      org: { id: "org-a" },
      user: { id: "eu" },
      ...extra,
    } as never,
  }) as Promise<Row>;

const as = (role: string, ...permissions: string[]) => {
  store.member = { role, permissions };
};

beforeEach(() => {
  Object.assign(store, {
    member: null,
    target: null,
    product: { id: "p1", organizationId: "org-a", name: "Arroz", images: [] },
    stock: 10,
    beforeWrite: null,
    count: null,
    countOpen: true,
    movements: [],
    updates: [],
    deleted: [],
  });
});

const entry = { productId: "p1", quantity: 2, description: "Reposição" };

describe("CA-1 e CA-2: permissões de membros", () => {
  const target = { id: "m2", userId: "outro", role: "member" };

  it("CA-1: membro comum não altera permissão, nem a própria", async () => {
    as("member", "estoque", "colaboradores");
    store.target = { ...target, userId: "eu", permissions: [] };
    await expect(
      run(updateMemberPermissions, { memberId: "m2", permissions: ["precos"] }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(store.updates).toEqual([]);
  });

  it("CA-1: administrador altera outro, mas não a si mesmo nem o dono", async () => {
    as("admin");
    store.target = { ...target, permissions: [] };
    await run(updateMemberPermissions, {
      memberId: "m2",
      permissions: ["estoque-contar"],
    });
    expect(store.updates).toEqual([{ permissions: ["estoque-contar"] }]);
    store.target = { ...target, userId: "eu", permissions: [] };
    await expect(
      run(updateMemberPermissions, { memberId: "m2", permissions: [] }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    store.target = { ...target, role: "owner", permissions: [] };
    await expect(
      run(updateMemberPermissions, { memberId: "m2", permissions: [] }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("CA-1: integração não altera permissão, nem com a chave de dono", async () => {
    as("owner");
    store.target = { ...target, permissions: [] };
    await expect(
      run(
        updateMemberPermissions,
        { memberId: "m2", permissions: ["precos"] },
        { isS2S: true },
      ),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("CA-2: salvar preserva página, ação e chave de outra versão; recusa a inventada", async () => {
    as("owner");
    store.target = {
      ...target,
      permissions: ["estoque", "caixa-abrir", "modulo-novo"],
    };
    await run(updateMemberPermissions, {
      memberId: "m2",
      permissions: ["estoque", "caixa-abrir", "modulo-novo", "produto-medir"],
    });
    expect(store.updates[0]).toEqual({
      permissions: ["estoque", "caixa-abrir", "modulo-novo", "produto-medir"],
    });
    await expect(
      run(updateMemberPermissions, { memberId: "m2", permissions: ["xpto"] }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});

describe("CA-3 a CA-5: estoque", () => {
  it("CA-3: só com a página Estoque, nada altera saldo, foto, medida ou preço", async () => {
    as("member", "estoque");
    store.count = { id: "c", status: "OPEN", name: "x", items: [] };
    const attempts = [
      run(registerEntry, entry),
      run(registerOutput, entry),
      run(registerAdjustment, {
        productId: "p1",
        countedQuantity: 1,
        description: "Contei",
      }),
      run(applyInventoryCount, { id: "c" }),
      run(setProductImages, { productId: "p1", keys: ["a"] }),
      run(updateProductDimensions, { id: "p1", widthMm: 1, heightMm: 1 }),
      run(setClearance, { storeId: "loja", barcode: "1", promotionalPrice: 1 }),
      run(deleteProduct, { productId: "p1" }),
    ];
    for (const attempt of attempts)
      await expect(attempt).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(store.stock).toBe(10);
    expect(store.movements).toEqual([]);
  });

  it("CA-3: integração não dá entrada, mesmo com escopo total", async () => {
    as("owner");
    await expect(
      run(registerEntry, entry, { isS2S: true }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("com a permissão, a entrada grava saldo e movimento", async () => {
    as("member", "estoque-movimentar");
    await run(registerEntry, entry);
    expect(store.stock).toBe(12);
    expect(store.movements[0]).toMatchObject({
      type: "ENTRADA",
      quantity: 2,
      previousStock: 10,
      newStock: 12,
      createdById: "eu",
      notes: "Reposição",
    });
  });

  it("CA-4: tipo de venda na entrada e motivo vazio são recusados antes de gravar", async () => {
    as("owner");
    await expect(
      run(registerEntry, { ...entry, type: "VENDA" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      run(registerEntry, { ...entry, description: "  " }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(store.stock).toBe(10);
  });

  it("CA-5: duas saídas de 6 com saldo 10: a que leu o saldo antigo é recusada", async () => {
    as("owner");
    store.beforeWrite = () => {
      store.beforeWrite = null;
      store.stock = 4;
    };
    await expect(
      run(registerOutput, { ...entry, quantity: 6 }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(store.stock).toBe(4);
    expect(store.movements).toEqual([]);
  });

  it("saída maior que o saldo é recusada", async () => {
    as("owner");
    await expect(
      run(registerOutput, { ...entry, quantity: 11 }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});

describe("CA-6 e CA-7: inventário", () => {
  const item = (countedById: string) => ({
    productId: "p1",
    countedById,
    countedQuantity: decimal(7),
    systemQuantity: decimal(10),
    product: { name: "Arroz", currentStock: decimal(10) },
  });
  const open = (countedById: string) => ({
    id: "c",
    status: "OPEN",
    name: "Corredor 1",
    blind: true,
    items: [item(countedById)],
  });

  it("CA-6: contagem cega não devolve saldo nem diferença", async () => {
    as("member", "estoque-contar");
    store.count = open("eu");
    const result = await run(countInventoryItem, {
      countId: "c",
      productId: "p1",
      countedQuantity: 7,
    });
    expect(result).toMatchObject({ systemQuantity: null, divergence: null });
    expect(JSON.stringify(result)).not.toContain("10");
  });

  it("CA-7: quem contou não aplica; outra pessoa aplica", async () => {
    as("member", "estoque-ajustar");
    store.count = open("eu");
    await expect(run(applyInventoryCount, { id: "c" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(store.stock).toBe(10);
    store.count = open("outro");
    await run(applyInventoryCount, { id: "c" });
    expect(store.stock).toBe(7);
  });

  it("CA-7: o dono aplica a própria só com motivo, que fica no histórico", async () => {
    as("owner");
    store.count = open("eu");
    await expect(run(applyInventoryCount, { id: "c" })).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
    await run(applyInventoryCount, { id: "c", reason: "Trabalho sozinho" });
    expect(store.movements[0].notes).toContain("Trabalho sozinho");
  });

  it("aplicar duas vezes ajusta uma só", async () => {
    as("owner");
    store.count = open("outro");
    await run(applyInventoryCount, { id: "c" });
    await expect(run(applyInventoryCount, { id: "c" })).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
    expect(store.stock).toBe(7);
  });
});

describe("CA-14: outra empresa", () => {
  it("não apaga nem movimenta produto de outra empresa", async () => {
    as("owner");
    store.product = { id: "p1", organizationId: "org-b", name: "Alheio" };
    await expect(run(deleteProduct, { productId: "p1" })).rejects.toBeTruthy();
    expect(store.deleted).toEqual([]);
    await expect(run(registerEntry, entry)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});
