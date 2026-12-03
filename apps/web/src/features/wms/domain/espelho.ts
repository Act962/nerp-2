// Espelho do WMS do cliente (spec wms-espelho-swms): regra pura, sem banco e sem saber de que WMS veio. Recebe as linhas
// já lidas pelo mapeamento de banco (endereço, lote, picking) e diz que estrutura, lotes e pickings o galpão espelhado
// deve ter. Só existe endereço que existe no ERP: vão sem endereço fica vazio, nada é inventado.

export interface EnderecoDoErp {
  identificador: string;
  rua: string;
  predio: number;
  nivel: number;
  apto: number;
  filial: string | null;
  codigoBarras: string | null;
  bloqueado: boolean | null;
}

export interface LoteDoErp {
  /** De que mapeamento veio: o pulmão/área ou o picking em tabela à parte. */
  origem: "lote" | "lotePicking";
  identificador: string;
  codigoProduto: string;
  codigoEndereco: string;
  quantidade: number;
  lote: string | null;
  validade: string | null;
  filial: string | null;
}

export interface PickingDoErp {
  identificador: string;
  codigoProduto: string;
  codigoEndereco: string;
  quantidade: number | null;
  capacidade: number | null;
  minimo: number | null;
  percentualReposicao: number | null;
  lote: string | null;
  validade: string | null;
  filial: string | null;
}

export interface PredioEspelhado {
  predio: number;
  /** Vãos de 1 até o maior apto com endereço; cada um com os níveis que o ERP tem nele. */
  aptos: { apto: number; niveis: number[] }[];
  maiorNivel: number;
  /**
   * Vãos de palete do prédio: o nível com menos aptos (no CD comum, o pulmão com 2 paletes por nível). É a largura do
   * prédio; nível com mais aptos (o picking no chão) divide essa mesma largura.
   */
  vaos: number;
  /** Quantos aptos cada nível tem (nível → aptos). */
  aptosPorNivel: Record<number, number>;
}

export interface RuaEspelhada {
  rua: string;
  predios: PredioEspelhado[];
}

/** Chave do endereço dentro do galpão do NERP: rua, prédio, nível e apto. */
export const chaveDoEndereco = (endereco: {
  rua: string;
  predio: number;
  nivel: number;
  apto: number;
}) => `${endereco.rua}|${endereco.predio}|${endereco.nivel}|${endereco.apto}`;

export interface LoteEspelhado {
  externalId: string;
  codigoProduto: string;
  chaveEndereco: string;
  quantidade: number;
  lote: string | null;
  validade: string | null;
}

export interface PickingEspelhado {
  chaveEndereco: string;
  codigoProduto: string;
  minimo: number | null;
  maximo: number | null;
}

export interface PlanoDoEspelho {
  ruas: RuaEspelhada[];
  lotes: LoteEspelhado[];
  pickings: PickingEspelhado[];
  avisos: string[];
  enderecos: number;
}

function vaosDoPredio(aptos: Map<number, Set<number>>) {
  const aptosPorNivel: Record<number, number> = {};
  for (const niveis of aptos.values())
    for (const nivel of niveis)
      aptosPorNivel[nivel] = (aptosPorNivel[nivel] ?? 0) + 1;
  return {
    vaos: Math.max(1, Math.min(...Object.values(aptosPorNivel))),
    aptosPorNivel,
  };
}

/**
 * Prédio só de chão (sem nível acima) tem a largura dos outros do galpão, com os aptos de picking divididos dentro:
 * sem isso cada apto vira um vão de palete e a rua estica (24 aptos = 31 m). Padrão = os vãos mais comuns entre os
 * prédios com nível acima; galpão sem nenhum deles fica como está.
 */
function comLarguraPadrao(ruas: RuaEspelhada[]): RuaEspelhada[] {
  const contagem = new Map<number, number>();
  for (const rua of ruas)
    for (const predio of rua.predios)
      if (predio.maiorNivel > 1)
        contagem.set(predio.vaos, (contagem.get(predio.vaos) ?? 0) + 1);
  const [vaosPadrao] = [...contagem.entries()].sort(
    (first, second) => second[1] - first[1] || first[0] - second[0],
  )[0] ?? [null];
  if (vaosPadrao === null) return ruas;
  return ruas.map((rua) => ({
    ...rua,
    predios: rua.predios.map((predio) =>
      predio.maiorNivel > 1 ? predio : { ...predio, vaos: vaosPadrao },
    ),
  }));
}

const ordemDaRua = (first: string, second: string) =>
  first.localeCompare(second, "pt-BR", { numeric: true });

/** O que pertence à filial do galpão. Sem filial no galpão ou na linha, a linha entra. */
const daFilial = (filialDoGalpao: string | null, filial: string | null) =>
  !filialDoGalpao || !filial || filial === filialDoGalpao;

export function planejarEspelho(input: {
  filialDoGalpao: string | null;
  enderecos: EnderecoDoErp[];
  lotes: LoteDoErp[];
  pickings: PickingDoErp[];
}): PlanoDoEspelho {
  const avisos: string[] = [];
  const enderecos = input.enderecos.filter(
    (endereco) =>
      daFilial(input.filialDoGalpao, endereco.filial) &&
      endereco.predio >= 1 &&
      endereco.nivel >= 1 &&
      endereco.apto >= 1,
  );
  const foraDaGrade = input.enderecos.filter(
    (endereco) =>
      daFilial(input.filialDoGalpao, endereco.filial) &&
      (endereco.predio < 1 || endereco.nivel < 1 || endereco.apto < 1),
  ).length;
  if (foraDaGrade > 0)
    avisos.push(
      `${foraDaGrade} endereço(s) com prédio, nível ou apto abaixo de 1 ficaram de fora: confira a conversão "conta a partir de 0" no mapeamento.`,
    );

  const porIdentificador = new Map<string, EnderecoDoErp>();
  const porChave = new Map<string, EnderecoDoErp>();
  for (const endereco of enderecos) {
    if (porChave.has(chaveDoEndereco(endereco))) continue;
    porIdentificador.set(endereco.identificador, endereco);
    porChave.set(chaveDoEndereco(endereco), endereco);
  }
  if (porChave.size < enderecos.length)
    avisos.push(
      `${enderecos.length - porChave.size} endereço(s) repetido(s) (mesma rua, prédio, nível e apto) entraram uma vez só.`,
    );

  const ruas = new Map<string, Map<number, Map<number, Set<number>>>>();
  for (const endereco of porChave.values()) {
    const predios = ruas.get(endereco.rua) ?? new Map();
    const aptos =
      predios.get(endereco.predio) ?? new Map<number, Set<number>>();
    const niveis = aptos.get(endereco.apto) ?? new Set<number>();
    niveis.add(endereco.nivel);
    aptos.set(endereco.apto, niveis);
    predios.set(endereco.predio, aptos);
    ruas.set(endereco.rua, predios);
  }
  const ruasEspelhadas: RuaEspelhada[] = comLarguraPadrao(
    [...ruas.entries()]
      .sort(([first], [second]) => ordemDaRua(first, second))
      .map(([rua, predios]) => ({
        rua,
        predios: [...predios.entries()]
          .sort(([first], [second]) => first - second)
          .map(([predio, aptos]) => {
            const maiorApto = Math.max(...aptos.keys());
            return {
              predio,
              aptos: Array.from({ length: maiorApto }, (_, index) => ({
                apto: index + 1,
                niveis: [...(aptos.get(index + 1) ?? [])].sort(
                  (first, second) => first - second,
                ),
              })),
              maiorNivel: Math.max(
                ...[...aptos.values()].flatMap((niveis) => [...niveis]),
              ),
              ...vaosDoPredio(aptos),
            };
          }),
      })),
  );

  const lotes: LoteEspelhado[] = [];
  let lotesSemEndereco = 0;
  for (const lote of input.lotes) {
    if (!daFilial(input.filialDoGalpao, lote.filial) || lote.quantidade <= 0)
      continue;
    const endereco = porIdentificador.get(lote.codigoEndereco);
    if (!endereco) {
      lotesSemEndereco += 1;
      continue;
    }
    lotes.push({
      externalId: `${lote.origem}:${lote.identificador}:${lote.codigoProduto}:${lote.lote ?? ""}`,
      codigoProduto: lote.codigoProduto,
      chaveEndereco: chaveDoEndereco(endereco),
      quantidade: lote.quantidade,
      lote: lote.lote,
      validade: lote.validade,
    });
  }

  const pickings: PickingEspelhado[] = [];
  const pickingPorEndereco = new Map<string, string>();
  let pickingsSemEndereco = 0;
  let pickingsRepetidos = 0;
  for (const picking of input.pickings) {
    if (!daFilial(input.filialDoGalpao, picking.filial)) continue;
    const endereco = porIdentificador.get(picking.codigoEndereco);
    if (!endereco) {
      pickingsSemEndereco += 1;
      continue;
    }
    const chave = chaveDoEndereco(endereco);
    // Um picking por endereço e um endereço por produto: a segunda linha do mesmo lugar é aviso, não sobrescreve.
    if (
      pickingPorEndereco.has(chave) &&
      pickingPorEndereco.get(chave) !== picking.codigoProduto
    ) {
      pickingsRepetidos += 1;
      continue;
    }
    if (!pickingPorEndereco.has(chave)) {
      pickingPorEndereco.set(chave, picking.codigoProduto);
      const maximo =
        picking.capacidade && picking.capacidade > 0
          ? picking.capacidade
          : null;
      const minimo =
        picking.minimo ??
        (maximo !== null && picking.percentualReposicao !== null
          ? Math.round((maximo * picking.percentualReposicao) / 100)
          : null);
      pickings.push({
        chaveEndereco: chave,
        codigoProduto: picking.codigoProduto,
        minimo,
        maximo,
      });
    }
    if ((picking.quantidade ?? 0) > 0) {
      lotes.push({
        externalId: `picking:${picking.identificador}:${picking.codigoProduto}:${picking.lote ?? ""}`,
        codigoProduto: picking.codigoProduto,
        chaveEndereco: chave,
        quantidade: picking.quantidade ?? 0,
        lote: picking.lote,
        validade: picking.validade,
      });
    }
  }

  if (lotesSemEndereco > 0)
    avisos.push(
      `${lotesSemEndereco} lote(s) apontam para endereço que não veio no mapeamento de Endereço: ficaram de fora.`,
    );
  if (pickingsSemEndereco > 0)
    avisos.push(
      `${pickingsSemEndereco} picking(s) apontam para endereço que não veio: ficaram de fora.`,
    );
  if (pickingsRepetidos > 0)
    avisos.push(
      `${pickingsRepetidos} endereço(s) com mais de um produto de picking: ficou o primeiro.`,
    );

  return {
    ruas: ruasEspelhadas,
    lotes,
    pickings,
    avisos,
    enderecos: porChave.size,
  };
}

export interface MedidasDaPlanta {
  positionWidthMm: number;
  depthMm: number;
  aisleMm: number;
}

export interface PosicaoDoPredio {
  /** Canto do retângulo na planta, em metros (antes de girar; o giro é pelo centro). */
  x: number;
  y: number;
  width: number;
  depth: number;
  /** 0 = frente para baixo na planta; 180 = frente para cima. A frente sempre dá para o corredor. */
  rotation: 0 | 180;
}

/**
 * Onde cada prédio fica na planta, rua a rua. `ladosOpostos`: a rua é um corredor com prédios ímpares de um lado e
 * pares do outro, frente a frente; a fileira de pares de uma rua fica costas com costas com a de ímpares da próxima.
 * Sem a opção, cada rua é uma fileira só. Chave do mapa: `${rua}|${predio}`.
 */
export function posicionarRuas(
  ruas: RuaEspelhada[],
  medidas: MedidasDaPlanta,
  opcoes: { ladosOpostos: boolean; margemM: number },
): Map<string, PosicaoDoPredio> {
  const depthM = medidas.depthMm / 1000;
  const aisleM = medidas.aisleMm / 1000;
  const passoDaRua = opcoes.ladosOpostos
    ? 2 * depthM + aisleM
    : depthM + aisleM;
  const posicoes = new Map<string, PosicaoDoPredio>();
  ruas.forEach((rua, rowIndex) => {
    const topoDaRua = opcoes.margemM + rowIndex * passoDaRua;
    const cursores = { impar: opcoes.margemM, par: opcoes.margemM };
    for (const predio of rua.predios) {
      const width = (predio.vaos * medidas.positionWidthMm) / 1000;
      const isPar = opcoes.ladosOpostos && predio.predio % 2 === 0;
      const lado = isPar ? "par" : "impar";
      posicoes.set(`${rua.rua}|${predio.predio}`, {
        x: cursores[lado],
        y: isPar ? topoDaRua + depthM + aisleM : topoDaRua,
        width,
        depth: depthM,
        rotation: isPar ? 180 : 0,
      });
      cursores[lado] += width;
    }
  });
  return posicoes;
}

export interface MedidaDoErp {
  codigoProduto: string;
  altura: number | null;
  largura: number | null;
  comprimento: number | null;
  pesoBruto: number | null;
  filial: string | null;
}

export interface MedidaAtual {
  packHeightMm: number | null;
  packWidthMm: number | null;
  packDepthMm: number | null;
  grossWeightG: number | null;
}

/**
 * Caixa entre 2 cm e 3 m, peso até 2 t. Fora disso é lixo do ERP: já se viu código de barras no campo da altura, e
 * "1" (1 cm) usado como "não informado".
 */
const MENOR_MEDIDA_MM = 20;
const MAIOR_MEDIDA_MM = 3_000;
const MAIOR_PESO_G = 2_000_000;
const valida = (valor: number | null, minimo: number, maximo: number) =>
  valor !== null && valor >= minimo && valor <= maximo
    ? Math.round(valor)
    : null;

/**
 * Medidas da caixa que o ERP tem e o NERP não: só preenche o vazio, nunca sobrescreve o que a equipe cadastrou.
 * Medida por filial vale a do galpão. Devolve só os produtos com algo a gravar.
 */
export function planejarMedidas(input: {
  filialDoGalpao: string | null;
  medidas: MedidaDoErp[];
  atuais: Map<string, MedidaAtual>;
}): Map<string, Partial<MedidaAtual>> {
  const gravar = new Map<string, Partial<MedidaAtual>>();
  for (const medida of input.medidas) {
    if (!daFilial(input.filialDoGalpao, medida.filial)) continue;
    const atual = input.atuais.get(medida.codigoProduto);
    if (!atual) continue;
    const novos: Partial<MedidaAtual> = {};
    const altura = valida(medida.altura, MENOR_MEDIDA_MM, MAIOR_MEDIDA_MM);
    const largura = valida(medida.largura, MENOR_MEDIDA_MM, MAIOR_MEDIDA_MM);
    const comprimento = valida(
      medida.comprimento,
      MENOR_MEDIDA_MM,
      MAIOR_MEDIDA_MM,
    );
    const peso = valida(medida.pesoBruto, 1, MAIOR_PESO_G);
    if (!atual.packHeightMm && altura) novos.packHeightMm = altura;
    if (!atual.packWidthMm && largura) novos.packWidthMm = largura;
    if (!atual.packDepthMm && comprimento) novos.packDepthMm = comprimento;
    if (!atual.grossWeightG && peso) novos.grossWeightG = peso;
    if (Object.keys(novos).length) gravar.set(medida.codigoProduto, novos);
  }
  return gravar;
}
