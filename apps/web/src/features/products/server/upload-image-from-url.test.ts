import { beforeEach, describe, expect, it, vi } from "vitest";

const dubles = vi.hoisted(() => ({ baixar: vi.fn(), gravar: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/upload-buffer-to-r2", () => ({
  uploadBufferToR2: dubles.gravar,
}));
vi.mock("@/lib/baixar-imagem-publica", async (original) => ({
  ...(await original<typeof import("@/lib/baixar-imagem-publica")>()),
  baixarImagemPublica: dubles.baixar,
}));

const { DownloadRecusadoError } = await import("@/lib/baixar-imagem-publica");
const { uploadImageFromUrl } = await import("./upload-image-from-url");

describe("uploadImageFromUrl", () => {
  beforeEach(() => {
    dubles.baixar.mockReset();
    dubles.gravar.mockReset();
  });

  it("grava sob o prefixo da organização, com o tipo conferido", async () => {
    dubles.baixar.mockResolvedValue({
      conteudo: Buffer.from("x"),
      tipo: "image/webp",
    });
    const chave = await uploadImageFromUrl("https://cdn.x.com/a", "org-1");
    expect(chave).toMatch(/^org-1\/imports\/[\w-]+\.webp$/);
    expect(dubles.gravar).toHaveBeenCalledWith(
      chave,
      expect.any(Buffer),
      "image/webp",
    );
  });

  it("aceita http (catálogo de fornecedor) e limita a 5 MB", async () => {
    dubles.baixar.mockResolvedValue({
      conteudo: Buffer.from("x"),
      tipo: "image/png",
    });
    await uploadImageFromUrl("http://fornecedor.com/a.png", "org-1");
    expect(dubles.baixar.mock.calls[0][1]).toMatchObject({
      permitirHttp: true,
      maximoDeBytes: 5 * 1024 * 1024,
    });
  });

  it("recusa vira null e nada sobe ao R2", async () => {
    dubles.baixar.mockRejectedValue(
      new DownloadRecusadoError("endereço interno"),
    );
    await expect(
      uploadImageFromUrl("https://interno.x/a.png", "org-1"),
    ).resolves.toBeNull();
    expect(dubles.gravar).not.toHaveBeenCalled();
  });

  it("falha inesperada também vira null, mas vai para o log", async () => {
    dubles.baixar.mockResolvedValue({
      conteudo: Buffer.from("x"),
      tipo: "image/png",
    });
    dubles.gravar.mockRejectedValue(new Error("R2 fora"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(
      uploadImageFromUrl("https://cdn.x.com/a", "org-1"),
    ).resolves.toBeNull();
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});
