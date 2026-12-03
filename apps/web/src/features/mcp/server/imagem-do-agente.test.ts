import { beforeEach, describe, expect, it, vi } from "vitest";

// O caminho até gravar é coberto sem rede nem bucket: posse, cota e R2 são
// dublês. As travas de rede têm teste próprio em `endereco-publico-seguro`.
const dubles = vi.hoisted(() => ({
  pertence: vi.fn(),
  reservar: vi.fn(),
  gravar: vi.fn(),
  enviarAoS3: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/features/uploads/server/posse", () => ({
  chavePertenceAOrg: dubles.pertence,
  prefixoDaOrg: (org: string) => `${org}/`,
}));
vi.mock("@/features/uploads/server/cota", () => ({
  reservarCotaDeUpload: dubles.reservar,
  CotaDeUploadExcedidaError: class extends Error {},
}));
vi.mock("@/lib/upload-buffer-to-r2", () => ({
  uploadBufferToR2: dubles.gravar,
}));
vi.mock("@/lib/s3-client", () => ({ S3: { send: dubles.enviarAoS3 } }));

const { chaveDaImagem, ImagemRecusadaError, tipoPelosBytes } = await import(
  "./imagem-do-agente"
);

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
const WEBP = Buffer.concat([
  Buffer.from("RIFF"),
  Buffer.alloc(4),
  Buffer.from("WEBP"),
]);

function objetoDoR2(conteudo: Buffer) {
  return {
    Body: { transformToByteArray: async () => new Uint8Array(conteudo) },
  };
}

describe("tipoPelosBytes", () => {
  it("reconhece JPG, PNG e WebP pelo conteúdo", () => {
    expect(tipoPelosBytes(JPG)).toBe("image/jpeg");
    expect(tipoPelosBytes(PNG)).toBe("image/png");
    expect(tipoPelosBytes(WEBP)).toBe("image/webp");
  });

  it("recusa HTML e SVG, mesmo com nome de imagem", () => {
    expect(tipoPelosBytes(Buffer.from("<!doctype html><html>"))).toBeNull();
    expect(tipoPelosBytes(Buffer.from("<svg xmlns="))).toBeNull();
  });
});

describe("chaveDaImagem", () => {
  beforeEach(() => {
    for (const duble of Object.values(dubles)) duble.mockReset();
  });

  it("chave do PUT: confere a posse e o conteúdo no R2", async () => {
    dubles.pertence.mockResolvedValue(true);
    dubles.enviarAoS3.mockResolvedValue(objetoDoR2(PNG));
    await expect(
      chaveDaImagem({ organizationId: "org-1", chave: "org-1/agente/a.png" }),
    ).resolves.toBe("org-1/agente/a.png");
  });

  it("chave de outra empresa é recusada sem tocar no R2", async () => {
    dubles.pertence.mockResolvedValue(false);
    await expect(
      chaveDaImagem({ organizationId: "org-1", chave: "org-2/agente/a.png" }),
    ).rejects.toBeInstanceOf(ImagemRecusadaError);
    expect(dubles.enviarAoS3).not.toHaveBeenCalled();
  });

  it("PUT que não aconteceu vira erro que diz o que fazer", async () => {
    dubles.pertence.mockResolvedValue(true);
    dubles.enviarAoS3.mockRejectedValue(new Error("NoSuchKey"));
    await expect(
      chaveDaImagem({ organizationId: "org-1", chave: "org-1/agente/a.png" }),
    ).rejects.toThrow(/não chegou/);
  });

  it("PUT de algo que não é imagem é recusado", async () => {
    dubles.pertence.mockResolvedValue(true);
    dubles.enviarAoS3.mockResolvedValue(objetoDoR2(Buffer.from("<html>")));
    await expect(
      chaveDaImagem({ organizationId: "org-1", chave: "org-1/agente/a.png" }),
    ).rejects.toThrow(/não é uma imagem/);
  });

  it("link interno é recusado antes de qualquer conexão", async () => {
    await expect(
      chaveDaImagem({
        organizationId: "org-1",
        link: "https://localhost/a.png",
      }),
    ).rejects.toThrow(/público, em https/);
    expect(dubles.reservar).not.toHaveBeenCalled();
    expect(dubles.gravar).not.toHaveBeenCalled();
  });

  it("sem fonte nenhuma, explica as opções", async () => {
    await expect(chaveDaImagem({ organizationId: "org-1" })).rejects.toThrow(
      /link https público/,
    );
  });
});
