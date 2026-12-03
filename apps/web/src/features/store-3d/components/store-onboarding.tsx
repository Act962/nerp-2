"use client";

// Passo a passo da primeira entrada na Loja 3D (specs/loja-3d.md, RF-5). A marca de "já visto" fica no aparelho.
import { useState } from "react";

const STEPS = [
  {
    title: "Bem-vindo à loja!",
    text: "Você entrou com o seu carrinho. Passeie pelos corredores como numa loja de verdade.",
  },
  {
    title: "Para andar",
    text: "Use o joystick no canto da tela: para cima anda, para os lados vira. Arraste a tela para olhar em volta.",
  },
  {
    title: "Viu algo que gostou?",
    text: "Toque no produto da prateleira para ver preço, validade e colocar no carrinho. A estrela girando é oferta.",
  },
  {
    title: "Perdido?",
    text: "Toque no mapa do canto para ver a loja inteira e ir direto a qualquer ponto.",
  },
  {
    title: "Na hora de pagar",
    text: "Toque no carrinho para ver o cupom e finalizar a compra.",
  },
];

export function StoreOnboarding({ onDone }: { onDone: () => void }) {
  const [stepIndex, setStepIndex] = useState(0);
  const step = STEPS[stepIndex];
  const isLast = stepIndex === STEPS.length - 1;
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-4 sm:items-center"
      role="dialog"
      aria-label="Passo a passo da loja"
    >
      <div className="w-full max-w-sm rounded-2xl bg-white p-5 text-slate-900 shadow-2xl">
        <p className="text-xs font-semibold text-cyan-600">
          Passo {stepIndex + 1} de {STEPS.length}
        </p>
        <p className="mt-1 text-lg font-bold">{step.title}</p>
        <p className="mt-2 text-sm text-slate-600">{step.text}</p>
        <div className="mt-4 flex gap-1">
          {STEPS.map((item, index) => (
            <span
              key={item.title}
              className={`h-1.5 flex-1 rounded-full ${index <= stepIndex ? "bg-cyan-500" : "bg-slate-200"}`}
            />
          ))}
        </div>
        <div className="mt-5 flex justify-between">
          <button
            type="button"
            onClick={onDone}
            className="px-2 py-2 text-sm text-slate-500"
          >
            Pular
          </button>
          <button
            type="button"
            onClick={() => (isLast ? onDone() : setStepIndex(stepIndex + 1))}
            className="rounded-xl bg-cyan-600 px-5 py-2 text-sm font-semibold text-white"
          >
            {isLast ? "Começar" : "Próximo"}
          </button>
        </div>
      </div>
    </div>
  );
}
