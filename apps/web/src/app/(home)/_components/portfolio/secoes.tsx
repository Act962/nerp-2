import {
  BookOpenCheck,
  Box,
  Building2,
  Camera,
  Check,
  ClipboardCheck,
  Factory,
  MapPinned,
  MessageCircle,
  Route,
  ShoppingBag,
  Smartphone,
  Store,
  Truck,
  Users,
  Warehouse,
} from "lucide-react";
import Image from "next/image";
import { cn } from "@/lib/utils";
import { MolduraNavegador, Revelar } from "./molduras";
import { corDoHover } from "./cor-hover";

/* ── Parceiros ─────────────────────────────────────────────────────────── */

type Parceiro = {
  nome: string;
  src: string;
  /** Largura do logo na faixa, em px — cada arquivo tem uma proporção. */
  largura: number;
  /** Fundo do cartão: logo branco pede fundo escuro, o da Plastlima é amarelo. */
  fundo?: string;
};

// A faixa de cima é das indústrias; a de baixo, de quem opera o NERP no dia a
// dia (distribuidores, varejo e serviços). Misturar as duas sob "indústrias"
// seria dizer que a Vitória fabrica alguma coisa.
const INDUSTRIAS: Parceiro[] = [
  { nome: "PepsiCo", src: "/portfolio/logos/pepsico.webp", largura: 150 },
  {
    nome: "3 Corações",
    src: "/portfolio/logos/tres-coracoes.webp",
    largura: 64,
  },
  {
    nome: "Café Santa Clara",
    src: "/portfolio/logos/cafe-santa-clara.webp",
    largura: 64,
    fundo: "#18181b",
  },
  { nome: "Marilan", src: "/portfolio/logos/marilan.webp", largura: 140 },
  { nome: "Bombril", src: "/portfolio/logos/bombril.webp", largura: 96 },
  { nome: "Bettanin", src: "/portfolio/logos/bettanin.webp", largura: 150 },
  { nome: "Gallo", src: "/portfolio/logos/gallo.webp", largura: 58 },
  {
    nome: "Zanlorenzi",
    src: "/portfolio/logos/zanlorenzi.webp",
    largura: 150,
    fundo: "#152852",
  },
  { nome: "Popkins", src: "/portfolio/logos/popkins.webp", largura: 130 },
  {
    nome: "Qualidy",
    src: "/portfolio/logos/qualidy.webp",
    largura: 100,
    fundo: "#018fc1",
  },
  { nome: "Procão", src: "/portfolio/logos/procao.webp", largura: 104 },
];

const CLIENTES: Parceiro[] = [
  {
    nome: "Distribuidora Vitória",
    src: "/portfolio/logos/distribuidora-vitoria.webp",
    largura: 170,
  },
  {
    nome: "Armazém Carvalho",
    src: "/portfolio/logos/armazem-carvalho.webp",
    largura: 140,
  },
  {
    nome: "Ferreira Supermercados",
    src: "/portfolio/logos/ferreira-supermercados.webp",
    largura: 120,
  },
  { nome: "R Carvalho", src: "/portfolio/logos/r-carvalho.webp", largura: 110 },
  {
    nome: "Alpha Garage · Bosch Car Service",
    src: "/portfolio/logos/bosch-car-service.webp",
    largura: 150,
    fundo: "#18181b",
  },
  {
    nome: "Plastlima",
    src: "/portfolio/logos/plastlima.webp",
    largura: 140,
    fundo: "#eee800",
  },
];

function ItemParceiro({ p }: { p: Parceiro }) {
  return (
    <div
      title={p.nome}
      className="portfolio-zoom flex h-20 items-center justify-center rounded-2xl border border-zinc-200 px-6"
      style={{ backgroundColor: p.fundo ?? "#fff" }}
    >
      <Image
        src={p.src}
        alt={p.nome}
        width={p.largura * 2}
        height={128}
        style={{ width: p.largura }}
        className="max-h-14 object-contain"
      />
    </div>
  );
}

function Faixa({
  itens,
  reversa = false,
}: {
  itens: Parceiro[];
  reversa?: boolean;
}) {
  // Lista duplicada: a faixa anda 50% e recomeça sem emenda.
  const faixa = [...itens, ...itens];
  return (
    <div className="relative overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_10%,#000_90%,transparent)]">
      <div
        className={cn(
          "flex w-max animate-[portfolio-marquee_40s_linear_infinite] items-center gap-6 py-2 hover:[animation-play-state:paused]",
          reversa && "[animation-direction:reverse]",
        )}
      >
        {faixa.map((p, i) => (
          <ItemParceiro key={`${p.nome}-${i}`} p={p} />
        ))}
      </div>
    </div>
  );
}

export function Parceiros() {
  return (
    <section
      id="clientes"
      className="scroll-mt-16 border-zinc-200 border-b bg-white py-12"
    >
      <p className="mb-6 text-center font-medium text-sm text-zinc-500 uppercase tracking-widest">
        Indústrias que acreditam no nosso trabalho
      </p>
      <Faixa itens={INDUSTRIAS} />
      <p className="mt-10 mb-6 text-center font-medium text-sm text-zinc-500 uppercase tracking-widest">
        Distribuidores e lojas que operam com o NERP
      </p>
      <Faixa itens={CLIENTES} reversa />
    </section>
  );
}

/* ── Gatilhos para o gestor ───────────────────────────────────────────── */

const GATILHOS = [
  {
    icone: MapPinned,
    titulo: "Visita comprovada",
    texto: "GPS, horário e foto em cada parada. Sem visita fantasma.",
  },
  {
    icone: Camera,
    titulo: "Ruptura no mesmo dia",
    texto: "A coordenação vê a gôndola vazia antes do cliente reclamar.",
  },
  {
    icone: BookOpenCheck,
    titulo: "Indústria atendida",
    texto: "Book por indústria gerado do que foi aprovado no mês.",
  },
  {
    icone: ShoppingBag,
    titulo: "Venda na visita",
    texto: "O pedido sai do mesmo celular e cai direto no ERP.",
  },
];

export function Gatilhos() {
  return (
    <section className="bg-white px-3 py-4 md:px-6">
      <div className="mx-auto max-w-[1440px] rounded-tl-[64px] bg-zinc-100 px-6 py-20 md:rounded-tl-[140px]">
        <div className="mx-auto max-w-7xl">
          <Revelar className="mx-auto mb-14 max-w-3xl text-center">
            <h2 className="text-balance font-semibold text-3xl text-zinc-900 md:text-4xl">
              Tudo o que o gestor pergunta na segunda-feira, respondido antes da
              reunião
            </h2>
            <p className="mt-4 text-lg text-zinc-600">
              Uma plataforma só para a distribuidora, o promotor, o vendedor e a
              indústria — sem planilha no meio.
            </p>
          </Revelar>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {GATILHOS.map((g, i) => (
              <Revelar key={g.titulo} atraso={i * 120}>
                <div
                  className="portfolio-card h-full rounded-xl bg-white p-6"
                  style={corDoHover(i)}
                >
                  <span className="mb-4 flex size-11 items-center justify-center rounded-lg bg-yellow-400 text-zinc-950">
                    <g.icone className="size-6" />
                  </span>
                  <h3 className="font-semibold text-lg text-zinc-900">
                    {g.titulo}
                  </h3>
                  <p className="mt-2 text-zinc-600">{g.texto}</p>
                </div>
              </Revelar>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

/* ── Diferenciais ─────────────────────────────────────────────────────── */

const DIFERENCIAIS = [
  {
    icone: BookOpenCheck,
    titulo: "Criador de Book automático",
    texto:
      "Escolha a indústria e o mês: o NERP junta as fotos aprovadas, monta uma página por loja e entrega o PDF com o selo da marca.",
  },
  {
    icone: Store,
    titulo: "Loja 3D",
    texto:
      "A planta da loja com cada gôndola, o espaço de cada indústria e os pontos extras que podem ser vendidos.",
  },
  {
    icone: Warehouse,
    titulo: "Galpão 3D",
    texto:
      "O armazém visto de cima: rua, prédio e nível de cada pallet, com a separação guiada no coletor.",
  },
  {
    icone: Route,
    titulo: "Força de Vendas",
    texto:
      "Carteira, rota do dia, check-in, pedido, metas e chat com o gestor, no celular do vendedor.",
  },
  {
    icone: Box,
    titulo: "ERP completo",
    texto:
      "PDV, estoque, compras, financeiro e preços. O trade enxerga o que foi faturado de verdade.",
  },
  {
    icone: Smartphone,
    titulo: "App do Promotor",
    texto:
      "Rota, captura de foto com localização, selo da indústria e histórico de cada ponto de venda.",
  },
  {
    icone: MessageCircle,
    titulo: "CRM Órbita integrado",
    texto:
      "WhatsApp oficial, funil de vendas, fluxos automáticos e campanhas, ligados ao cadastro do ERP.",
  },
  {
    icone: ClipboardCheck,
    titulo: "Astro, a IA da operação",
    texto:
      "Pergunte quanto vendeu, quem não visitou ou o que falta no book — e peça para ela fazer.",
  },
];

export function Diferenciais() {
  return (
    <section
      id="diferenciais"
      className="scroll-mt-16 bg-zinc-950 py-24 text-white"
    >
      <div className="mx-auto max-w-7xl px-6">
        <Revelar className="mb-14 max-w-3xl">
          <span className="font-medium text-sm text-yellow-400 uppercase tracking-widest">
            Diferenciais
          </span>
          <h2 className="mt-3 text-balance font-semibold text-3xl md:text-4xl">
            O que outras ferramentas de trade vendem separado, o NERP entrega
            integrado
          </h2>
        </Revelar>
        <div className="grid gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10 sm:grid-cols-2 lg:grid-cols-4">
          {DIFERENCIAIS.map((d, i) => (
            <Revelar key={d.titulo} atraso={(i % 4) * 100}>
              <div
                className="portfolio-card group relative h-full bg-zinc-950 p-7"
                style={corDoHover(i)}
              >
                <span
                  aria-hidden
                  className="absolute inset-x-0 top-0 h-0.5 origin-left scale-x-0 bg-yellow-400 transition-transform duration-500 group-hover:scale-x-100"
                />
                <d.icone className="mb-5 size-8 text-yellow-400 transition-transform group-hover:scale-110" />
                <h3 className="font-semibold text-lg">{d.titulo}</h3>
                <p className="mt-2 text-sm text-zinc-400 leading-relaxed">
                  {d.texto}
                </p>
              </div>
            </Revelar>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ── Plataforma (recursos alternados) ─────────────────────────────────── */

type Recurso = {
  rotulo: string;
  titulo: string;
  texto: string;
  itens: string[];
  imagem: string;
  alt: string;
};

const RECURSOS: Recurso[] = [
  {
    rotulo: "Execução no PDV",
    titulo: "Veja a equipe de campo inteira num mapa só",
    texto:
      "Onde cada promotor está, por onde passou e quais lojas ficaram sem visita — com a prova de cada foto.",
    itens: [
      "Trajeto do dia e posição ao vivo",
      "Foto fora da loja sinalizada",
      "Vínculo promotor × indústria × loja",
    ],
    imagem: "/portfolio/mapa-de-campo.webp",
    alt: "Mapa de campo",
  },
  {
    rotulo: "Book e aprovação",
    titulo: "A coordenação aprova, a indústria recebe",
    texto:
      "Fotos passam por aprovação antes de entrar no book. Reprovou? O promotor sabe na hora o que refazer.",
    itens: [
      "Aprovação por foto, loja ou promotor",
      "Ranking de quem mais entrega",
      "PDF por indústria e por mês",
    ],
    imagem: "/portfolio/books.webp",
    alt: "Aprovação de fotos e books",
  },
  {
    rotulo: "Planograma e espaço",
    titulo: "Planograma, gôndola e ponto extra virando receita",
    texto:
      "Desenhe o planograma, mapeie a loja e ofereça às indústrias os espaços que ainda estão livres.",
    itens: [
      "Planograma com revisões",
      "Catálogo de espaços do PDV",
      "Negociação com a indústria",
    ],
    imagem: "/portfolio/planograma-gondola-v3.webp",
    alt: "Planograma",
  },
  {
    rotulo: "ERP",
    titulo: "O ERP que segura a operação por trás do trade",
    texto:
      "Produto, preço, estoque, financeiro e catálogo promocional no mesmo cadastro que o promotor e o vendedor usam.",
    itens: [
      "Tabelas de preço e promoções",
      "Estoque por loja e ruptura",
      "Financeiro, caixa e PDV",
    ],
    imagem: "/portfolio/produtos.webp",
    alt: "Cadastro de produtos",
  },
];

export function Plataforma() {
  return (
    <section id="plataforma" className="scroll-mt-16 bg-white py-24">
      <div className="mx-auto flex max-w-7xl flex-col gap-28 px-6">
        {RECURSOS.map((r, i) => (
          <div
            key={r.rotulo}
            className="grid items-center gap-12 lg:grid-cols-2"
          >
            <Revelar className={i % 2 === 1 ? "lg:order-2" : undefined}>
              <span className="font-medium text-sm text-yellow-600 uppercase tracking-widest">
                {r.rotulo}
              </span>
              <h2 className="mt-3 text-balance font-semibold text-3xl text-zinc-900">
                {r.titulo}
              </h2>
              <p className="mt-4 text-lg text-zinc-600">{r.texto}</p>
              <ul className="mt-6 flex flex-col gap-3">
                {r.itens.map((item) => (
                  <li
                    key={item}
                    className="flex items-center gap-3 text-zinc-800"
                  >
                    <span className="flex size-6 items-center justify-center rounded-full bg-yellow-400 text-zinc-950">
                      <Check className="size-3.5" />
                    </span>
                    {item}
                  </li>
                ))}
              </ul>
            </Revelar>
            <Revelar atraso={150}>
              <MolduraNavegador
                src={r.imagem}
                alt={r.alt}
                className="border-zinc-200 shadow-zinc-300/60"
              />
            </Revelar>
          </div>
        ))}
      </div>
    </section>
  );
}

/* ── Segmentos ────────────────────────────────────────────────────────── */

const SEGMENTOS: { icone: typeof Truck; titulo: string; texto: string }[] = [
  {
    icone: Truck,
    titulo: "Distribuidores",
    texto:
      "Promotores próprios atendendo várias indústrias, com relatório para cada uma e o faturamento do ERP ao lado.",
  },
  {
    icone: Factory,
    titulo: "Indústrias",
    texto:
      "Acompanhe a execução da sua marca em toda a rede de distribuidores e lojas, com book e fotos aprovadas.",
  },
  {
    icone: Building2,
    titulo: "Varejo e supermercados",
    texto:
      "PDV, estoque, mapa da loja e venda de espaço para as indústrias que expõem na sua gôndola.",
  },
  {
    icone: Users,
    titulo: "Agências e representantes",
    texto:
      "Equipes de campo de vários clientes, cada um vendo só o que é dele.",
  },
];

export function Segmentos() {
  return (
    <section id="segmentos" className="scroll-mt-16 bg-white px-3 py-4 md:px-6">
      <div className="mx-auto max-w-[1440px] rounded-tr-[64px] bg-zinc-100 px-6 py-20 md:rounded-tr-[140px]">
        <div className="mx-auto max-w-7xl">
          <Revelar className="mx-auto mb-14 max-w-2xl text-center">
            <h2 className="font-semibold text-3xl text-zinc-900 md:text-4xl">
              Feito para quem vive o ponto de venda
            </h2>
          </Revelar>
          <div className="grid gap-6 md:grid-cols-2">
            {SEGMENTOS.map((s, i) => (
              <Revelar key={s.titulo} atraso={i * 100}>
                <div
                  className="portfolio-card flex h-full gap-5 rounded-xl bg-white p-7"
                  style={corDoHover(i)}
                >
                  <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-zinc-950 text-yellow-400">
                    <s.icone className="size-7" />
                  </span>
                  <div>
                    <h3 className="font-semibold text-xl text-zinc-900">
                      {s.titulo}
                    </h3>
                    <p className="mt-2 text-zinc-600">{s.texto}</p>
                  </div>
                </div>
              </Revelar>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

/* ── Números ──────────────────────────────────────────────────────────── */

const NUMEROS = [
  { valor: "300", rotulo: "empresas" },
  { valor: "430", rotulo: "marcas" },
  { valor: "1500", rotulo: "clientes" },
  { valor: "5 mil", rotulo: "promotores conectados" },
  { valor: "50 mil", rotulo: "fotos tiradas" },
];

export function Numeros() {
  return (
    // O fundo escuro é o da chamada final logo abaixo: o bloco cinza "senta"
    // em cima dela com os cantos de baixo arredondados.
    <section className="bg-zinc-950">
      <div className="rounded-b-[48px] bg-zinc-100 px-6 py-16 md:rounded-b-[120px]">
        <dl className="mx-auto grid max-w-7xl grid-cols-2 gap-y-10 md:grid-cols-5">
          {NUMEROS.map((n, i) => (
            <div
              key={n.rotulo}
              className="portfolio-card flex flex-col items-center rounded-2xl p-4 text-center"
              style={corDoHover(i)}
            >
              <dt className="fonte-titulo font-bold text-3xl text-zinc-900 md:text-[2.6rem]">
                <span className="text-yellow-500">+</span>
                {n.valor}
              </dt>
              <dd className="mt-1 font-semibold text-zinc-700">{n.rotulo}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
