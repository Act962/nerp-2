import { unitAllowsDecimal, unitLabel } from "@/features/products/lib/units";

/**
 * Sufixo do preço na loja: "/kg" para quem vende por quilo (litro, metro...),
 * nada para quem vende por unidade — "R$ 42,00 /un" só polui o card.
 */
export function sufixoDoPreco(unidade: string | null | undefined): string {
  if (!unidade || unidade === "UN") return "";
  return `/${unitLabel(unidade)}`;
}

/** "2 kg", "3 un." — quantidade do pedido dita na unidade do produto. */
export function quantidadeComUnidade(
  quantidade: number,
  unidade: string | null | undefined,
): string {
  const numero = quantidade.toLocaleString("pt-BR", {
    maximumFractionDigits: 3,
  });
  if (!unidade || unidade === "UN") return `${numero} un.`;
  return `${numero} ${unitLabel(unidade)}`;
}

/** Passo do "+/−": meio quilo para quem vende por peso, 1 para o resto. */
export function passoDaQuantidade(unidade: string | null | undefined): number {
  return unitAllowsDecimal(unidade) ? 0.5 : 1;
}

/**
 * Quantidade que a loja aceita para o produto: fração (até grama) só em
 * unidade de peso/volume/medida; unidade, caixa, peça e par são inteiros.
 * O checkout confere de novo no servidor — o "+/−" não é a única porta.
 */
export function quantidadeValida(
  quantidade: number,
  unidade: string | null | undefined,
): boolean {
  if (!Number.isFinite(quantidade) || quantidade <= 0) return false;
  if (!unitAllowsDecimal(unidade)) return Number.isInteger(quantidade);
  return Math.abs(quantidade * 1000 - Math.round(quantidade * 1000)) < 1e-6;
}

/** Total da linha em centavos certos: 1,5 kg × R$ 13,44 não vira 20,159999. */
export function totalDaLinha(
  precoUnitario: number,
  quantidade: number,
): number {
  return Math.round(precoUnitario * quantidade * 100) / 100;
}
