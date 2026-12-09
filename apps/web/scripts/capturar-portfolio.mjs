/**
 * Tira as fotos das telas do NERP que ilustram o site da raiz (`/`).
 *
 * Uso:
 *   node apps/web/scripts/capturar-portfolio.mjs --base http://localhost:3008
 *   node apps/web/scripts/capturar-portfolio.mjs --base http://localhost:3008 --login
 *
 * Sem `--login` entra numa empresa de teste (o mesmo "Começar agora" da home),
 * que não tem dado de cliente nenhum. Com `--login` abre o Chrome na tela de
 * login e espera você entrar — use só numa empresa de demonstração, porque o
 * que aparecer na foto vai para o site público.
 *
 * As fotos saem em `apps/web/public/portfolio/<nome>.webp`.
 */
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const aqui = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(aqui, "../../../e2e/package.json"));
const { chromium } = require("@playwright/test");
const sharp = createRequire(path.join(aqui, "../package.json"))("sharp");

const args = process.argv.slice(2);
const base = args[args.indexOf("--base") + 1] ?? "http://localhost:3008";
const comLogin = args.includes("--login");
const saida = path.join(aqui, "../public/portfolio");

const TELAS = [
  { nome: "dashboard", rota: "/dashboard" },
  { nome: "trade-painel", rota: "/trade/painel" },
  { nome: "books", rota: "/books" },
  { nome: "lojas", rota: "/lojas" },
  { nome: "mapa-de-campo", rota: "/trade/mapa-de-campo" },
  { nome: "planograma", rota: "/trade/planograma" },
  { nome: "forca-de-vendas", rota: "/vendas/forca-de-vendas" },
  { nome: "wms", rota: "/wms" },
  { nome: "produtos", rota: "/produtos" },
  { nome: "catalogo-promocional", rota: "/catalogo-promocional" },
  { nome: "financeiro", rota: "/financeiro" },
  { nome: "integracoes", rota: "/integracoes" },
];

const TELAS_CELULAR = [
  { nome: "app-promotor", rota: "/promotor" },
  { nome: "app-forca-de-vendas", rota: "/forca-de-vendas" },
];

async function entrarNaEmpresaDeTeste(page) {
  await page.goto(`${base}/comecar`);
  await page.getByRole("button", { name: /Atacarejos/ }).click();
  await page.getByRole("button", { name: /Continuar/ }).click();
  await page
    .getByRole("button", { name: /Criar minha empresa de teste/ })
    .click();
  await page.waitForURL(/\/dashboard/, { timeout: 120_000 });
}

async function fotografar(page, nome, rota) {
  await page
    .goto(`${base}${rota}`, { waitUntil: "networkidle", timeout: 90_000 })
    .catch(() => {});
  await page.waitForTimeout(2500);
  if (!page.url().includes(rota)) {
    console.log(`pulei ${nome}: redirecionou para ${page.url()}`);
    return;
  }
  // A faixa "empresa de teste", o Astro flutuante e os avisos não são o
  // produto: saem da foto.
  await page.evaluate(() => {
    for (const el of document.querySelectorAll("body *")) {
      const estilo = getComputedStyle(el);
      const caixa = el.getBoundingClientRect();
      // Só o que flutua no canto (Astro, toasts) — a sidebar também é fixed.
      if (
        estilo.position === "fixed" &&
        caixa.left > 300 &&
        caixa.width < 500
      ) {
        el.style.display = "none";
      }
    }
    for (const el of document.querySelectorAll("body *")) {
      if (
        el.childElementCount < 6 &&
        /empresa de teste|Bem-vindo ao nerp|Seu guia/.test(
          el.textContent ?? "",
        ) &&
        el.getBoundingClientRect().height < 260 &&
        el.getBoundingClientRect().height > 30
      ) {
        el.style.display = "none";
      }
    }
  });
  await page.waitForTimeout(400);
  const png = await page.screenshot();
  await sharp(png)
    .webp({ quality: 82 })
    .toFile(path.join(saida, `${nome}.webp`));
  console.log(`ok ${nome}`);
}

await mkdir(saida, { recursive: true });
const browser = await chromium.launch({
  channel: "chrome",
  headless: !comLogin,
});
const contexto = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1.5,
  colorScheme: "light",
});
const page = await contexto.newPage();

if (comLogin) {
  await page.goto(`${base}/login`);
  console.log("Entre na conta de demonstração no Chrome que abriu…");
  await page.waitForURL(/\/(dashboard|trade|books)/, { timeout: 600_000 });
} else {
  await entrarNaEmpresaDeTeste(page);
}

for (const t of TELAS) await fotografar(page, t.nome, t.rota);

await page.setViewportSize({ width: 390, height: 844 });
for (const t of TELAS_CELULAR) await fotografar(page, t.nome, t.rota);

await browser.close();
