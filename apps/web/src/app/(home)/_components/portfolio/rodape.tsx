import { Instagram, Mail, MapPin } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { CONTATO } from "./contato";

const COLUNAS = [
  {
    titulo: "Formas de contratar",
    links: [
      { rotulo: "NERP Customer", href: "#planos" },
      { rotulo: "NERP Plus", href: "#planos" },
      { rotulo: "Como funciona", href: "#modelo" },
    ],
  },
  {
    titulo: "Soluções",
    links: [
      { rotulo: "Trade marketing e app do promotor", href: "#plataforma" },
      { rotulo: "Book automático para a indústria", href: "#diferenciais" },
      { rotulo: "Força de vendas", href: "#diferenciais" },
      { rotulo: "Galpão 3D e WMS", href: "#diferenciais" },
      { rotulo: "ERP e financeiro", href: "#diferenciais" },
      { rotulo: "CRM Órbita", href: "#integracoes" },
    ],
  },
  {
    titulo: "Segmentos",
    links: [
      { rotulo: "Distribuidores", href: "#segmentos" },
      { rotulo: "Indústrias", href: "#segmentos" },
      { rotulo: "Varejo e supermercados", href: "#segmentos" },
      { rotulo: "Agências e representantes", href: "#segmentos" },
    ],
  },
  {
    titulo: "Acesso",
    links: [
      { rotulo: "Entrar", href: "/login" },
      { rotulo: "Testar agora", href: "/comecar" },
    ],
  },
];

export function Rodape() {
  return (
    <footer className="bg-zinc-950 text-sm text-zinc-400">
      <div className="mx-auto grid max-w-7xl gap-12 border-white/10 border-t px-6 py-16 lg:grid-cols-[1.2fr_2fr]">
        <div className="flex flex-col gap-6">
          <Image
            src="/brand/nerp-logo-negativo.svg"
            alt="NERP"
            width={473}
            height={200}
            className="h-12 w-auto self-start"
          />
          <div>
            <span className="mb-2 block font-semibold text-white uppercase tracking-wide">
              Teresina / Sede
            </span>
            <a
              href={CONTATO.mapa}
              target="_blank"
              rel="noreferrer"
              className="flex gap-2 hover:text-white"
            >
              <MapPin className="mt-0.5 size-4 shrink-0" />
              <span>
                {CONTATO.endereco.map((linha) => (
                  <span key={linha} className="block">
                    {linha}
                  </span>
                ))}
              </span>
            </a>
          </div>
          <div>
            <span className="mb-2 block font-semibold text-white uppercase tracking-wide">
              Contato
            </span>
            <a
              href={`mailto:${CONTATO.email}`}
              className="flex items-center gap-2 hover:text-white"
            >
              <Mail className="size-4" />
              {CONTATO.email}
            </a>
          </div>
        </div>
        <div className="grid gap-10 sm:grid-cols-2 md:grid-cols-4">
          {COLUNAS.map((c) => (
            <div key={c.titulo}>
              <span className="mb-4 block font-semibold text-white uppercase tracking-wide">
                {c.titulo}
              </span>
              <ul className="flex flex-col gap-3">
                {c.links.map((l) => (
                  <li key={l.rotulo}>
                    {l.href.startsWith("/") ? (
                      <Link href={l.href} className="hover:text-white">
                        {l.rotulo}
                      </Link>
                    ) : (
                      <a href={l.href} className="hover:text-white">
                        {l.rotulo}
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
      <div className="border-white/10 border-t">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-6 py-6 sm:flex-row">
          <a
            href="https://orbitatec.com.br"
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-2 hover:text-white"
          >
            Desenvolvido por
            <Image
              src="/brand/orbita-logo-branca.svg"
              alt="Órbita Tec"
              width={300}
              height={80}
              className="h-5 w-auto"
            />
          </a>
          <div className="flex items-center gap-6">
            {CONTATO.instagram ? (
              <a
                href={CONTATO.instagram}
                target="_blank"
                rel="noreferrer"
                aria-label="Instagram do NERP"
                className="hover:text-white"
              >
                <Instagram className="size-5" />
              </a>
            ) : null}
            <span>© {new Date().getFullYear()} NERP</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
