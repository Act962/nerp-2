"use client";

import { Button } from "@/components/ui/button";
import { quantidadeComUnidade } from "@/features/storefront/lib/unidade";
import {
  haQuantoTempo,
  pedidosQueChegaram,
} from "@/features/pedidos/utils/tv-online";
import { cn } from "@/lib/utils";
import { orpc } from "@/lib/orpc";
import { useQuery } from "@tanstack/react-query";
import { BellRing, CheckCircle2, Loader2, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";

const POLL_MS = 10_000;

// Mesmas cores das colunas do tracking de pedidos no Órbita.
const COR_DA_ETAPA: Record<string, string> = {
  Pago: "bg-emerald-500/20 text-emerald-300",
  Separado: "bg-amber-500/20 text-amber-300",
  "Pronto p/ retirar": "bg-amber-500/20 text-amber-300",
  "Em rota": "bg-violet-500/20 text-violet-300",
};

type Pedido = {
  id: string;
  saleNumber: number;
  primeiroNome: string;
  createdAt: string;
  etapa: string | null;
  itens: { nome: string; quantidade: number; unidade: string }[];
};

/**
 * Dois toques curtos e agudos, gerados pelo navegador — sem arquivo de áudio.
 * O `AudioContext` só nasce depois do clique em "Ativar som": antes disso o
 * navegador bloqueia qualquer som da página.
 */
function tocarAviso(contexto: AudioContext) {
  const agora = contexto.currentTime;
  for (const [inicio, frequencia] of [
    [0, 880],
    [0.22, 1175],
  ] as const) {
    const oscilador = contexto.createOscillator();
    const volume = contexto.createGain();
    oscilador.type = "sine";
    oscilador.frequency.value = frequencia;
    volume.gain.setValueAtTime(0.0001, agora + inicio);
    volume.gain.exponentialRampToValueAtTime(0.4, agora + inicio + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.0001, agora + inicio + 0.2);
    oscilador.connect(volume).connect(contexto.destination);
    oscilador.start(agora + inicio);
    oscilador.stop(agora + inicio + 0.22);
  }
}

export function TvPedidosOnline() {
  const { data, isLoading, isError } = useQuery(
    orpc.kitchen.catalogOrders.tv.queryOptions({
      input: {},
      refetchInterval: POLL_MS,
    }),
  );

  const [audio, setAudio] = useState<AudioContext | null>(null);
  const vistos = useRef<Set<string> | null>(null);
  const [destaque, setDestaque] = useState<ReadonlySet<string>>(new Set());
  const [agora, setAgora] = useState(() => new Date());

  // Só para o "há 5 min" andar entre uma leitura e outra.
  useEffect(() => {
    const timer = setInterval(() => setAgora(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!data) return;
    const ids = data.novos.map((pedido) => pedido.id);
    const chegaram = pedidosQueChegaram(vistos.current, ids);
    vistos.current = new Set([
      ...(vistos.current ?? []),
      ...ids,
      ...data.confirmados.map((pedido) => pedido.id),
    ]);
    setAgora(new Date());
    if (chegaram.length === 0) return;
    if (audio) tocarAviso(audio);
    setDestaque(new Set(chegaram));
    const timer = setTimeout(() => setDestaque(new Set()), 20_000);
    return () => clearTimeout(timer);
  }, [data, audio]);

  const ativarSom = () => {
    const contexto = new AudioContext();
    tocarAviso(contexto);
    setAudio(contexto);
    document.documentElement.requestFullscreen?.().catch(() => {});
  };

  if (isLoading) {
    return (
      <div className="flex flex-1 items-center justify-center gap-3 text-zinc-400">
        <Loader2 className="size-8 animate-spin" />
        <span className="text-2xl">Carregando pedidos…</span>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 text-zinc-400">
        <TriangleAlert className="size-12 text-amber-500" />
        <p className="text-2xl">Painel indisponível</p>
        <p className="text-lg text-zinc-500">
          Confira se a TV está logada na empresa certa.
        </p>
      </div>
    );
  }

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <header className="flex items-center justify-between gap-6 border-zinc-800 border-b px-8 py-5">
        <div>
          <h1 className="font-bold text-4xl sm:text-5xl">{data.orgName}</h1>
          <p className="mt-1 font-semibold text-emerald-400 text-lg tracking-widest sm:text-xl">
            PEDIDOS DA LOJA ONLINE
          </p>
        </div>
        {audio ? (
          <span className="flex items-center gap-2 text-lg text-zinc-400">
            <BellRing className="size-5 text-emerald-400" />
            Som ligado
          </span>
        ) : (
          <Button
            size="lg"
            onClick={ativarSom}
            className="h-14 bg-emerald-600 px-6 text-lg text-white hover:bg-emerald-500"
          >
            <BellRing className="size-6" />
            Ativar som e tela cheia
          </Button>
        )}
      </header>

      <main className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[minmax(0,1fr)_minmax(0,1fr)] gap-6 p-6 lg:grid-cols-[3fr_1fr] lg:grid-rows-[minmax(0,1fr)]">
        <Coluna
          titulo="Novos"
          quantidade={data.novos.length}
          vazio="Nenhum pedido esperando."
          className="border-amber-500/40"
          tituloClassName="text-amber-300"
          listaClassName="grid content-start gap-4 md:grid-cols-2 xl:grid-cols-3"
        >
          {data.novos.map((pedido) => (
            <CartaoDoPedido
              key={pedido.id}
              pedido={pedido}
              agora={agora}
              novo={destaque.has(pedido.id)}
            />
          ))}
        </Coluna>
        <Coluna
          titulo="Confirmados"
          quantidade={data.confirmados.length}
          vazio="Nenhum pedido confirmado hoje."
          className="border-emerald-600/40"
          tituloClassName="text-emerald-300"
        >
          {data.confirmados.map((pedido) => (
            <CartaoDoPedido
              key={pedido.id}
              pedido={pedido}
              agora={agora}
              confirmado
            />
          ))}
        </Coluna>
      </main>
    </div>
  );
}

function Coluna({
  titulo,
  quantidade,
  vazio,
  className,
  tituloClassName,
  listaClassName = "flex flex-col gap-4",
  children,
}: {
  titulo: string;
  quantidade: number;
  vazio: string;
  className?: string;
  tituloClassName?: string;
  listaClassName?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      className={cn(
        "flex min-h-0 flex-col rounded-2xl border bg-zinc-900/60",
        className,
      )}
    >
      <h2
        className={cn(
          "flex items-center justify-between border-zinc-800 border-b px-6 py-4 font-bold text-3xl uppercase",
          tituloClassName,
        )}
      >
        {titulo}
        <span className="rounded-full bg-zinc-800 px-4 py-1 text-2xl text-white tabular-nums">
          {quantidade}
        </span>
      </h2>
      <div className={cn("min-h-0 flex-1 overflow-y-auto p-4", listaClassName)}>
        {quantidade === 0 ? (
          <p className="col-span-full m-auto py-10 text-2xl text-zinc-500">
            {vazio}
          </p>
        ) : (
          children
        )}
      </div>
    </section>
  );
}

function CartaoDoPedido({
  pedido,
  agora,
  novo = false,
  confirmado = false,
}: {
  pedido: Pedido;
  agora: Date;
  novo?: boolean;
  confirmado?: boolean;
}) {
  return (
    <article
      className={cn(
        "rounded-xl border border-zinc-700 bg-zinc-950 px-5 py-4",
        novo && "animate-pulse border-amber-400 ring-4 ring-amber-400/40",
        confirmado && "opacity-80",
      )}
    >
      <div className="flex items-baseline justify-between gap-4">
        <p className="font-bold text-3xl">
          <span className="text-zinc-400">#{pedido.saleNumber}</span>{" "}
          {pedido.primeiroNome}
        </p>
        <span className="flex shrink-0 items-center gap-2 text-xl text-zinc-400">
          {confirmado && <CheckCircle2 className="size-5 text-emerald-400" />}
          {haQuantoTempo(pedido.createdAt, agora)}
        </span>
      </div>
      {pedido.etapa && (
        <p
          className={cn(
            "mt-2 inline-flex rounded-full px-3 py-1 font-semibold text-lg",
            COR_DA_ETAPA[pedido.etapa] ?? "bg-zinc-800 text-zinc-200",
          )}
        >
          {pedido.etapa}
        </p>
      )}
      <ul className="mt-3 flex flex-col gap-1 text-2xl">
        {pedido.itens.map((item, indice) => (
          <li key={indice} className="flex gap-3">
            <span className="shrink-0 font-semibold text-amber-200 tabular-nums">
              {quantidadeComUnidade(item.quantidade, item.unidade)}
            </span>
            <span className="text-zinc-100">{item.nome}</span>
          </li>
        ))}
      </ul>
    </article>
  );
}
