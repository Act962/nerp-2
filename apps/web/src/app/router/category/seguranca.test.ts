// Spec estoque-seguranca-repositor, F-13: categoria só da própria empresa.
import { call } from "@orpc/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

type Row = Record<string, unknown>;
const store = vi.hoisted(() => ({
  member: null as Row | null,
  categories: [] as Row[],
}));

vi.mock("@/lib/db", () => {
  const matches = (where: Row) => (row: Row) =>
    Object.entries(where).every(([key, value]) => row[key] === value);
  return {
    default: {
      member: { findFirst: vi.fn(async () => store.member) },
      category: {
        findFirst: vi.fn(
          async ({ where }: { where: Row }) =>
            store.categories.find(matches(where)) ?? null,
        ),
        create: vi.fn(async ({ data }: { data: Row }) => {
          const row = { ...data, id: "nova" };
          store.categories.push(row);
          return row;
        }),
        update: vi.fn(async ({ where, data }: { where: Row; data: Row }) => {
          Object.assign(store.categories.find(matches(where)) ?? {}, data);
        }),
        deleteMany: vi.fn(async ({ where }: { where: Row }) => {
          const kept = store.categories.filter((row) => !matches(where)(row));
          const count = store.categories.length - kept.length;
          store.categories = kept;
          return { count };
        }),
      },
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

const { deleteCategory } = await import("./delete");
const { duplicateCategory } = await import("./duplicate");

const run = (procedure: unknown, id: string, extra: Row = {}) =>
  // biome-ignore lint/suspicious/noExplicitAny: contexto simulado.
  call(procedure as any, { id } as any, {
    context: {
      headers: new Headers(),
      org: { id: "org-a" },
      user: { id: "eu" },
      ...extra,
    } as never,
  }) as Promise<Row>;

beforeEach(() => {
  store.member = { role: "member", permissions: ["produtos"] };
  store.categories = [
    {
      id: "pai",
      organizationId: "org-a",
      name: "Mercearia",
      slug: "mercearia",
      order: 0,
      level: 0,
      parentId: null,
      path: "pai",
    },
    {
      id: "filha",
      organizationId: "org-a",
      name: "Arroz",
      slug: "arroz",
      order: 1,
      level: 1,
      parentId: "pai",
      path: "pai/filha",
    },
    {
      id: "alheia",
      organizationId: "org-b",
      name: "Outra",
      slug: "outra",
      order: 0,
      level: 0,
      parentId: null,
      path: "alheia",
    },
  ];
});

describe("categoria de outra empresa", () => {
  it.each([
    ["apagar", deleteCategory],
    ["duplicar", duplicateCategory],
  ])("%s devolve NOT_FOUND e não grava nada", async (_name, procedure) => {
    await expect(run(procedure, "alheia")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(store.categories.map((row) => row.id)).toEqual([
      "pai",
      "filha",
      "alheia",
    ]);
  });

  it("a integração também fica na empresa dela", async () => {
    await expect(
      run(deleteCategory, "alheia", { isS2S: true }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("categoria da própria empresa", () => {
  it("apaga com a permissão de produtos", async () => {
    await run(deleteCategory, "filha");
    expect(store.categories.some((row) => row.id === "filha")).toBe(false);
  });

  it("duplica com caminho próprio, no mesmo nível", async () => {
    const result = await run(duplicateCategory, "filha");
    expect(result).toEqual({ id: "nova", categoryName: "Arroz" });
    expect(store.categories.find((row) => row.id === "nova")).toMatchObject({
      organizationId: "org-a",
      level: 1,
      path: "pai/nova",
    });
  });

  it.each([
    ["apagar", deleteCategory],
    ["duplicar", duplicateCategory],
  ])("%s sem a permissão é recusado", async (_name, procedure) => {
    store.member = { role: "member", permissions: ["estoque"] };
    await expect(run(procedure, "filha")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });
});
