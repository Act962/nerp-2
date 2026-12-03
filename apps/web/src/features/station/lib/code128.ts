// Código de barras Code 128 da etiqueta de endereço da sala NERP (spec 0134). Cópia do encoder do WMS do NERP
// (`features/wms/lib/code128.ts` lá), para a etiqueta do 3D ser a mesma da impressa. Repositórios diferentes: a cópia
// é o preço de não ter pacote compartilhado.

const PATTERNS = [
  "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312", "132212", "221213",
  "221312", "231212", "112232", "122132", "122231", "113222", "123122", "123221", "223211", "221132",
  "221231", "213212", "223112", "312131", "311222", "321122", "321221", "312212", "322112", "322211",
  "212123", "212321", "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313",
  "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121", "313121", "211331",
  "231131", "213113", "213311", "213131", "311123", "311321", "331121", "312113", "312311", "332111",
  "314111", "221411", "431111", "111224", "111422", "121124", "121421", "141122", "141221", "112214",
  "112412", "122114", "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111",
  "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112", "421211", "212141",
  "214121", "412121", "111143", "111341", "131141", "114113", "114311", "411113", "411311", "113141",
  "114131", "311141", "411131", "211412", "211214", "211232",
] as const;

const START_B = 104;
const START_C = 105;
const STOP = "2331112";
const CHECKSUM_MODULO = 103;

/** Largura de cada barra e espaço, alternando, a começar por barra. */
export function code128Widths(text: string): number[] {
  const isNumeric = /^\d+$/.test(text) && text.length % 2 === 0;
  const values = isNumeric
    ? (text.match(/\d\d/g) ?? []).map(Number)
    : [...text].map((character) => Math.min(94, Math.max(0, character.charCodeAt(0) - 32)));
  const start = isNumeric ? START_C : START_B;
  const checksum = values.reduce((total, value, index) => total + value * (index + 1), start) % CHECKSUM_MODULO;
  return [...[PATTERNS[start], ...values.map((value) => PATTERNS[value]), PATTERNS[checksum], STOP].join("")].map(Number);
}

/** Os dígitos do endereço, sem separador ("01-03-02-01" → "01030201"). */
export function addressBarcodeText(address: string): string {
  const digits = address.replace(/\D/g, "");
  return digits.length > 0 && digits.length % 2 === 0 ? digits : address.toUpperCase();
}
