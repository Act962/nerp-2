"use client";

import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";
import { MenuIcon, XIcon } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";

const MENU = [
  { href: "#modelo", rotulo: "Como funciona" },
  { href: "#planos", rotulo: "Planos" },
  { href: "#plataforma", rotulo: "Plataforma" },
  { href: "#diferenciais", rotulo: "Diferenciais" },
  { href: "#segmentos", rotulo: "Segmentos" },
  { href: "#integracoes", rotulo: "Integrações" },
];

export function Cabecalho() {
  const [aberto, setAberto] = useState(false);
  const [rolou, setRolou] = useState(false);
  const { data: sessao, isPending } = authClient.useSession();

  useEffect(() => {
    const aoRolar = () => setRolou(window.scrollY > 24);
    aoRolar();
    window.addEventListener("scroll", aoRolar, { passive: true });
    return () => window.removeEventListener("scroll", aoRolar);
  }, []);

  return (
    <header
      className={cn(
        "sticky top-0 z-30 w-full transition-colors",
        rolou || aberto
          ? "border-zinc-200 border-b bg-white/95 backdrop-blur"
          : "bg-white",
      )}
    >
      <nav className="mx-auto flex max-w-7xl items-center justify-between gap-6 px-6 py-4">
        <Link href="/" aria-label="NERP" className="shrink-0">
          <Image
            src="/brand/nerp-logo.svg"
            alt="NERP"
            width={473}
            height={200}
            priority
            className="h-10 w-auto"
          />
        </Link>

        <ul className="hidden items-center gap-8 lg:flex">
          {MENU.map((m) => (
            <li key={m.href}>
              <a
                href={m.href}
                className="text-sm text-zinc-600 transition-colors hover:text-zinc-950"
              >
                {m.rotulo}
              </a>
            </li>
          ))}
        </ul>

        <div className="hidden items-center gap-3 lg:flex">
          {sessao?.user && !isPending ? (
            <Button
              asChild
              size="sm"
              className="bg-yellow-400 text-zinc-950 hover:bg-yellow-300"
            >
              <Link href="/dashboard">Dashboard</Link>
            </Button>
          ) : (
            <>
              <Button
                asChild
                size="sm"
                variant="ghost"
                className="text-zinc-900 hover:bg-zinc-100"
              >
                <Link href="/login">Entrar</Link>
              </Button>
              <Button
                asChild
                size="sm"
                className="bg-yellow-400 text-zinc-950 hover:bg-yellow-300"
              >
                <Link href="/comecar">Começar agora</Link>
              </Button>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => setAberto(!aberto)}
          aria-label={aberto ? "Fechar menu" : "Abrir menu"}
          className="text-zinc-900 lg:hidden"
        >
          {aberto ? (
            <XIcon className="size-6" />
          ) : (
            <MenuIcon className="size-6" />
          )}
        </button>
      </nav>

      {aberto && (
        <div className="flex flex-col gap-4 border-zinc-200 border-t bg-white px-6 py-6 lg:hidden">
          {MENU.map((m) => (
            <a
              key={m.href}
              href={m.href}
              onClick={() => setAberto(false)}
              className="text-zinc-700"
            >
              {m.rotulo}
            </a>
          ))}
          <div className="flex gap-3 pt-2">
            {sessao?.user ? (
              <Button asChild className="flex-1 bg-yellow-400 text-zinc-950">
                <Link href="/dashboard">Dashboard</Link>
              </Button>
            ) : (
              <>
                <Button asChild variant="outline" className="flex-1">
                  <Link href="/login">Entrar</Link>
                </Button>
                <Button asChild className="flex-1 bg-yellow-400 text-zinc-950">
                  <Link href="/comecar">Começar agora</Link>
                </Button>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
