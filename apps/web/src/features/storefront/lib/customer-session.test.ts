import { describe, expect, it } from "vitest";
import {
  cookieFrom,
  CUSTOMER_SESSION_SECONDS,
  createCustomerSession,
  customerSessionCookie,
  isCustomerSessionSigned,
  readCustomerSession,
} from "./customer-session";

const secret = "chave-de-teste";
const passwordHash = "hash-da-senha";
const token = createCustomerSession({
  customerUserId: "u1",
  organizationId: "org-a",
  passwordHash,
  secret,
  nowMs: 0,
});

describe("sessão do cliente do catálogo", () => {
  it("lê o próprio bilhete dentro do prazo", () => {
    expect(readCustomerSession(token, "org-a", 1)).toEqual({
      customerUserId: "u1",
    });
    expect(isCustomerSessionSigned(token, passwordHash, secret)).toBe(true);
  });

  it("vence, e não vale em outra loja", () => {
    expect(
      readCustomerSession(token, "org-a", CUSTOMER_SESSION_SECONDS * 1000),
    ).toBeNull();
    expect(readCustomerSession(token, "org-b", 1)).toBeNull();
  });

  it("não vale adulterado, com outra chave ou depois de trocar a senha", () => {
    const [, signature] = token.split(".");
    const forged = `${Buffer.from(
      JSON.stringify({
        customerUserId: "vitima",
        organizationId: "org-a",
        expiresAtMs: 9e15,
      }),
    ).toString("base64url")}.${signature}`;
    expect(isCustomerSessionSigned(forged, passwordHash, secret)).toBe(false);
    expect(isCustomerSessionSigned(token, passwordHash, "outra")).toBe(false);
    expect(isCustomerSessionSigned(token, "senha-nova", secret)).toBe(false);
  });

  it("lixo no cookie não derruba a página", () => {
    for (const junk of [undefined, "", ".", "a.b", "%%%", "e30.x"])
      expect(readCustomerSession(junk, "org-a")).toBeNull();
    const headers = new Headers({ cookie: "a=1; catalog_session_x=%E0%A4%A" });
    expect(() => cookieFrom(headers, "catalog_session_x")).not.toThrow();
  });

  it("acha o cookie da loja certa", () => {
    const headers = new Headers({
      cookie: `catalog_session_org-b=b; ${customerSessionCookie("org-a")}=a`,
    });
    expect(cookieFrom(headers, customerSessionCookie("org-a"))).toBe("a");
    expect(cookieFrom(headers, "nada")).toBeUndefined();
  });
});
