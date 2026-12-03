// Foto do produto recortada para a prateleira da Loja 3D (specs/loja-3d.md, RF-6): sem o fundo e sem as sobras em volta,
// para o produto ficar em pé na prateleira como uma embalagem de verdade.
// - PNG que já tem fundo transparente: só corta as sobras.
// - Foto com fundo liso (o branco de estúdio, quase sempre): o fundo some a partir das bordas, até onde a cor continua
//   parecida. O miolo do produto não é tocado, mesmo que tenha a mesma cor do fundo, porque não encosta na borda.
// - Foto com cenário (fundo não liso): fica inteira, só cortada.

const MAX_SIDE_PX = 512;
/** Distância de cor (RGB) que ainda conta como o mesmo fundo. */
const BACKGROUND_TOLERANCE = 42;
/** Pedaço com pelo menos esta parte do maior bloco ainda é produto (o resto é sobra solta do recorte). */
const MIN_PIECE_RATIO = 0.1;
/** Já tem transparência quando a borda tem pixels quase invisíveis. */
const TRANSPARENT_ALPHA = 24;

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = url;
  });
}

const colorDistance = (
  data: Uint8ClampedArray,
  index: number,
  red: number,
  green: number,
  blue: number,
) =>
  Math.hypot(
    data[index] - red,
    data[index + 1] - green,
    data[index + 2] - blue,
  );

/** Cor do fundo: a mediana de cada canal nas bordas da foto. */
function borderColor(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): [number, number, number] {
  const channels: [number[], number[], number[]] = [[], [], []];
  const sample = (x: number, y: number) => {
    const index = (y * width + x) * 4;
    channels[0].push(data[index]);
    channels[1].push(data[index + 1]);
    channels[2].push(data[index + 2]);
  };
  for (let x = 0; x < width; x++) {
    sample(x, 0);
    sample(x, height - 1);
  }
  for (let y = 0; y < height; y++) {
    sample(0, y);
    sample(width - 1, y);
  }
  const median = (values: number[]) =>
    values.sort((first, second) => first - second)[
      Math.floor(values.length / 2)
    ];
  return [median(channels[0]), median(channels[1]), median(channels[2])];
}

/** Apaga o fundo liso a partir das bordas (preenchimento por vizinhança). Devolve quantos pixels sumiram. */
function removeEdgeBackground(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): number {
  const [red, green, blue] = borderColor(data, width, height);
  const visited = new Uint8Array(width * height);
  const queue: number[] = [];
  const push = (x: number, y: number) => {
    const pixel = y * width + x;
    if (visited[pixel]) return;
    visited[pixel] = 1;
    if (
      colorDistance(data, pixel * 4, red, green, blue) <= BACKGROUND_TOLERANCE
    )
      queue.push(pixel);
  };
  for (let x = 0; x < width; x++) {
    push(x, 0);
    push(x, height - 1);
  }
  for (let y = 0; y < height; y++) {
    push(0, y);
    push(width - 1, y);
  }
  let removed = 0;
  while (queue.length) {
    const pixel = queue.pop()!;
    data[pixel * 4 + 3] = 0;
    removed++;
    const x = pixel % width;
    const y = Math.floor(pixel / width);
    if (x > 0) push(x - 1, y);
    if (x < width - 1) push(x + 1, y);
    if (y > 0) push(x, y - 1);
    if (y < height - 1) push(x, y + 1);
  }
  return removed;
}

function hasTransparentBorder(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): boolean {
  let transparent = 0;
  for (let x = 0; x < width; x++) {
    if (data[x * 4 + 3] < TRANSPARENT_ALPHA) transparent++;
    if (data[((height - 1) * width + x) * 4 + 3] < TRANSPARENT_ALPHA)
      transparent++;
  }
  return transparent > width * 0.5;
}

/** Corta as sobras transparentes em volta: a base do produto fica rente à prateleira. */
function trimmed(
  source: HTMLCanvasElement,
  data: Uint8ClampedArray,
): HTMLCanvasElement {
  const { width, height } = source;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] < 128) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0) return source;
  const canvas = document.createElement("canvas");
  canvas.width = maxX - minX + 1;
  canvas.height = maxY - minY + 1;
  canvas
    .getContext("2d")!
    .drawImage(
      source,
      minX,
      minY,
      canvas.width,
      canvas.height,
      0,
      0,
      canvas.width,
      canvas.height,
    );
  return canvas;
}

/**
 * Conserta o recorte: ficam os blocos grandes do produto (sobras soltas somem) e, em cada linha, tudo entre a borda
 * esquerda e a direita deles volta a ser produto. O recorte pelo fundo come as partes da embalagem da cor do fundo que
 * encostam na borda (rótulo branco em foto de fundo branco): deixava a embalagem com mordidas e, com uma faixa branca
 * de lado a lado, partida em dois. As linhas vazias entre os pedaços são preenchidas.
 */
function repairBody(data: Uint8ClampedArray, width: number, height: number) {
  const isSolid = (pixel: number) => data[pixel * 4 + 3] >= 128;
  const label = new Int32Array(width * height).fill(-1);
  const sizes: number[] = [];
  for (let start = 0; start < label.length; start++) {
    if (label[start] >= 0 || !isSolid(start)) continue;
    const piece = sizes.length;
    const stack = [start];
    label[start] = piece;
    let size = 0;
    while (stack.length) {
      const pixel = stack.pop() as number;
      size++;
      const x = pixel % width;
      const neighbors = [
        x > 0 ? pixel - 1 : -1,
        x < width - 1 ? pixel + 1 : -1,
        pixel - width,
        pixel + width,
      ];
      for (const neighbor of neighbors) {
        if (neighbor < 0 || neighbor >= label.length) continue;
        if (label[neighbor] >= 0 || !isSolid(neighbor)) continue;
        label[neighbor] = piece;
        stack.push(neighbor);
      }
    }
    sizes.push(size);
  }
  if (!sizes.length) return;
  const minimum =
    sizes.reduce((most, size) => Math.max(most, size), 0) * MIN_PIECE_RATIO;
  const spans: ({ from: number; to: number } | null)[] = [];
  for (let y = 0; y < height; y++) {
    let from = -1;
    let to = -1;
    for (let x = 0; x < width; x++) {
      const piece = label[y * width + x];
      if (piece < 0 || sizes[piece] < minimum) continue;
      if (from < 0) from = x;
      to = x;
    }
    spans.push(from < 0 ? null : { from, to });
  }
  const lastRow = spans.findLastIndex((span) => span !== null);
  let above: { from: number; to: number } | null = null;
  for (let y = 0; y < height; y++) {
    const span: { from: number; to: number } | null =
      spans[y] ?? (y < lastRow ? above : null);
    above = span;
    for (let x = 0; x < width; x++)
      data[(y * width + x) * 4 + 3] =
        span && x >= span.from && x <= span.to ? 255 : 0;
  }
}

/** Foto pronta para a prateleira, ou `null` se não abriu (ou veio de um servidor que não deixa ler os pixels). */
export async function cutOutBackground(
  url: string,
): Promise<HTMLCanvasElement | null> {
  const image = await loadImage(url);
  if (!image || !image.naturalWidth || !image.naturalHeight) return null;
  const scale = Math.min(
    1,
    MAX_SIDE_PX / Math.max(image.naturalWidth, image.naturalHeight),
  );
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  let pixels: ImageData;
  try {
    pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  } catch {
    // Foto de outro domínio sem permissão (CORS): o WebGL também não aceitaria; vira o cartão com o nome.
    return null;
  }
  if (!hasTransparentBorder(pixels.data, canvas.width, canvas.height)) {
    removeEdgeBackground(pixels.data, canvas.width, canvas.height);
    // Só quando o fundo saiu aqui: a cor dos pontos apagados continua na foto e pode voltar.
    repairBody(pixels.data, canvas.width, canvas.height);
    context.putImageData(pixels, 0, 0);
  }
  return trimmed(canvas, pixels.data);
}

/** Sem foto (ou foto que não abriu): uma etiqueta em pé com o nome, na cor dada. */
export function nameCardCanvas(name: string, color: string): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 150;
  canvas.height = 200;
  const context = canvas.getContext("2d")!;
  context.fillStyle = color;
  context.beginPath();
  context.roundRect(4, 4, 142, 192, 18);
  context.fill();
  context.fillStyle = "#ffffff";
  context.font = "bold 18px system-ui, sans-serif";
  context.textAlign = "center";
  const lines: string[] = [];
  name.split(/\s+/).forEach((word) => {
    const last = lines[lines.length - 1];
    if (last && context.measureText(`${last} ${word}`).width < 126)
      lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  });
  const visible = lines.slice(0, 6);
  visible.forEach((line, index) =>
    context.fillText(
      line,
      75,
      100 - (visible.length - 1) * 11 + index * 22,
      130,
    ),
  );
  return canvas;
}
