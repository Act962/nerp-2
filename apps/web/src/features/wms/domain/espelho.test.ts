import { describe, expect, it } from "vitest";
import {
  type EnderecoDoErp,
  type MedidaAtual,
  planejarEspelho,
  planejarMedidas,
  posicionarRuas,
} from "./espelho";

let sequencia = 0;
const proximoId = () => {
  sequencia += 1;
  return String(sequencia);
};
const endereco = (
  rua: string,
  predio: number,
  nivel: number,
  apto: number,
): EnderecoDoErp => ({
  identificador: proximoId(),
  rua,
  predio,
  nivel,
  apto,
  filial: "2",
  codigoBarras: null,
  bloqueado: null,
});

/** Prédio comum: chão com `aptosNoChao` de picking e `niveisAcima` níveis de 2 paletes. */
const predioComum = (
  rua: string,
  predio: number,
  aptosNoChao: number,
  niveisAcima: number,
) => [
  ...Array.from({ length: aptosNoChao }, (_, index) =>
    endereco(rua, predio, 1, index + 1),
  ),
  ...Array.from({ length: niveisAcima }, (_, index) => [
    endereco(rua, predio, index + 2, 1),
    endereco(rua, predio, index + 2, 2),
  ]).flat(),
];

const planejar = (enderecos: EnderecoDoErp[]) =>
  planejarEspelho({ filialDoGalpao: "2", enderecos, lotes: [], pickings: [] });

const MEDIDAS = { positionWidthMm: 1000, depthMm: 600, aisleMm: 2000 };

describe("espelho do WMS do cliente", () => {
  it("prédio só de chão fica com a largura dos outros e divide os aptos dentro", () => {
    const plano = planejar([
      ...predioComum("1", 1, 8, 3),
      ...Array.from({ length: 24 }, (_, index) =>
        endereco("1", 2, 1, index + 1),
      ),
    ]);
    const [comum, soChao] = plano.ruas[0].predios;
    expect(comum.vaos).toBe(2);
    expect(soChao.vaos).toBe(2);
    expect(soChao.aptosPorNivel[1]).toBe(24);
  });

  it("galpão sem prédio com nível acima não muda a largura", () => {
    const plano = planejar(
      Array.from({ length: 3 }, (_, index) => endereco("1", 1, 1, index + 1)),
    );
    expect(plano.ruas[0].predios[0].vaos).toBe(3);
  });

  it("uma fileira por rua sem lados opostos", () => {
    const plano = planejar([
      ...predioComum("1", 1, 2, 1),
      ...predioComum("1", 2, 2, 1),
      ...predioComum("2", 1, 2, 1),
    ]);
    const posicoes = posicionarRuas(plano.ruas, MEDIDAS, {
      ladosOpostos: false,
      margemM: 0,
    });
    expect(posicoes.get("1|1")).toMatchObject({ x: 0, y: 0, rotation: 0 });
    expect(posicoes.get("1|2")).toMatchObject({ x: 2, y: 0, rotation: 0 });
    expect(posicoes.get("2|1")).toMatchObject({ x: 0, y: 2.6 });
  });

  it("ímpares e pares frente a frente, com a rua seguinte costas com costas", () => {
    const plano = planejar([
      ...[1, 2, 3, 4].flatMap((predio) => predioComum("1", predio, 2, 1)),
      ...predioComum("2", 1, 2, 1),
    ]);
    const posicoes = posicionarRuas(plano.ruas, MEDIDAS, {
      ladosOpostos: true,
      margemM: 0,
    });
    expect(posicoes.get("1|1")).toMatchObject({ x: 0, y: 0, rotation: 0 });
    expect(posicoes.get("1|3")).toMatchObject({ x: 2, y: 0, rotation: 0 });
    expect(posicoes.get("1|2")).toMatchObject({ x: 0, y: 2.6, rotation: 180 });
    expect(posicoes.get("1|4")).toMatchObject({ x: 2, y: 2.6, rotation: 180 });
    expect(posicoes.get("2|1")).toMatchObject({ x: 0, y: 3.2, rotation: 0 });
  });

  it("medida da caixa só preenche o vazio e ignora lixo do ERP", () => {
    const vazio: MedidaAtual = {
      packHeightMm: null,
      packWidthMm: null,
      packDepthMm: null,
      grossWeightG: null,
    };
    const gravar = planejarMedidas({
      filialDoGalpao: "2",
      medidas: [
        {
          codigoProduto: "A",
          altura: 200,
          largura: 300,
          comprimento: 10,
          pesoBruto: null,
          filial: "2",
        },
        {
          codigoProduto: "B",
          altura: 250,
          largura: 250,
          comprimento: 250,
          pesoBruto: null,
          filial: "2",
        },
        {
          codigoProduto: "A",
          altura: 999,
          largura: 999,
          comprimento: 999,
          pesoBruto: null,
          filial: "1",
        },
        {
          codigoProduto: "C",
          altura: 1.7893e14,
          largura: null,
          comprimento: null,
          pesoBruto: null,
          filial: "2",
        },
      ],
      atuais: new Map([
        ["A", vazio],
        ["B", { ...vazio, packHeightMm: 120 }],
        ["C", vazio],
      ]),
    });
    expect(gravar.get("A")).toEqual({ packHeightMm: 200, packWidthMm: 300 });
    expect(gravar.get("B")).toEqual({ packWidthMm: 250, packDepthMm: 250 });
    expect(gravar.has("C")).toBe(false);
  });
});
