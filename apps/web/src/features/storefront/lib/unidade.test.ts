import { describe, expect, it } from "vitest";
import {
  passoDaQuantidade,
  quantidadeComUnidade,
  quantidadeValida,
  sufixoDoPreco,
  totalDaLinha,
} from "./unidade";

describe("sufixoDoPreco", () => {
  it("mostra /kg para quem vende por quilo", () => {
    expect(sufixoDoPreco("KG")).toBe("/kg");
  });

  it("não polui o preço de quem vende por unidade", () => {
    expect(sufixoDoPreco("UN")).toBe("");
    expect(sufixoDoPreco(null)).toBe("");
  });
});

describe("quantidadeComUnidade", () => {
  it("diz a quantidade na unidade do produto", () => {
    expect(quantidadeComUnidade(2, "KG")).toBe("2 kg");
    expect(quantidadeComUnidade(1.5, "KG")).toBe("1,5 kg");
    expect(quantidadeComUnidade(3, "UN")).toBe("3 un.");
    expect(quantidadeComUnidade(3, undefined)).toBe("3 un.");
  });
});

describe("meio quilo", () => {
  it("anda de 0,5 em 0,5 só em produto por peso", () => {
    expect(passoDaQuantidade("KG")).toBe(0.5);
    expect(passoDaQuantidade("UN")).toBe(1);
  });

  it("aceita fração em kg e recusa em unidade", () => {
    expect(quantidadeValida(0.5, "KG")).toBe(true);
    expect(quantidadeValida(1.25, "KG")).toBe(true);
    expect(quantidadeValida(1.5, "UN")).toBe(false);
    expect(quantidadeValida(2, "UN")).toBe(true);
    expect(quantidadeValida(0, "KG")).toBe(false);
    expect(quantidadeValida(0.0001, "KG")).toBe(false);
  });

  it("fecha o total da linha em centavos", () => {
    expect(totalDaLinha(13.44, 1.5)).toBe(20.16);
    expect(totalDaLinha(67, 0.5)).toBe(33.5);
  });
});
