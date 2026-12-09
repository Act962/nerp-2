import { cn } from "@/lib/utils";
import Image from "next/image";

/*
  Cenas desenhadas em código para o que uma captura de tela não mostra bem
  parado: o book que se monta sozinho e o galpão em 3D.
*/

// Páginas de um book real de produção (Pepsico × Distribuidora Vitória).
const PAGINAS_DO_BOOK = [
  "/portfolio/book/capa.webp",
  "/portfolio/book/pagina-1.webp",
  "/portfolio/book/pagina-2.webp",
  "/portfolio/book/pagina-3.webp",
];

export function CenaBook({ className }: { className?: string }) {
  return (
    <div className={cn("relative mx-auto aspect-[4/3] w-full", className)}>
      {PAGINAS_DO_BOOK.map((src, i) => (
        // A posição fica no invólucro: a animação de flutuar reescreve o
        // `transform` do elemento animado e empilharia as páginas.
        <div
          key={src}
          style={{
            left: `${i * 7}%`,
            top: `${i * 11}%`,
            transform: `rotate(${(i - 1.5) * 2.5}deg)`,
            zIndex: i,
          }}
          className="absolute w-[78%]"
        >
          <div
            style={{ animationDelay: `${i * 500}ms` }}
            className="animate-[portfolio-flutua_6s_ease-in-out_infinite] overflow-hidden rounded-md shadow-2xl shadow-black/50 ring-1 ring-white/10"
          >
            <Image
              src={src}
              alt={
                i === 0
                  ? "Capa do book de PDV da Pepsico"
                  : "Página do book com fotos da loja"
              }
              width={1100}
              height={600}
              sizes="(min-width: 1024px) 480px, 80vw"
              className="block h-auto w-full"
            />
          </div>
        </div>
      ))}
    </div>
  );
}

/* ── Galpão 3D ────────────────────────────────────────────────────────── */

// Mesmas faixas de validade do WMS (`features/wms/lib/expiry-colors`), para a
// cena pintar como o produto pinta.
const VALIDADE = {
  vencido: { cor: "#b91c1c", rotulo: "Vencido" },
  ate15: { cor: "#ef4444", rotulo: "Até 15 dias" },
  ate30: { cor: "#f97316", rotulo: "Até 30 dias" },
  ate60: { cor: "#eab308", rotulo: "Até 60 dias" },
} as const;
type Faixa = keyof typeof VALIDADE;

const ESCALA = 30;
const COS = Math.cos(Math.PI / 6);
const ORIGEM = { x: 268, y: 108 };

function ponto(x: number, y: number, z: number) {
  return `${(ORIGEM.x + (x - y) * COS * ESCALA).toFixed(1)},${(ORIGEM.y + (x + y) * 0.5 * ESCALA - z * ESCALA).toFixed(1)}`;
}

/** Clareia ou escurece um hex; devolve hex, para poder ser sombreado de novo. */
function sombra(hex: string, fator: number) {
  const n = Number.parseInt(hex.slice(1), 16);
  const canal = (v: number) =>
    Math.round(Math.min(255, Math.max(0, v * fator)))
      .toString(16)
      .padStart(2, "0");
  return `#${canal(n >> 16)}${canal((n >> 8) & 255)}${canal(n & 255)}`;
}

type Caixa = {
  id: string;
  x: number;
  y: number;
  z: number;
  w: number;
  d: number;
  h: number;
  cor: string;
};

function Bloco({ c }: { c: Caixa }) {
  const { x, y, z, w, d, h } = c;
  return (
    <g>
      <polygon
        points={`${ponto(x + w, y, z)} ${ponto(x + w, y + d, z)} ${ponto(x + w, y + d, z + h)} ${ponto(x + w, y, z + h)}`}
        fill={sombra(c.cor, 0.72)}
      />
      <polygon
        points={`${ponto(x, y + d, z)} ${ponto(x + w, y + d, z)} ${ponto(x + w, y + d, z + h)} ${ponto(x, y + d, z + h)}`}
        fill={sombra(c.cor, 0.88)}
      />
      <polygon
        points={`${ponto(x, y, z + h)} ${ponto(x + w, y, z + h)} ${ponto(x + w, y + d, z + h)} ${ponto(x, y + d, z + h)}`}
        fill={sombra(c.cor, 1.08)}
      />
    </g>
  );
}

const RUAS = 3;
const PREDIOS = 6;
const NIVEIS = 3;
const ENTRE_RUAS = 2.7;

// Endereços com história para contar: o que venceu, o que vence logo e o
// picking que zerou (ruptura). O resto do galpão está em dia.
const FAIXA_DO_ENDERECO: Record<string, Faixa> = {
  "0-4-1": "vencido",
  "1-1-0": "ate15",
  "1-5-2": "ate30",
  "2-2-1": "ate60",
  "0-1-2": "ate60",
};
const RUPTURAS = new Set(["2-4-0", "0-2-0"]);
const DESTAQUE = "1-3-1";

function montarGalpao() {
  const caixas: Caixa[] = [];
  for (let r = 0; r < RUAS; r++) {
    const y = r * ENTRE_RUAS;
    for (let p = 0; p <= PREDIOS; p++) {
      for (const lado of [0, 0.94]) {
        // Um pedaço por nível: um montante inteiro ficaria na frente de tudo
        // na ordem do pintor.
        for (let n = 0; n < NIVEIS; n++) {
          caixas.push({
            id: `m-${r}-${p}-${lado}-${n}`,
            x: p - 0.03,
            y: y + lado,
            z: n,
            w: 0.06,
            d: 0.06,
            h: 1,
            cor: "#2563eb",
          });
        }
      }
    }
    for (let p = 0; p < PREDIOS; p++) {
      for (let n = 0; n < NIVEIS; n++) {
        const chave = `${r}-${p}-${n}`;
        caixas.push({
          id: `v-${chave}`,
          x: p,
          y,
          z: n,
          w: 1,
          d: 1,
          h: 0.07,
          cor: "#f97316",
        });
        if (RUPTURAS.has(chave)) continue;
        const faixa = FAIXA_DO_ENDERECO[chave];
        const tom = 0.9 + ((r * 7 + p * 3 + n) % 4) * 0.05;
        caixas.push({
          id: `c-${chave}`,
          x: p + 0.09,
          y: y + 0.1,
          z: n + 0.07,
          w: 0.82,
          d: 0.8,
          h: 0.72,
          cor:
            chave === DESTAQUE
              ? "#facc15"
              : faixa
                ? VALIDADE[faixa].cor
                : sombra("#c79a62", tom),
        });
      }
    }
  }
  // Ordem do pintor: o que está mais ao fundo e mais embaixo vem primeiro.
  return caixas.sort(
    (a, b) =>
      a.x + a.w / 2 + a.y + a.d / 2 - (b.x + b.w / 2 + b.y + b.d / 2) ||
      a.z - b.z,
  );
}

const CAIXAS = montarGalpao();

function centro(chave: string, alturaExtra = 0) {
  const [r, p, n] = chave.split("-").map(Number);
  const [x, y] = ponto(p + 0.5, r * ENTRE_RUAS + 0.5, n + 0.8 + alturaExtra)
    .split(",")
    .map(Number);
  return { x, y };
}

export function CenaGalpao({ className }: { className?: string }) {
  const comprimento = PREDIOS;
  const largura = (RUAS - 1) * ENTRE_RUAS + 1;
  const pino = centro(DESTAQUE);
  const topoPino = centro(DESTAQUE, 1.4);
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-2xl border border-white/10 bg-zinc-900/80 shadow-2xl shadow-black/50",
        className,
      )}
    >
      <div className="flex items-center justify-between border-white/10 border-b px-4 py-2.5 text-xs">
        <span className="font-semibold text-white">CD Teresina · Galpão 1</span>
        <span className="text-zinc-400">
          {RUAS} ruas · {RUAS * PREDIOS * NIVEIS} endereços
        </span>
      </div>
      <svg
        viewBox="0 0 520 330"
        className="block w-full"
        role="img"
        aria-label="Galpão em 3D com endereços, validade e ruptura"
      >
        <polygon
          points={`${ponto(-0.6, -0.8, 0)} ${ponto(comprimento + 0.6, -0.8, 0)} ${ponto(comprimento + 0.6, largura + 0.8, 0)} ${ponto(-0.6, largura + 0.8, 0)}`}
          fill="#27272a"
        />
        {Array.from({ length: RUAS - 1 }, (_, i) => {
          const y = i * ENTRE_RUAS + 1 + (ENTRE_RUAS - 1) / 2;
          return (
            <line
              key={`faixa-${y}`}
              x1={ponto(-0.4, y, 0).split(",")[0]}
              y1={ponto(-0.4, y, 0).split(",")[1]}
              x2={ponto(comprimento + 0.4, y, 0).split(",")[0]}
              y2={ponto(comprimento + 0.4, y, 0).split(",")[1]}
              stroke="#facc15"
              strokeOpacity={0.5}
              strokeDasharray="6 6"
            />
          );
        })}
        {CAIXAS.map((c) => (
          <Bloco key={c.id} c={c} />
        ))}
        {[...RUPTURAS].map((chave) => {
          const { x, y } = centro(chave, -0.45);
          return (
            <g key={chave}>
              <circle
                cx={x}
                cy={y}
                r={9}
                fill="#ef4444"
                className="animate-[portfolio-brilho_1.6s_ease-in-out_infinite]"
              />
              <text
                x={x}
                y={y + 4}
                textAnchor="middle"
                fontSize={12}
                fontWeight={800}
                fill="#fff"
              >
                !
              </text>
            </g>
          );
        })}
        <line
          x1={pino.x}
          y1={pino.y}
          x2={topoPino.x}
          y2={topoPino.y}
          stroke="#facc15"
          strokeWidth={2}
        />
        <g className="animate-[portfolio-flutua_4s_ease-in-out_infinite]">
          <rect
            x={topoPino.x - 44}
            y={topoPino.y - 26}
            width={88}
            height={26}
            rx={6}
            fill="#facc15"
          />
          <text
            x={topoPino.x}
            y={topoPino.y - 9}
            textAnchor="middle"
            fontSize={12}
            fontWeight={800}
            fill="#18181b"
          >
            02-04-2
          </text>
        </g>
      </svg>
      <div className="flex flex-wrap gap-x-3 gap-y-1.5 border-white/10 border-t px-4 py-2.5 text-[11px] text-zinc-300">
        {Object.values(VALIDADE).map((v) => (
          <span key={v.rotulo} className="flex items-center gap-1.5">
            <span
              className="size-2.5 rounded-sm"
              style={{ background: v.cor }}
            />
            {v.rotulo}
          </span>
        ))}
        <span className="flex items-center gap-1.5">
          <span className="flex size-3 items-center justify-center rounded-full bg-red-500 font-black text-[8px] text-white">
            !
          </span>
          Ruptura
        </span>
      </div>
    </div>
  );
}

/* ── Seu ERP, sua marca ──────────────────────────────────────────────── */

const MENU_DA_MARCA = [
  "Painel da diretoria",
  "Pedidos",
  "Promotores",
  "Estoque",
  "Financeiro",
  "Seu processo",
];

export function CenaSuaMarca({ className }: { className?: string }) {
  return (
    <div className={cn("relative mx-auto w-full max-w-[580px]", className)}>
      <div className="overflow-hidden rounded-xl bg-white shadow-2xl shadow-black/50">
        <div className="flex items-center gap-2 bg-zinc-100 px-3 py-2">
          <span className="size-2.5 rounded-full bg-zinc-300" />
          <span className="size-2.5 rounded-full bg-zinc-300" />
          <span className="size-2.5 rounded-full bg-zinc-300" />
          <span className="ml-2 rounded-md bg-white px-3 py-1 text-[11px] text-zinc-500">
            erp.<b className="text-zinc-900">suaempresa</b>.com.br
          </span>
        </div>
        <div className="grid grid-cols-[34%_1fr]">
          <div className="flex flex-col gap-1 bg-[#1e3a8a] p-3">
            <span className="mb-3 flex items-center gap-2">
              <span className="flex size-7 items-center justify-center rounded-md bg-white font-black text-[#1e3a8a] text-[10px]">
                SE
              </span>
              <span className="font-bold text-[11px] text-white leading-tight">
                SUA EMPRESA
              </span>
            </span>
            {MENU_DA_MARCA.map((m, i) => (
              <span
                key={m}
                className={cn(
                  "rounded px-2 py-1 text-[10px]",
                  i === 0
                    ? "bg-white/15 font-semibold text-white"
                    : "text-blue-100/80",
                  m === "Seu processo" &&
                    "border border-yellow-300/60 border-dashed text-yellow-200",
                )}
              >
                {m}
              </span>
            ))}
          </div>
          <div className="flex flex-col gap-3 p-4">
            <span className="font-semibold text-xs text-zinc-900">
              Bom dia, diretoria
            </span>
            <div className="grid grid-cols-3 gap-2">
              {[
                ["Vendas do mês", "R$ 1,2 mi"],
                ["Visitas hoje", "184"],
                ["Rupturas", "7"],
              ].map(([rotulo, valor]) => (
                <div key={rotulo} className="rounded-md bg-zinc-50 p-2">
                  <span className="block text-[9px] text-zinc-500">
                    {rotulo}
                  </span>
                  <span className="font-bold text-[13px] text-zinc-900">
                    {valor}
                  </span>
                </div>
              ))}
            </div>
            <div className="flex h-20 items-end gap-1.5 rounded-md bg-zinc-50 p-2">
              {[40, 55, 48, 70, 62, 80, 74, 92].map((h, i) => (
                <span
                  key={i}
                  className="flex-1 rounded-sm bg-[#1e3a8a]"
                  style={{ height: `${h}%`, opacity: 0.45 + i * 0.07 }}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
      <div className="relative mt-5 rounded-xl border border-white/10 bg-zinc-900 p-4">
        <div className="mb-2 flex justify-between text-[11px] text-zinc-400">
          <span>Mês 1 · montamos e operamos junto</span>
          <span className="font-semibold text-yellow-400">
            Mês 12 · 100% seu
          </span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-white/10">
          <div className="h-full animate-[portfolio-preenche_6s_ease-out_infinite] rounded-full bg-yellow-400" />
        </div>
      </div>
    </div>
  );
}
