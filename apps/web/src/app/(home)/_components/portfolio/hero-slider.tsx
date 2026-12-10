"use client";

import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";
import Autoplay from "embla-carousel-autoplay";
import useEmblaCarousel from "embla-carousel-react";
import {
  ArrowRight,
  BookOpenCheck,
  CalendarClock,
  Camera,
  MapPin,
  ShoppingCart,
  TriangleAlert,
} from "lucide-react";
import Link from "next/link";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { CenaBook, CenaGalpao, CenaSuaMarca } from "./cenas";
import { linkFalarComEquipe } from "./contato";
import { CartaoFlutuante, MolduraCelular, MolduraNavegador } from "./molduras";

type Slide = {
  rotulo: string;
  titulo: ReactNode;
  texto: string;
  visual: ReactNode;
  /** Slide que vende o serviço leva para a conversa, não para o teste. */
  falarComEquipe?: boolean;
};

const SLIDES: Slide[] = [
  {
    rotulo: "NERP Customer",
    titulo: (
      <>
        O primeiro ERP 100% customizável que você pode{" "}
        <span className="text-yellow-400">chamar de seu</span>
      </>
    ),
    texto:
      "Montamos a plataforma com os seus processos, a sua marca, o seu domínio e integrada às ferramentas que você já usa. Operamos junto por 1 ano — depois, ela é 100% da sua empresa.",
    visual: <CenaSuaMarca />,
    falarComEquipe: true,
  },
  {
    rotulo: "Trade marketing",
    titulo: (
      <>
        Cada visita do promotor{" "}
        <span className="text-yellow-400">comprovada</span>, cada ruptura vista
        no mesmo dia
      </>
    ),
    texto:
      "Rota, check-in com GPS, foto do PDV aprovada e mapa da equipe em tempo real — com a gestão da distribuidora e o relatório da indústria no mesmo lugar.",
    visual: (
      <div className="relative">
        <MolduraNavegador
          src="/portfolio/mapa-de-campo.webp"
          alt="Mapa de campo do NERP com a equipe de promotores"
          prioridade
        />
        <MolduraCelular
          src="/portfolio/app-promotor.webp"
          alt="App do promotor"
          className="-bottom-10 -right-4 absolute w-[26%]"
        />
        <CartaoFlutuante
          icone={<MapPin className="size-4" />}
          titulo="Check-in no raio"
          detalhe="Loja 14 · 08:42"
          className="-left-4 top-[18%]"
        />
        <CartaoFlutuante
          icone={<TriangleAlert className="size-4" />}
          titulo="Ruptura detectada"
          detalhe="Café 250g · gôndola 3"
          className="bottom-[14%] left-[8%]"
          atraso={900}
        />
      </div>
    ),
  },
  {
    rotulo: "Book para a indústria",
    titulo: (
      <>
        O book do mês para a indústria,{" "}
        <span className="text-yellow-400">pronto em um clique</span>
      </>
    ),
    texto:
      "As fotos aprovadas viram um PDF por indústria, loja a loja, com selo da marca. Ninguém mais monta PowerPoint no fim do mês.",
    visual: (
      <div className="relative">
        <CenaBook />
        <CartaoFlutuante
          icone={<BookOpenCheck className="size-4" />}
          titulo="Book gerado"
          detalhe="38 lojas · 214 fotos"
          className="right-0 bottom-[12%]"
        />
        <CartaoFlutuante
          icone={<Camera className="size-4" />}
          titulo="Foto aprovada"
          detalhe="pela coordenação"
          className="top-[6%] right-[4%]"
          atraso={1200}
        />
      </div>
    ),
  },
  {
    rotulo: "Força de vendas + ERP",
    titulo: (
      <>
        O pedido sai <span className="text-yellow-400">na mesma visita</span> e
        cai direto no ERP
      </>
    ),
    texto:
      "Carteira, produto 360º, pedido, rota e chat no celular do vendedor. Do outro lado, estoque, financeiro e fiscal no mesmo sistema.",
    visual: (
      <div className="relative">
        <MolduraNavegador
          src="/portfolio/produtos.webp"
          alt="Cadastro de produtos do ERP NERP"
        />
        <MolduraCelular
          src="/portfolio/app-forca-de-vendas.webp"
          alt="App de força de vendas"
          className="-bottom-10 -right-4 absolute w-[26%]"
        />
        <CartaoFlutuante
          icone={<ShoppingCart className="size-4" />}
          titulo="Pedido recebido"
          detalhe="R$ 4.380,00 · 32 itens"
          className="-left-4 top-[22%]"
        />
      </div>
    ),
  },
  {
    rotulo: "Galpão 3D e WMS",
    titulo: (
      <>
        Cada produto <span className="text-yellow-400">no endereço certo</span>,
        cada validade no radar
      </>
    ),
    texto:
      "O galpão em 3D com rua, prédio e nível de cada pallet. A cor mostra o que vence primeiro, o alerta mostra o picking que zerou e a separação segue FEFO sozinha.",
    visual: (
      <div className="relative">
        <CenaGalpao />
        <CartaoFlutuante
          icone={<MapPin className="size-4" />}
          titulo="Café 250g · 48 cx"
          detalhe="Rua 02 · Prédio 04 · Nível 2"
          className="-left-4 top-[16%]"
        />
        <CartaoFlutuante
          icone={<TriangleAlert className="size-4" />}
          titulo="Ruptura no picking"
          detalhe="Açúcar 1kg · reabastecer"
          className="-right-6 bottom-[30%]"
          atraso={700}
        />
        <CartaoFlutuante
          icone={<CalendarClock className="size-4" />}
          titulo="Vence em 12 dias"
          detalhe="Lote L2311 · sai primeiro (FEFO)"
          className="-left-6 bottom-[11%]"
          atraso={1400}
        />
      </div>
    ),
  },
];

export function HeroSlider() {
  const { data: sessao } = authClient.useSession();
  const [emblaRef, embla] = useEmblaCarousel({ loop: true }, [
    Autoplay({ delay: 7000, stopOnInteraction: false }),
  ]);
  const [atual, setAtual] = useState(0);

  const aoSelecionar = useCallback(() => {
    if (embla) setAtual(embla.selectedScrollSnap());
  }, [embla]);

  useEffect(() => {
    if (!embla) return;
    embla.on("select", aoSelecionar);
    return () => {
      embla.off("select", aoSelecionar);
    };
  }, [embla, aoSelecionar]);

  return (
    <section className="bg-white px-3 pt-3 pb-4 md:px-6">
      {/* O banner é um bloco, não a página inteira: um canto bem arredondado
          e o resto reto, como os outros blocos do site. */}
      <div className="relative mx-auto max-w-[1440px] overflow-hidden rounded-br-[64px] bg-zinc-950 text-white md:rounded-br-[140px]">
        <div className="relative overflow-hidden" ref={emblaRef}>
          <div className="flex">
            {SLIDES.map((s, i) => (
              <div
                key={s.rotulo}
                className="min-w-0 shrink-0 grow-0 basis-full"
              >
                <div className="mx-auto grid max-w-7xl items-center gap-12 px-6 pt-16 pb-24 lg:grid-cols-[1fr_1.15fr] lg:pt-24 lg:pb-32">
                  <div
                    className={cn(
                      "flex flex-col gap-6 transition-all duration-700",
                      atual === i
                        ? "translate-y-0 opacity-100"
                        : "translate-y-6 opacity-0",
                    )}
                  >
                    <span className="w-fit rounded-full border border-yellow-400/40 bg-yellow-400/10 px-3 py-1 font-medium text-xs text-yellow-300 uppercase tracking-widest">
                      {s.rotulo}
                    </span>
                    <h1 className="text-balance font-semibold text-4xl leading-tight md:text-5xl">
                      {s.titulo}
                    </h1>
                    <p className="max-w-xl text-lg text-zinc-300">{s.texto}</p>
                    <div className="flex flex-col gap-3 sm:flex-row">
                      {s.falarComEquipe ? (
                        <>
                          <Button
                            asChild
                            size="lg"
                            className="bg-yellow-400 text-zinc-950 hover:bg-yellow-300"
                          >
                            <a href={linkFalarComEquipe()}>
                              Falar com a equipe
                              <ArrowRight className="size-4" />
                            </a>
                          </Button>
                          <Button
                            asChild
                            size="lg"
                            variant="outline"
                            className="border-white/20 bg-transparent text-white hover:bg-white/10 hover:text-white"
                          >
                            <a href="#modelo">Como funciona</a>
                          </Button>
                        </>
                      ) : (
                        <>
                          <Button
                            asChild
                            size="lg"
                            className="bg-yellow-400 text-zinc-950 hover:bg-yellow-300"
                          >
                            <Link
                              href={sessao?.user ? "/dashboard" : "/comecar"}
                            >
                              {sessao?.user
                                ? "Abrir o sistema"
                                : "Começar agora"}
                              <ArrowRight className="size-4" />
                            </Link>
                          </Button>
                          {!sessao?.user && (
                            <Button
                              asChild
                              size="lg"
                              variant="outline"
                              className="border-white/20 bg-transparent text-white hover:bg-white/10 hover:text-white"
                            >
                              <Link href="/login">Já tenho conta</Link>
                            </Button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                  <div
                    className={cn(
                      "transition-all delay-150 duration-700",
                      atual === i
                        ? "translate-x-0 opacity-100"
                        : "translate-x-10 opacity-0",
                    )}
                  >
                    {s.visual}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="-translate-x-1/2 absolute bottom-8 left-1/2 flex gap-2">
          {SLIDES.map((s, i) => (
            <button
              key={s.rotulo}
              type="button"
              aria-label={`Ir para ${s.rotulo}`}
              onClick={() => embla?.scrollTo(i)}
              className={cn(
                "h-1.5 rounded-full transition-all",
                atual === i ? "w-10 bg-yellow-400" : "w-4 bg-white/30",
              )}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
