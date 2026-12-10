"use client";

import { cn } from "@/lib/utils";
import Image from "next/image";
import { type ReactNode, useEffect, useRef, useState } from "react";

export function Revelar({
  children,
  className,
  atraso = 0,
}: {
  children: ReactNode;
  className?: string;
  atraso?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [visivel, setVisivel] = useState(false);

  useEffect(() => {
    const alvo = ref.current;
    if (!alvo) return;
    const observador = new IntersectionObserver(
      ([entrada]) => {
        if (entrada?.isIntersecting) {
          setVisivel(true);
          observador.disconnect();
        }
      },
      { threshold: 0.15 },
    );
    observador.observe(alvo);
    return () => observador.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      data-visivel={visivel}
      style={{ transitionDelay: `${atraso}ms` }}
      className={cn("portfolio-revelar", className)}
    >
      {children}
    </div>
  );
}

export function MolduraNavegador({
  src,
  alt,
  className,
  prioridade,
}: {
  src: string;
  alt: string;
  className?: string;
  prioridade?: boolean;
}) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-xl border border-white/10 bg-zinc-900 shadow-2xl shadow-black/40",
        className,
      )}
    >
      <div className="flex items-center gap-1.5 border-white/10 border-b bg-zinc-800/80 px-3 py-2">
        <span className="size-2.5 rounded-full bg-red-400/80" />
        <span className="size-2.5 rounded-full bg-yellow-400/80" />
        <span className="size-2.5 rounded-full bg-green-400/80" />
        <span className="ml-3 truncate rounded-md bg-zinc-900/80 px-3 py-0.5 text-[10px] text-zinc-400">
          nerp.nasaex.com
        </span>
      </div>
      <Image
        src={src}
        alt={alt}
        width={2160}
        height={1350}
        priority={prioridade}
        className="h-auto w-full"
      />
    </div>
  );
}

export function MolduraCelular({
  src,
  alt,
  className,
}: {
  src: string;
  alt: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-[2rem] border-[6px] border-zinc-800 bg-zinc-900 shadow-2xl shadow-black/50",
        className,
      )}
    >
      <Image
        src={src}
        alt={alt}
        width={585}
        height={1266}
        className="h-auto w-full"
      />
    </div>
  );
}

/** Cartão pequeno que flutua sobre a imagem, como uma notificação do sistema. */
export function CartaoFlutuante({
  icone,
  titulo,
  detalhe,
  className,
  atraso = 0,
}: {
  icone: ReactNode;
  titulo: string;
  detalhe: string;
  className?: string;
  atraso?: number;
}) {
  return (
    <div
      style={{ animationDelay: `${atraso}ms` }}
      className={cn(
        "absolute z-10 flex animate-[portfolio-flutua_5s_ease-in-out_infinite] items-center gap-3 rounded-xl border border-white/10 bg-zinc-900/90 px-3 py-2 shadow-xl backdrop-blur",
        className,
      )}
    >
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-yellow-400/15 text-yellow-300">
        {icone}
      </span>
      <span className="flex flex-col">
        <span className="font-medium text-white text-xs">{titulo}</span>
        <span className="text-[11px] text-zinc-400">{detalhe}</span>
      </span>
    </div>
  );
}
