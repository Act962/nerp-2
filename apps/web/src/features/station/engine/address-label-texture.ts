// Etiqueta de endereço da longarina (spec 0134) desenhada num canvas: o mesmo padrão da impressa pelo WMS do NERP
// (20 × 8 cm, código grande, código de barras, QR do endereço e marca ÓRBITA HUB).
import QRCode from "qrcode";
import * as THREE from "three";
import { addressBarcodeText, code128Widths } from "../lib/code128";

const WIDTH_PX = 500;
const HEIGHT_PX = 200;
const PADDING_PX = 10;
const ARROW_SPACE_PX = 46;
const MAX_ADDRESS_FONT_PX = 62;
const MIN_ADDRESS_FONT_PX = 24;

export function addressLabelTexture(address: string, qrText: string | null): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH_PX;
  canvas.height = HEIGHT_PX;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, WIDTH_PX, HEIGHT_PX);
  context.fillStyle = "#000000";

  const qrSize = HEIGHT_PX - PADDING_PX * 2 - 28;
  const leftWidth = WIDTH_PX - qrSize - PADDING_PX * 3;

  // O código encolhe até caber ao lado da seta: medido de verdade, não estimado (o último número sumia atrás dela).
  context.textBaseline = "top";
  const textWidth = leftWidth - ARROW_SPACE_PX;
  let fontPx = MAX_ADDRESS_FONT_PX;
  context.font = `bold ${fontPx}px ui-monospace, Menlo, monospace`;
  while (fontPx > MIN_ADDRESS_FONT_PX && context.measureText(address).width > textWidth) {
    fontPx -= 2;
    context.font = `bold ${fontPx}px ui-monospace, Menlo, monospace`;
  }
  context.fillText(address, PADDING_PX, PADDING_PX + 4);
  context.font = "bold 36px sans-serif";
  context.fillText("▲", PADDING_PX + leftWidth - ARROW_SPACE_PX + 10, PADDING_PX + 4);

  const barcodeText = addressBarcodeText(address);
  const widths = code128Widths(barcodeText);
  const moduleWidth = leftWidth / widths.reduce((total, width) => total + width, 0);
  let cursor = PADDING_PX;
  widths.forEach((width, index) => {
    if (index % 2 === 0) context.fillRect(cursor, 92, width * moduleWidth, 64);
    cursor += width * moduleWidth;
  });
  context.font = "18px ui-monospace, Menlo, monospace";
  context.fillText(barcodeText, PADDING_PX, 162);

  const qrLeft = WIDTH_PX - qrSize - PADDING_PX;
  if (qrText) {
    const qr = QRCode.create(qrText, { errorCorrectionLevel: "M" });
    const cell = qrSize / qr.modules.size;
    for (let row = 0; row < qr.modules.size; row++) {
      for (let column = 0; column < qr.modules.size; column++) {
        if (qr.modules.get(row, column)) context.fillRect(qrLeft + column * cell, PADDING_PX + row * cell, Math.ceil(cell), Math.ceil(cell));
      }
    }
  }
  context.font = "bold 20px sans-serif";
  context.textAlign = "center";
  context.fillText("ÓRBITA HUB", qrLeft + qrSize / 2, HEIGHT_PX - PADDING_PX - 20);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
