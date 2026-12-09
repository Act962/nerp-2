import { Button } from "@/components/ui/button";
import { ArrowRight, Plug } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { IconeRede, Logo, SeloParceiroMeta } from "./marcas";
import { linkFalarComEquipe } from "./contato";
import { Revelar } from "./molduras";
import { corDoHover } from "./cor-hover";

type Integracao = { nome: string; detalhe: string; marca: ReactNode };

const L = "/portfolio/logos";

const INTEGRACOES: Integracao[] = [
  {
    nome: "TOTVS WinThor",
    detalhe: "Pedidos, clientes, estoque e preço lidos do ERP",
    marca: (
      <Logo src={`${L}/totvs-winthor.webp`} alt="TOTVS WinThor" largura={96} />
    ),
  },
  {
    nome: "Ciss",
    detalhe: "Cadastro e vendas do varejo",
    marca: <Logo src={`${L}/ciss.webp`} alt="Ciss" largura={84} />,
  },
  {
    nome: "Órbita",
    detalhe: "CRM, funil, formulários e WhatsApp",
    marca: <Logo src={`${L}/orbita.svg`} alt="Órbita" largura={110} />,
  },
  {
    nome: "Oracle e bancos SQL",
    detalhe: "Mapeamento de qualquer banco, só leitura",
    marca: <Logo src={`${L}/oracle.webp`} alt="Oracle" largura={100} />,
  },
  {
    nome: "WhatsApp",
    detalhe: "Atendimento oficial e avisos ao cliente",
    marca: <Logo src={`${L}/whatsapp.webp`} alt="WhatsApp" largura={130} />,
  },
  {
    nome: "Instagram",
    detalhe: "Catálogo e campanhas",
    marca: <IconeRede rede="instagram" className="h-8" />,
  },
  {
    nome: "Facebook",
    detalhe: "Anúncios e públicos",
    marca: <Logo src={`${L}/facebook.webp`} alt="Facebook" largura={110} />,
  },
  {
    nome: "Meta",
    detalhe: "Business Manager e API de conversões",
    marca: <Logo src={`${L}/meta.webp`} alt="Meta" largura={110} />,
  },
  {
    nome: "API e agentes de IA",
    detalhe: "API S2S e servidor MCP do NERP",
    marca: (
      <span className="flex size-8 items-center justify-center rounded-lg bg-yellow-400 text-zinc-950">
        <Plug className="size-4" />
      </span>
    ),
  },
];

export function Integracoes() {
  return (
    <section id="integracoes" className="scroll-mt-16 bg-white py-24">
      <div className="mx-auto max-w-7xl px-6">
        <div className="grid items-start gap-12 lg:grid-cols-[1fr_1.4fr]">
          <Revelar>
            <span className="font-medium text-sm text-yellow-600 uppercase tracking-widest">
              Integrações
            </span>
            <h2 className="mt-3 text-balance font-semibold text-3xl text-zinc-900 md:text-4xl">
              Conversa com o ERP que você já tem e com as redes onde seu cliente
              está
            </h2>
            <p className="mt-4 text-lg text-zinc-600">
              O NERP lê o seu ERP sem mexer nele e leva a conversa para o
              WhatsApp e as redes da Meta pelo Órbita.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <SeloParceiroMeta />
              <div className="flex items-center gap-3">
                <IconeRede rede="facebook" />
                <IconeRede rede="instagram" />
                <IconeRede rede="whatsapp" />
              </div>
            </div>
          </Revelar>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {INTEGRACOES.map((it, i) => (
              <Revelar key={it.nome} atraso={(i % 3) * 100}>
                <div
                  className="portfolio-card flex h-full flex-col gap-3 rounded-2xl border border-zinc-200 bg-white p-5"
                  style={corDoHover(i)}
                >
                  {it.marca}
                  <span className="font-semibold text-zinc-900">{it.nome}</span>
                  <span className="text-sm text-zinc-500">{it.detalhe}</span>
                </div>
              </Revelar>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export function ChamadaFinal({ logado }: { logado: boolean }) {
  return (
    <section id="contato" className="bg-zinc-950 py-24 text-white">
      <Revelar className="mx-auto max-w-3xl px-6 text-center">
        <h2 className="text-balance text-3xl md:text-5xl">
          Vamos montar o ERP da sua empresa?
        </h2>
        <p className="mt-5 text-lg text-zinc-300">
          Uma conversa de 30 minutos com a equipe para entender a sua operação e
          mostrar quanto custa ter o NERP do seu jeito. Se preferir ver antes,
          entre numa empresa de teste com dados prontos.
        </p>
        <div className="mt-10 flex flex-col justify-center gap-3 sm:flex-row">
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
            <Link href={logado ? "/dashboard" : "/comecar"}>
              {logado ? "Abrir o sistema" : "Testar agora"}
            </Link>
          </Button>
        </div>
      </Revelar>
    </section>
  );
}
