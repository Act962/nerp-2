import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  ArrowRight,
  Check,
  Globe,
  KeyRound,
  Palette,
  ShieldCheck,
  X,
} from "lucide-react";
import { linkFalarComEquipe } from "./contato";
import { Revelar } from "./molduras";
import { corDoHover } from "./cor-hover";

/*
  O coração do portfólio: o NERP não é aluguel de software. Montamos com o
  processo, a marca e o domínio do cliente, operamos junto por 1 ano e
  depois a plataforma é dele. Os dois planos dão a escolha entre ser dono
  (Customer) ou assinar só os módulos que usa (Plus).
*/

const ETAPAS = [
  {
    quando: "Semana 1",
    titulo: "Diagnóstico",
    texto:
      "Sentamos com a sua equipe e mapeamos rotas, indústrias, pedidos, estoque e o que já funciona bem.",
  },
  {
    quando: "Meses 1 a 3",
    titulo: "Montagem",
    texto:
      "A plataforma ganha a sua marca, o seu domínio e as telas do seu processo, ligada ao Winthor, ao WhatsApp e ao que mais você usa.",
  },
  {
    quando: "Meses 1 a 12",
    titulo: "Operação junto com você",
    texto:
      "Nosso time treina a equipe, acompanha os números e ajusta o sistema sempre que a operação pede.",
  },
  {
    quando: "Mês 12",
    titulo: "100% seu",
    texto:
      "A plataforma passa a ser da sua empresa: sistema, dados e domínio. Sem licença para renovar todo ano.",
  },
];

const GATILHOS = [
  {
    icone: KeyRound,
    titulo: "Sem aluguel para sempre",
    texto: "Você investe por um ano e fica com o sistema.",
  },
  {
    icone: Palette,
    titulo: "Sua marca, não a nossa",
    texto:
      "Seu nome, suas cores, seu domínio na tela do promotor e do cliente.",
  },
  {
    icone: ShieldCheck,
    titulo: "Seus dados são seus",
    texto: "Nada fica preso a um fornecedor que pode reajustar ou sumir.",
  },
  {
    icone: Globe,
    titulo: "Do seu jeito",
    texto: "O sistema se adapta ao processo, e não o contrário.",
  },
];

const COMPARACAO = [
  [
    "Mensalidade de licença enquanto a empresa existir",
    "1 ano de projeto, depois é patrimônio seu",
  ],
  [
    "Você muda o processo para caber no sistema",
    "O sistema é montado em cima do seu processo",
  ],
  ["Marca e endereço do fornecedor", "Sua marca e o seu domínio"],
  [
    "Integração cobrada à parte, quando existe",
    "Integração com as suas ferramentas no projeto",
  ],
  ["Suporte por ticket", "Time junto da operação por 12 meses"],
];

export function ComoFunciona() {
  return (
    <section id="modelo" className="scroll-mt-16 bg-white px-3 py-4 md:px-6">
      <div className="mx-auto max-w-[1440px] rounded-bl-[64px] bg-zinc-950 px-6 py-20 text-white md:rounded-bl-[140px] md:py-24">
        <div className="mx-auto max-w-7xl">
          <Revelar className="max-w-3xl">
            <span className="font-medium text-sm text-yellow-400 uppercase tracking-widest">
              Como funciona
            </span>
            <h2 className="mt-3 text-balance text-3xl md:text-5xl">
              A gente monta. Você opera. Em 12 meses, é tudo seu.
            </h2>
            <p className="mt-5 text-lg text-zinc-300">
              ERP tradicional cobra licença para sempre e obriga a sua empresa a
              trabalhar do jeito dele. O NERP faz o contrário: é montado em cima
              da sua operação e, no fim do primeiro ano, vira patrimônio seu.
            </p>
          </Revelar>

          <div className="mt-14 grid gap-px overflow-hidden rounded-xl bg-white/10 md:grid-cols-4">
            {ETAPAS.map((e, i) => (
              <Revelar key={e.titulo} atraso={i * 120} className="h-full">
                <div
                  className="portfolio-card flex h-full flex-col gap-3 bg-zinc-950 p-6"
                  style={corDoHover(i)}
                >
                  <span className="fonte-titulo font-bold text-4xl text-yellow-400">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span className="text-xs text-zinc-400 uppercase tracking-widest">
                    {e.quando}
                  </span>
                  <span className="font-semibold text-lg">{e.titulo}</span>
                  <span className="text-sm text-zinc-400">{e.texto}</span>
                </div>
              </Revelar>
            ))}
          </div>

          <div className="mt-16 grid gap-10 lg:grid-cols-[1fr_1.3fr]">
            <div className="grid gap-6 sm:grid-cols-2">
              {GATILHOS.map((g, i) => (
                <div
                  key={g.titulo}
                  className="portfolio-card flex flex-col gap-2 rounded-xl p-4"
                  style={corDoHover(i + 1)}
                >
                  <g.icone className="size-6 text-yellow-400" />
                  <span className="font-semibold">{g.titulo}</span>
                  <span className="text-sm text-zinc-400">{g.texto}</span>
                </div>
              ))}
            </div>
            <div className="overflow-hidden rounded-xl border border-white/10">
              <div className="grid grid-cols-2 bg-white/5 font-semibold text-sm">
                <span className="px-4 py-3 text-zinc-400">
                  ERP de prateleira
                </span>
                <span className="px-4 py-3 text-yellow-400">NERP Customer</span>
              </div>
              {COMPARACAO.map(([antes, depois]) => (
                <div
                  key={antes}
                  className="grid grid-cols-2 border-white/10 border-t text-sm"
                >
                  <span className="flex gap-2 px-4 py-3 text-zinc-400">
                    <X className="mt-0.5 size-4 shrink-0 text-red-400" />
                    {antes}
                  </span>
                  <span className="flex gap-2 px-4 py-3">
                    <Check className="mt-0.5 size-4 shrink-0 text-yellow-400" />
                    {depois}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

const PLANOS = [
  {
    nome: "NERP Customer",
    slogan: "Você monta do seu jeito",
    destaque: "Depois de 1 ano, o ERP é seu",
    escuro: true,
    itens: [
      "Plataforma montada com os seus processos",
      "Sua marca e o seu domínio",
      "Integração com o seu ERP, WhatsApp e redes",
      "12 meses de operação assistida e evolução",
      "No fim do projeto, 100% da sua empresa",
    ],
    modelo: "Projeto sob medida",
  },
  {
    nome: "NERP Plus",
    slogan: "Você escolhe as ferramentas e paga mensalidade",
    destaque: "Comece pelo que mais dói hoje",
    escuro: false,
    itens: [
      "Só os módulos que você usa: trade, book, força de vendas, WMS, ERP, CRM",
      "Começa rápido, sem projeto de implantação",
      "Atualizações e suporte inclusos",
      "Acrescente módulos quando a operação crescer",
      "Pode migrar para o Customer quando quiser",
    ],
    modelo: "Mensalidade por módulo",
  },
];

export function Planos() {
  return (
    <section id="planos" className="scroll-mt-16 bg-white px-3 py-4 md:px-6">
      <div className="mx-auto max-w-[1440px] rounded-tr-[64px] bg-zinc-100 px-6 py-20 md:rounded-tr-[140px]">
        <div className="mx-auto max-w-6xl">
          <Revelar className="mx-auto mb-14 max-w-3xl text-center">
            <span className="font-medium text-sm text-yellow-600 uppercase tracking-widest">
              Duas formas de ter o NERP
            </span>
            <h2 className="mt-3 text-balance text-3xl text-zinc-900 md:text-4xl">
              Seja dono do seu ERP ou assine só o que precisa
            </h2>
          </Revelar>
          <div className="grid gap-6 md:grid-cols-2">
            {PLANOS.map((p, i) => (
              <Revelar key={p.nome} atraso={i * 120} className="h-full">
                <div
                  className={cn(
                    "portfolio-zoom flex h-full flex-col rounded-xl p-8",
                    p.escuro
                      ? "rounded-tl-[48px] bg-zinc-950 text-white"
                      : "rounded-tr-[48px] bg-white text-zinc-900",
                  )}
                >
                  <span
                    className={
                      p.escuro
                        ? "w-fit rounded-full bg-yellow-400 px-3 py-1 font-semibold text-xs text-zinc-950"
                        : "w-fit rounded-full bg-zinc-900 px-3 py-1 font-semibold text-white text-xs"
                    }
                  >
                    {p.destaque}
                  </span>
                  <h3 className="mt-5 text-3xl">{p.nome}</h3>
                  <p
                    className={
                      p.escuro ? "mt-1 text-zinc-300" : "mt-1 text-zinc-600"
                    }
                  >
                    {p.slogan}
                  </p>
                  <ul className="mt-6 flex flex-1 flex-col gap-3">
                    {p.itens.map((item) => (
                      <li key={item} className="flex gap-3 text-sm">
                        <Check
                          className={
                            p.escuro
                              ? "mt-0.5 size-4 shrink-0 text-yellow-400"
                              : "mt-0.5 size-4 shrink-0 text-yellow-600"
                          }
                        />
                        {item}
                      </li>
                    ))}
                  </ul>
                  <div
                    className={
                      p.escuro
                        ? "mt-8 border-white/10 border-t pt-6"
                        : "mt-8 border-zinc-200 border-t pt-6"
                    }
                  >
                    <span
                      className={
                        p.escuro
                          ? "block text-sm text-zinc-400"
                          : "block text-sm text-zinc-500"
                      }
                    >
                      {p.modelo} · valores negociados com a equipe
                    </span>
                    <Button
                      asChild
                      size="lg"
                      className={
                        p.escuro
                          ? "mt-4 w-full bg-yellow-400 text-zinc-950 hover:bg-yellow-300"
                          : "mt-4 w-full bg-zinc-950 text-white hover:bg-zinc-800"
                      }
                    >
                      <a href={linkFalarComEquipe(`Quero o ${p.nome}`)}>
                        Falar com a equipe
                        <ArrowRight className="size-4" />
                      </a>
                    </Button>
                  </div>
                </div>
              </Revelar>
            ))}
          </div>
          <p className="mt-8 text-center text-sm text-zinc-500">
            Os dois começam com uma conversa: o valor depende do tamanho da sua
            operação, de quantos promotores e lojas e das integrações.
          </p>
        </div>
      </div>
    </section>
  );
}
