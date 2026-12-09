import type { Viewport } from "next";
import { Lock } from "lucide-react";

// App do promotor: mobile-first, sem sidebar/header do dashboard. Faixa com o
// cubo do NERP no topo; rodapé "Desenvolvido por Órbita Tec" + selo de segurança.
//
// Zoom desabilitado (pinch/double-tap): o app é feito pra ser operado inteiro
// com um dedo em movimento — abrir zoom sem querer atrapalha a captura de
// foto e a leitura de campos. Escopo restrito a este layout: o resto do
// sistema continua permitindo zoom.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function PromotorLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      {/* Faixa da marca: o promotor sabe em que app está, e a logo da
          empresa dele continua no cabeçalho, junto do avatar. */}
      <div className="flex justify-center border-b py-2">
        {/* biome-ignore lint/performance/noImgElement: SVG estático em /public */}
        <img
          src="/brand/nerp-logo.svg"
          alt="NERP"
          className="h-6 w-auto dark:hidden"
        />
        {/* biome-ignore lint/performance/noImgElement: SVG estático em /public */}
        <img
          src="/brand/nerp-logo-negativo.svg"
          alt="NERP"
          className="hidden h-6 w-auto dark:block"
        />
      </div>
      <main className="flex-1">{children}</main>
      <footer className="border-t px-4 py-3 text-center text-xs text-muted-foreground">
        <a
          href="https://orbitatec.com.br"
          target="_blank"
          rel="noreferrer"
          className="flex items-center justify-center gap-1.5"
        >
          <span>Desenvolvido por</span>
          {/* biome-ignore lint/performance/noImgElement: SVG estático em /public */}
          <img
            src="/brand/orbita-logo.svg"
            alt="Órbita Tec"
            className="h-4 w-auto dark:hidden"
          />
          {/* biome-ignore lint/performance/noImgElement: SVG estático em /public */}
          <img
            src="/brand/orbita-logo-branca.svg"
            alt="Órbita Tec"
            className="hidden h-4 w-auto dark:block"
          />
        </a>
        <p className="mt-1 inline-flex items-center gap-1">
          <Lock className="size-3" />
          Página Criptografada e protegida
        </p>
      </footer>
    </div>
  );
}
