"use client";

import { QRCodeSVG } from "qrcode.react";
import { addressBarcodeText, code128Widths } from "../lib/code128";

/** Etiqueta de longarina: 20 × 8 cm, como as de porta-palete de CD. */
export const ADDRESS_LABEL_WIDTH_MM = 200;
export const ADDRESS_LABEL_HEIGHT_MM = 80;

/** Endereço do QR: abre o WMS do NERP já no endereço, para o estoquista pôr, mover ou retirar. Exige login. */
export function addressQrUrl(
  origin: string,
  warehouseId: string,
  address: string,
) {
  return `${origin}/wms/${warehouseId}?endereco=${encodeURIComponent(address)}`;
}

/** Fonte monoespaçada: cada caractere ocupa ~0,6 da altura. Endereço longo (máscara com mais campos) encolhe para caber. */
const ADDRESS_AREA_MM = 112;
const addressFontMm = (address: string) =>
  Math.min(19, ADDRESS_AREA_MM / (address.length * 0.6));

function Barcode({ text, heightMm }: { text: string; heightMm: number }) {
  const widths = code128Widths(text);
  const totalModules = widths.reduce((total, width) => total + width, 0);
  let cursor = 0;
  const bars = widths.flatMap((width, index) => {
    const x = cursor;
    cursor += width;
    return index % 2 === 0
      ? [<rect key={index} x={x} y={0} width={width} height={1} />]
      : [];
  });
  return (
    <svg
      viewBox={`0 0 ${totalModules} 1`}
      preserveAspectRatio="none"
      style={{ width: "100%", height: `${heightMm}mm` }}
      aria-hidden
    >
      {bars}
    </svg>
  );
}

/**
 * Etiqueta de endereço do WMS: código grande, código de barras (Code 128 com os dígitos do endereço), QR que abre o
 * endereço no NERP e a marca ÓRBITA HUB. A seta ▲ diz que o endereço é o nível que fica em cima da longarina.
 */
export function AddressLabel({
  address,
  qrUrl,
  caption,
}: {
  address: string;
  qrUrl: string;
  caption?: string;
}) {
  const barcodeText = addressBarcodeText(address);
  return (
    <div
      className="flex items-stretch gap-[4mm] overflow-hidden rounded-[2mm] border border-neutral-300 bg-white p-[4mm] text-black"
      style={{
        width: `${ADDRESS_LABEL_WIDTH_MM}mm`,
        height: `${ADDRESS_LABEL_HEIGHT_MM}mm`,
      }}
    >
      <div className="flex min-w-0 flex-1 flex-col justify-between">
        <div className="flex items-start justify-between gap-[3mm]">
          <p
            className="font-mono font-bold leading-none tracking-tight"
            style={{ fontSize: `${addressFontMm(address)}mm` }}
          >
            {address}
          </p>
          <span
            className="leading-none"
            style={{ fontSize: "12mm" }}
            aria-label="Nível acima da longarina"
          >
            ▲
          </span>
        </div>
        <div>
          <Barcode text={barcodeText} heightMm={14} />
          <div className="mt-[1mm] flex items-end justify-between">
            <span className="font-mono" style={{ fontSize: "4mm" }}>
              {barcodeText}
            </span>
            <span
              className="truncate text-neutral-600"
              style={{ fontSize: "3.2mm" }}
            >
              {caption}
            </span>
          </div>
        </div>
      </div>
      <div className="flex shrink-0 flex-col items-center justify-between">
        <QRCodeSVG
          value={qrUrl}
          level="M"
          marginSize={0}
          style={{ width: "52mm", height: "52mm" }}
        />
        {/* O logo do NERP é branco: o filtro deixa preto para o fundo branco da etiqueta. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/orbita-hub.svg"
          alt="ÓRBITA HUB"
          style={{ height: "10mm", filter: "brightness(0)" }}
        />
      </div>
    </div>
  );
}
