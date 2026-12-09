import { Open_Sans, Roboto_Slab } from "next/font/google";
import { Cabecalho } from "./_components/portfolio/cabecalho";
import { ChamadaFinalComSessao } from "./_components/portfolio/chamada-final";
import { HeroSlider } from "./_components/portfolio/hero-slider";
import { Integracoes } from "./_components/portfolio/integracoes";
import { ComoFunciona, Planos } from "./_components/portfolio/modelo";
import { Rodape } from "./_components/portfolio/rodape";
import {
  Diferenciais,
  Gatilhos,
  Numeros,
  Parceiros,
  Plataforma,
  Segmentos,
} from "./_components/portfolio/secoes";

/**
 * A raiz do `apps/web` é a porta do ERP e o portfólio do NERP.
 *
 * O site institucional da ÓRBITA HUB é outro app (`apps/site`). Aqui fica a
 * vitrine do produto, com os botões de entrar e começar que levam ao sistema.
 * As imagens das telas vêm de `scripts/capturar-portfolio.mjs`.
 */
// O mesmo par da Involves: serifada pesada nos títulos, Open Sans no texto.
const titulo = Roboto_Slab({
  subsets: ["latin"],
  weight: ["700", "800"],
  variable: "--font-portfolio-titulo",
});
const texto = Open_Sans({
  subsets: ["latin"],
  variable: "--font-portfolio-texto",
});

export default function Home() {
  return (
    <div
      className={`portfolio ${titulo.variable} ${texto.variable} min-h-svh bg-white`}
    >
      <Cabecalho />
      <main>
        <HeroSlider />
        <Parceiros />
        <ComoFunciona />
        <Planos />
        <Gatilhos />
        <Diferenciais />
        <Plataforma />
        <Segmentos />
        <Integracoes />
        <Numeros />
        <ChamadaFinalComSessao />
      </main>
      <Rodape />
    </div>
  );
}
