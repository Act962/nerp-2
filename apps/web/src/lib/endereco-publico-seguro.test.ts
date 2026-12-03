import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { EnderecoInseguroError, enderecoEhPublico, lerLinkPublico } =
  await import("./endereco-publico-seguro");

describe("lerLinkPublico", () => {
  it("aceita site público em https", () => {
    expect(
      lerLinkPublico("https://cdn.exemplo.com.br/a b/foto.png?x=1").host,
    ).toBe("cdn.exemplo.com.br");
  });

  it.each([
    ["http", "http://exemplo.com/foto.png"],
    ["IP", "https://10.0.0.5/foto.png"],
    ["IPv6", "https://[::1]/foto.png"],
    ["localhost", "https://localhost/foto.png"],
    ["domínio interno", "https://bucket.internal/foto.png"],
    ["porta", "https://exemplo.com:8443/foto.png"],
    ["usuário e senha", "https://a:b@exemplo.com/foto.png"],
    ["lixo", "não é link"],
  ])("recusa %s", (_caso, link) => {
    expect(() => lerLinkPublico(link)).toThrow(EnderecoInseguroError);
  });
});

describe("enderecoEhPublico", () => {
  it.each([
    "127.0.0.1",
    "10.1.2.3",
    "172.16.0.1",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "::1",
    "fe80::1",
    "fd00::1",
    "::ffff:127.0.0.1",
    "::ffff:a00:1",
  ])("%s é interno", (ip) => {
    expect(enderecoEhPublico(ip)).toBe(false);
  });

  it.each(["8.8.8.8", "2606:4700:4700::1111"])("%s é público", (ip) => {
    expect(enderecoEhPublico(ip)).toBe(true);
  });
});
