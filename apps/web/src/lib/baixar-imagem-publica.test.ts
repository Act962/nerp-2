import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { baixarImagemPublica, DownloadRecusadoError, tipoPelosBytes } =
  await import("./baixar-imagem-publica");

const OPCOES = {
  maximoDeBytes: 1024,
  tempoMaximoMs: 1000,
  tipos: ["image/png"] as const,
};

describe("tipoPelosBytes", () => {
  it("reconhece GIF e AVIF além de JPG, PNG e WebP", () => {
    expect(tipoPelosBytes(Buffer.from("GIF89a\0\0"))).toBe("image/gif");
    expect(
      tipoPelosBytes(Buffer.concat([Buffer.alloc(4), Buffer.from("ftypavif")])),
    ).toBe("image/avif");
  });

  it("SVG nunca passa, mesmo sendo imagem", () => {
    expect(
      tipoPelosBytes(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg">')),
    ).toBeNull();
  });
});

// Só os casos recusados ANTES de qualquer conexão: o resto depende de rede e
// é verificado contra o servidor de dev.
describe("baixarImagemPublica", () => {
  it.each([
    ["http sem permissão", "http://exemplo.com/a.png", {}],
    ["localhost", "https://localhost/a.png", {}],
    ["IP de metadados", "https://169.254.169.254/latest", {}],
    ["http para IP", "http://10.0.0.5/a.png", { permitirHttp: true }],
    [
      "http em porta estranha",
      "http://exemplo.com:8080/a.png",
      { permitirHttp: true },
    ],
  ])("recusa %s", async (_caso, link, extra) => {
    await expect(
      baixarImagemPublica(link, { ...OPCOES, ...extra }),
    ).rejects.toBeInstanceOf(DownloadRecusadoError);
  });
});
