// Etiqueta de preço da gôndola, a mesma na Loja 3D e no editor da loja: nome, preço e, quando é o caso, o aviso.

/** Tamanho de etiqueta de gôndola (m). */
export const TAG_WIDTH_M = 0.2;
export const TAG_HEIGHT_M = 0.08;
/** A etiqueta fica um pouco à frente da beira: a régua vermelha da gôndola avança 3,1 cm além dela. */
export const TAG_FRONT_M = 0.04;
/** Desenho da etiqueta em pontos; quem precisa de uma menor escala o contexto. */
export const TAG_CANVAS = { width: 256, height: 102 };

export const formatPrice = (value: number) =>
  value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export interface PriceTag {
  name: string;
  price: number | null;
  /** Cor da situação (oferta, esgotado, repor); sem ela, a etiqueta é branca. */
  color?: string | null;
  status?: string | null;
}

/** Distância do tampo ao meio da etiqueta: com a frente livre, o topo dela fica no tampo, sem cobrir o produto. */
export const tagDropM = (hasOpenFront: boolean) =>
  hasOpenFront ? TAG_HEIGHT_M / 2 : 0;

export function drawPriceTag(context: CanvasRenderingContext2D, tag: PriceTag) {
  const { width, height } = TAG_CANVAS;
  context.fillStyle = tag.color ?? "#ffffff";
  context.fillRect(0, 0, width, height);
  // Borda fina: a etiqueta branca não some no tampo claro.
  context.strokeStyle = "#cbd5e1";
  context.lineWidth = 4;
  context.strokeRect(2, 2, width - 4, height - 4);
  context.fillStyle = tag.color ? "#ffffff" : "#111827";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.font = "bold 21px system-ui, sans-serif";
  context.fillText(tag.name.slice(0, 26), width / 2, 18, 240);
  context.font = "bold 38px system-ui, sans-serif";
  context.fillText(formatPrice(tag.price ?? 0), width / 2, 50, 240);
  if (!tag.status) return;
  context.font = "bold 18px system-ui, sans-serif";
  context.fillText(tag.status, width / 2, 84, 240);
}
