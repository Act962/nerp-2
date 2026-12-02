// Sincroniza o galpão espelhado com o WMS do cliente (spec wms-espelho-swms). Lê pelo mapeamento de banco (o ERP é só
// lido) e grava no WMS do NERP com origem ERP. Rodar de novo atualiza sem duplicar: estrutura pela chave natural
// (rua → prédio → apto → nível) e lotes pelo `externalId`. Posição e medida de porta-palete já existente só mudam com
// "refazer a planta".
import "server-only";
import { ORPCError } from "@orpc/server";
import type { ValorConvertido } from "@/features/mapeamento-banco/domain/converter";
import {
  lerTipoInteiro,
  trazerProdutosPorCodigo,
} from "@/features/mapeamento-banco/application/importar";
import { dependenciasDaOrg } from "@/features/mapeamento-banco/server/compor";
import type { Prisma } from "@/generated/prisma/client";
import prisma from "@/lib/db";
import {
  chaveDoEndereco,
  planejarEspelho,
  planejarMedidas,
  posicionarRuas,
  type EnderecoDoErp,
  type LoteDoErp,
  type PickingDoErp,
  type PosicaoDoPredio,
  type RuaEspelhada,
} from "../../domain/espelho";
import { streetCodeOf, streetPlanogramCode } from "../../lib/address";
import { rackLayerOf } from "../../server/create-racks";

export interface MedidasDoEspelho {
  positionWidthMm: number;
  depthMm: number;
  levelHeightMm: number;
  aisleMm: number;
}

export interface OpcoesDoEspelho {
  /** Rua = corredor com prédios ímpares de um lado e pares do outro, frente a frente. */
  ladosOpostos: boolean;
  /** Reposiciona e remede os prédios que já existem com as medidas e o arranjo desta sincronização. */
  redesenhar: boolean;
}

export interface RelatorioDoEspelho {
  ruas: number;
  predios: number;
  enderecos: number;
  lotes: { criados: number; atualizados: number; removidos: number };
  pickings: number;
  produtosTrazidos: number;
  /** Produtos que ganharam medida ou peso da caixa vindos do ERP. */
  produtosMedidos: number;
  avisos: string[];
  lidas: Record<
    | "enderecoWms"
    | "loteWms"
    | "lotePickingWms"
    | "pickingWms"
    | "medidaProdutoWms",
    { lidas: number; comErro: number }
  >;
}

const PLAN_MARGIN_M = 2;
const CHUNK = 500;
const PARALLEL_UPDATES = 25;

type Linha = Record<string, ValorConvertido>;
const texto = (valor: ValorConvertido | undefined) =>
  valor === null || valor === undefined ? null : String(valor);
const numero = (valor: ValorConvertido | undefined) =>
  typeof valor === "number" ? valor : null;

async function emLotes<T>(
  itens: T[],
  tamanho: number,
  fazer: (lote: T[]) => Promise<unknown>,
) {
  for (let inicio = 0; inicio < itens.length; inicio += tamanho)
    await fazer(itens.slice(inicio, inicio + tamanho));
}

/** Estrutura de uma rua: cria o que falta e apaga o que saiu do ERP. Prédio existente só muda de lugar com `redesenhar`. */
async function sincronizarRua(
  tx: Prisma.TransactionClient,
  input: {
    organizationId: string;
    userId: string;
    floorPlanId: string;
    layerId: string;
    rua: RuaEspelhada;
    posicoes: Map<string, PosicaoDoPredio>;
    medidas: MedidasDoEspelho;
    redesenhar: boolean;
  },
) {
  const { organizationId, floorPlanId, rua, medidas } = input;
  const code = streetPlanogramCode(floorPlanId, rua.rua);
  const planogram =
    (await tx.planogram.findFirst({
      where: { organizationId, code },
      select: { id: true },
    })) ??
    (await tx.planogram.create({
      data: {
        organizationId,
        purpose: "WMS",
        floorPlanId,
        code,
        name: `Rua ${rua.rua}`,
        createdById: input.userId,
      },
      select: { id: true },
    }));
  const fixtures = await tx.planogramFixture.findMany({
    where: { planogramId: planogram.id },
    select: {
      id: true,
      order: true,
      mapObjectId: true,
      modules: {
        select: {
          id: true,
          index: true,
          shelves: { select: { id: true, index: true } },
        },
      },
    },
  });
  const fixtureByOrder = new Map(
    fixtures.map((fixture) => [fixture.order, fixture]),
  );
  for (const predio of rua.predios) {
    const posicao = input.posicoes.get(`${rua.rua}|${predio.predio}`);
    if (!posicao) continue;
    const geometry = {
      kind: "RECT",
      x: posicao.x,
      y: posicao.y,
      width: posicao.width,
      height: posicao.depth,
      rotation: posicao.rotation,
    };
    // Largura do prédio = vãos de palete; o nível com mais aptos (picking no chão) divide a mesma largura.
    const predioWidthMm = predio.vaos * medidas.positionWidthMm;
    const moduleWidthMm = Math.round(predioWidthMm / predio.aptos.length);
    const shelfWidthMm = (nivel: number) =>
      Math.round(predioWidthMm / (predio.aptosPorNivel[nivel] ?? predio.vaos));
    const heightMm = Math.max(
      1000,
      (predio.maiorNivel + 1) * medidas.levelHeightMm,
    );
    const existing = fixtureByOrder.get(predio.predio);
    const label = String(predio.predio).padStart(2, "0");
    if (!existing) {
      const mapObject = await tx.mapObject.create({
        data: {
          organizationId,
          floorPlanId,
          layerId: input.layerId,
          type: "PALLET_RACK",
          name: `Rua ${rua.rua} · Prédio ${label}`,
          heightM: heightMm / 1000,
          geometry,
        },
        select: { id: true },
      });
      await tx.planogramFixture.create({
        data: {
          organizationId,
          planogramId: planogram.id,
          kind: "PORTA_PALETE",
          name: `Prédio ${label}`,
          order: predio.predio,
          widthMm: predioWidthMm,
          heightMm,
          depthMm: medidas.depthMm,
          baseHeightMm: 0,
          mapObjectId: mapObject.id,
          modules: {
            create: predio.aptos.map((apto) => ({
              organizationId,
              index: apto.apto - 1,
              widthMm: moduleWidthMm,
              shelves: {
                create: apto.niveis.map((nivel) => ({
                  organizationId,
                  index: nivel - 1,
                  yMm: (nivel - 1) * medidas.levelHeightMm,
                  widthMm: shelfWidthMm(nivel),
                  depthMm: medidas.depthMm,
                })),
              },
            })),
          },
        },
      });
    } else {
      const moduleByIndex = new Map(
        existing.modules.map((moduleNode) => [moduleNode.index, moduleNode]),
      );
      for (const apto of predio.aptos) {
        const moduleNode = moduleByIndex.get(apto.apto - 1);
        const wanted = new Set(apto.niveis.map((nivel) => nivel - 1));
        if (!moduleNode) {
          await tx.planogramModule.create({
            data: {
              organizationId,
              fixtureId: existing.id,
              index: apto.apto - 1,
              widthMm: moduleWidthMm,
              shelves: {
                create: apto.niveis.map((nivel) => ({
                  organizationId,
                  index: nivel - 1,
                  yMm: (nivel - 1) * medidas.levelHeightMm,
                  widthMm: shelfWidthMm(nivel),
                  depthMm: medidas.depthMm,
                })),
              },
            },
          });
          continue;
        }
        const have = new Set(moduleNode.shelves.map((shelf) => shelf.index));
        const missing = [...wanted].filter((index) => !have.has(index));
        if (missing.length)
          await tx.planogramShelf.createMany({
            data: missing.map((index) => ({
              organizationId,
              moduleId: moduleNode.id,
              index,
              yMm: index * medidas.levelHeightMm,
              widthMm: shelfWidthMm(index + 1),
              depthMm: medidas.depthMm,
            })),
          });
        const gone = moduleNode.shelves
          .filter((shelf) => !wanted.has(shelf.index))
          .map((shelf) => shelf.id);
        if (gone.length)
          await tx.planogramShelf.deleteMany({ where: { id: { in: gone } } });
      }
      const goneModules = existing.modules
        .filter((moduleNode) => moduleNode.index >= predio.aptos.length)
        .map((moduleNode) => moduleNode.id);
      if (goneModules.length)
        await tx.planogramModule.deleteMany({
          where: { id: { in: goneModules } },
        });
      await tx.planogramFixture.update({
        where: { id: existing.id },
        data: input.redesenhar
          ? { widthMm: predioWidthMm, heightMm, depthMm: medidas.depthMm }
          : { heightMm: Math.max(heightMm, 1000) },
      });
      if (input.redesenhar)
        await redesenharPredio(tx, {
          fixtureId: existing.id,
          mapObjectId: existing.mapObjectId,
          geometry,
          heightMm,
          moduleWidthMm,
          niveis: Object.keys(predio.aptosPorNivel).map(Number),
          shelfWidthMm,
          medidas,
        });
    }
  }
  const wantedPredios = new Set(rua.predios.map((predio) => predio.predio));
  const goneFixtures = fixtures.filter(
    (fixture) => !wantedPredios.has(fixture.order),
  );
  if (goneFixtures.length) {
    await tx.planogramFixture.deleteMany({
      where: { id: { in: goneFixtures.map((fixture) => fixture.id) } },
    });
    const goneObjects = goneFixtures.flatMap((fixture) =>
      fixture.mapObjectId ? [fixture.mapObjectId] : [],
    );
    if (goneObjects.length)
      await tx.mapObject.deleteMany({ where: { id: { in: goneObjects } } });
  }
}

/** Medidas e lugar novos de um prédio que já existe. Um `updateMany` por nível: todos os aptos do nível medem igual. */
async function redesenharPredio(
  tx: Prisma.TransactionClient,
  input: {
    fixtureId: string;
    mapObjectId: string | null;
    geometry: Prisma.InputJsonObject;
    heightMm: number;
    moduleWidthMm: number;
    niveis: number[];
    shelfWidthMm: (nivel: number) => number;
    medidas: MedidasDoEspelho;
  },
) {
  if (input.mapObjectId)
    await tx.mapObject.update({
      where: { id: input.mapObjectId },
      data: { geometry: input.geometry, heightM: input.heightMm / 1000 },
    });
  await tx.planogramModule.updateMany({
    where: { fixtureId: input.fixtureId },
    data: { widthMm: input.moduleWidthMm },
  });
  for (const nivel of input.niveis)
    await tx.planogramShelf.updateMany({
      where: { module: { fixtureId: input.fixtureId }, index: nivel - 1 },
      data: {
        yMm: (nivel - 1) * input.medidas.levelHeightMm,
        widthMm: input.shelfWidthMm(nivel),
        depthMm: input.medidas.depthMm,
      },
    });
}

export async function sincronizarEspelho(
  escopo: { organizationId: string; userId: string },
  floorPlanId: string,
  medidas: MedidasDoEspelho,
  opcoes: OpcoesDoEspelho,
): Promise<RelatorioDoEspelho> {
  const { organizationId } = escopo;
  const floorPlan = await prisma.floorPlan.findFirst({
    where: { id: floorPlanId, organizationId, purpose: "WMS" },
    select: {
      id: true,
      source: true,
      branchCode: true,
      layers: { orderBy: { order: "asc" }, select: { id: true, name: true } },
    },
  });
  if (!floorPlan)
    throw new ORPCError("NOT_FOUND", { message: "Galpão não encontrado" });
  if (floorPlan.source !== "ERP")
    throw new ORPCError("BAD_REQUEST", {
      message:
        "Só o galpão espelhado do ERP se sincroniza; este é o WMS do próprio NERP.",
    });
  const layer = rackLayerOf(floorPlan.layers);
  if (!layer)
    throw new ORPCError("BAD_REQUEST", {
      message: "O galpão está sem camadas na planta",
    });

  // 1. Leitura (só SELECT no ERP, pelo mapeamento salvo).
  const deps = await dependenciasDaOrg(organizationId);
  const [
    enderecosLidos,
    lotesLidos,
    lotesPickingLidos,
    pickingsLidos,
    medidasLidas,
  ] = await Promise.all([
    lerTipoInteiro(deps, "enderecoWms"),
    lerTipoInteiro(deps, "loteWms"),
    // Opcionais: o WMS pode não ter picking, ou guardar o saldo do picking junto do pulmão.
    lerTipoInteiro(deps, "lotePickingWms").catch(() => null),
    lerTipoInteiro(deps, "pickingWms").catch(() => null),
    lerTipoInteiro(deps, "medidaProdutoWms").catch(() => null),
  ]);
  const avisos: string[] = [];
  for (const lido of [
    enderecosLidos,
    lotesLidos,
    lotesPickingLidos,
    pickingsLidos,
    medidasLidas,
  ]) {
    if (lido && !lido.completo)
      avisos.push(
        `A leitura de ${lido.origem} passou do limite e ficou parcial: filtre o mapeamento.`,
      );
  }
  if (!pickingsLidos)
    avisos.push(
      "Picking não mapeado (ou não pronto): o galpão fica sem produto fixo.",
    );

  const enderecos: EnderecoDoErp[] = enderecosLidos.linhas.map(
    (linha: Linha) => ({
      identificador: texto(linha.identificador) ?? "",
      rua: texto(linha.rua) ?? "",
      predio: numero(linha.predio) ?? 0,
      nivel: numero(linha.nivel) ?? 0,
      apto: numero(linha.apto) ?? 0,
      filial: texto(linha.filial),
      codigoBarras: texto(linha.codigoBarras),
      bloqueado: typeof linha.bloqueado === "boolean" ? linha.bloqueado : null,
    }),
  );
  const lotes: LoteDoErp[] = [
    ...lotesLidos.linhas.map((linha: Linha) => ({
      origem: "lote" as const,
      linha,
    })),
    ...(lotesPickingLidos?.linhas ?? []).map((linha: Linha) => ({
      origem: "lotePicking" as const,
      linha,
    })),
  ].map(({ origem, linha }) => ({
    origem,
    identificador: texto(linha.identificador) ?? "",
    codigoProduto: texto(linha.codigoProduto) ?? "",
    codigoEndereco: texto(linha.codigoEndereco) ?? "",
    quantidade: numero(linha.quantidade) ?? 0,
    lote: texto(linha.lote),
    validade: texto(linha.validade),
    filial: texto(linha.filial),
  }));
  const pickings: PickingDoErp[] = (pickingsLidos?.linhas ?? []).map(
    (linha: Linha) => ({
      identificador: texto(linha.identificador) ?? "",
      codigoProduto: texto(linha.codigoProduto) ?? "",
      codigoEndereco: texto(linha.codigoEndereco) ?? "",
      quantidade: numero(linha.quantidade),
      capacidade: numero(linha.capacidade),
      minimo: numero(linha.minimo),
      percentualReposicao: numero(linha.percentualReposicao),
      lote: texto(linha.lote),
      validade: texto(linha.validade),
      filial: texto(linha.filial),
    }),
  );
  const plano = planejarEspelho({
    filialDoGalpao: floorPlan.branchCode,
    enderecos,
    lotes,
    pickings,
  });
  avisos.push(...plano.avisos);

  // 2. Produtos que o galpão usa: os que faltam vêm do cadastro do ERP (sem sobrescrever os que existem).
  const codigos = [
    ...new Set(
      [...plano.lotes, ...plano.pickings].map((item) => item.codigoProduto),
    ),
  ];
  const productsOf = async () =>
    prisma.product.findMany({
      where: { organizationId, erpCode: { in: codigos } },
      select: {
        id: true,
        erpCode: true,
        packWidthMm: true,
        packHeightMm: true,
        packDepthMm: true,
        grossWeightG: true,
      },
    });
  let products = await productsOf();
  const faltando = codigos.filter(
    (codigo) => !products.some((product) => product.erpCode === codigo),
  );
  let produtosTrazidos = 0;
  if (faltando.length) {
    const trazidos = await trazerProdutosPorCodigo(deps, faltando);
    produtosTrazidos = trazidos.criados;
    for (const falha of trazidos.falhas)
      avisos.push(`Produto ${falha.codigo}: ${falha.motivo}`);
    products = await productsOf();
  }

  // 2b. Medida da caixa: só preenche o que o NERP não tem.
  const medidasParaGravar = planejarMedidas({
    filialDoGalpao: floorPlan.branchCode,
    medidas: (medidasLidas?.linhas ?? []).map((linha: Linha) => ({
      codigoProduto: texto(linha.codigoProduto) ?? "",
      altura: numero(linha.altura),
      largura: numero(linha.largura),
      comprimento: numero(linha.comprimento),
      pesoBruto: numero(linha.pesoBruto),
      filial: texto(linha.filial),
    })),
    atuais: new Map(
      products.map((product) => [product.erpCode ?? "", product]),
    ),
  });
  const productIdByCode = new Map(
    products.map((product) => [product.erpCode ?? "", product.id]),
  );
  await emLotes([...medidasParaGravar], PARALLEL_UPDATES, (lote) =>
    Promise.all(
      lote.map(([codigo, data]) =>
        prisma.product.update({
          where: { id: productIdByCode.get(codigo) ?? "" },
          data,
        }),
      ),
    ),
  );
  if (medidasParaGravar.size) products = await productsOf();
  const productByCode = new Map(
    products.map((product) => [product.erpCode ?? "", product]),
  );
  const semCadastro = codigos.filter(
    (codigo) => !productByCode.has(codigo),
  ).length;
  if (semCadastro)
    avisos.push(
      `${semCadastro} produto(s) do WMS não estão no cadastro do ERP pelo mapeamento de Produto: os lotes deles ficaram de fora.`,
    );

  // 3. Estrutura, rua a rua (transação só de escrita, regra 18). Rua que saiu do ERP sai do espelho.
  const posicoes = posicionarRuas(plano.ruas, medidas, {
    ladosOpostos: opcoes.ladosOpostos,
    margemM: PLAN_MARGIN_M,
  });
  for (const rua of plano.ruas) {
    await prisma.$transaction(
      (tx) =>
        sincronizarRua(tx, {
          organizationId,
          userId: escopo.userId,
          floorPlanId,
          layerId: layer.id,
          rua,
          posicoes,
          medidas,
          redesenhar: opcoes.redesenhar,
        }),
      { timeout: 120_000 },
    );
  }
  const wantedStreets = new Set(
    plano.ruas.map((rua) => streetPlanogramCode(floorPlanId, rua.rua)),
  );
  const goneStreets = await prisma.planogram.findMany({
    where: {
      organizationId,
      purpose: "WMS",
      floorPlanId,
      code: { notIn: [...wantedStreets] },
    },
    select: { id: true },
  });
  if (goneStreets.length)
    await prisma.planogram.deleteMany({
      where: { id: { in: goneStreets.map((street) => street.id) } },
    });

  // 4. Endereço do NERP de cada chave do plano.
  const shelves = await prisma.planogramShelf.findMany({
    where: {
      organizationId,
      module: { fixture: { planogram: { purpose: "WMS", floorPlanId } } },
    },
    select: {
      id: true,
      index: true,
      fixedProductId: true,
      module: {
        select: {
          index: true,
          fixture: {
            select: {
              order: true,
              planogram: { select: { id: true, code: true } },
            },
          },
        },
      },
    },
  });
  const shelfByKey = new Map(
    shelves.map((shelf) => [
      chaveDoEndereco({
        rua: streetCodeOf(shelf.module.fixture.planogram.code),
        predio: shelf.module.fixture.order,
        nivel: shelf.index + 1,
        apto: shelf.module.index + 1,
      }),
      shelf,
    ]),
  );

  // 5. Lotes: cria, atualiza e remove pelo `externalId`.
  const existingItems = await prisma.planogramItem.findMany({
    where: { organizationId, source: "ERP", planogram: { floorPlanId } },
    select: {
      id: true,
      externalId: true,
      shelfId: true,
      productId: true,
      quantity: true,
      lot: true,
      expiresAt: true,
      position: true,
      widthMm: true,
      heightMm: true,
      depthMm: true,
    },
  });
  const existingByExternal = new Map(
    existingItems.map((item) => [item.externalId ?? "", item]),
  );
  const toCreate: Prisma.PlanogramItemCreateManyInput[] = [];
  const toUpdate: { id: string; data: Prisma.PlanogramItemUpdateInput }[] = [];
  const keep = new Set<string>();
  // `(shelfId, position)` é único: lote novo entra depois do último que já está no nível.
  const positionByShelf = new Map<string, number>();
  for (const item of existingItems)
    positionByShelf.set(
      item.shelfId,
      Math.max(positionByShelf.get(item.shelfId) ?? 0, item.position + 1),
    );
  for (const lote of plano.lotes) {
    const shelf = shelfByKey.get(lote.chaveEndereco);
    const product = productByCode.get(lote.codigoProduto);
    if (!shelf || !product) continue;
    const expiresAt = lote.validade ? new Date(lote.validade) : null;
    const existing = existingByExternal.get(lote.externalId);
    if (existing) {
      keep.add(existing.id);
      const isSame =
        existing.shelfId === shelf.id &&
        existing.productId === product.id &&
        Number(existing.quantity ?? 0) === lote.quantidade &&
        (existing.lot ?? null) === lote.lote &&
        (existing.expiresAt?.getTime() ?? null) ===
          (expiresAt?.getTime() ?? null) &&
        existing.widthMm === (product.packWidthMm ?? 0) &&
        existing.heightMm === (product.packHeightMm ?? 0) &&
        existing.depthMm === (product.packDepthMm ?? 0);
      if (!isSame)
        toUpdate.push({
          id: existing.id,
          data: {
            shelf: { connect: { id: shelf.id } },
            planogram: { connect: { id: shelf.module.fixture.planogram.id } },
            product: { connect: { id: product.id } },
            quantity: lote.quantidade,
            lot: lote.lote,
            expiresAt,
            widthMm: product.packWidthMm ?? 0,
            heightMm: product.packHeightMm ?? 0,
            depthMm: product.packDepthMm ?? 0,
          },
        });
      continue;
    }
    const position = positionByShelf.get(shelf.id) ?? 0;
    positionByShelf.set(shelf.id, position + 1);
    toCreate.push({
      organizationId,
      planogramId: shelf.module.fixture.planogram.id,
      shelfId: shelf.id,
      productId: product.id,
      position,
      widthMm: product.packWidthMm ?? 0,
      heightMm: product.packHeightMm ?? 0,
      depthMm: product.packDepthMm ?? 0,
      quantity: lote.quantidade,
      lot: lote.lote,
      expiresAt,
      source: "ERP",
      externalId: lote.externalId,
    });
  }
  const toDelete = existingItems
    .filter((item) => !keep.has(item.id))
    .map((item) => item.id);
  await emLotes(toDelete, CHUNK, (ids) =>
    prisma.planogramItem.deleteMany({ where: { id: { in: ids } } }),
  );
  await emLotes(toCreate, CHUNK, (data) =>
    prisma.planogramItem.createMany({ data }),
  );
  await emLotes(toUpdate, PARALLEL_UPDATES, (lote) =>
    Promise.all(
      lote.map((update) =>
        prisma.planogramItem.update({
          where: { id: update.id },
          data: update.data,
        }),
      ),
    ),
  );

  // 6. Picking: produto fixo, mínimo e máximo; o galpão fica misto se houver picking.
  const pickingShelfIds = new Set<string>();
  let maiorNivelDePicking = 0;
  const pickingUpdates: {
    id: string;
    fixedProductId: string;
    min: number | null;
    max: number | null;
  }[] = [];
  for (const picking of plano.pickings) {
    const shelf = shelfByKey.get(picking.chaveEndereco);
    const product = productByCode.get(picking.codigoProduto);
    if (!shelf || !product) continue;
    pickingShelfIds.add(shelf.id);
    maiorNivelDePicking = Math.max(maiorNivelDePicking, shelf.index + 1);
    pickingUpdates.push({
      id: shelf.id,
      fixedProductId: product.id,
      min: picking.minimo,
      max: picking.maximo,
    });
  }
  const clearIds = shelves
    .filter((shelf) => shelf.fixedProductId && !pickingShelfIds.has(shelf.id))
    .map((shelf) => shelf.id);
  await emLotes(clearIds, CHUNK, (ids) =>
    prisma.planogramShelf.updateMany({
      where: { id: { in: ids } },
      data: { fixedProductId: null, pickingMinQty: null, pickingMaxQty: null },
    }),
  );
  await emLotes(pickingUpdates, PARALLEL_UPDATES, (lote) =>
    Promise.all(
      lote.map((update) =>
        prisma.planogramShelf.update({
          where: { id: update.id },
          data: {
            fixedProductId: update.fixedProductId,
            pickingMinQty: update.min,
            pickingMaxQty: update.max,
          },
        }),
      ),
    ),
  );
  await prisma.floorPlan.update({
    where: { id: floorPlanId },
    data: {
      sourceSyncedAt: new Date(),
      addressingMode: pickingUpdates.length ? "MISTO" : "VARIAVEL",
      pickingMaxLevel: Math.max(1, maiorNivelDePicking),
    },
  });

  return {
    ruas: plano.ruas.length,
    predios: plano.ruas.reduce((total, rua) => total + rua.predios.length, 0),
    enderecos: plano.enderecos,
    lotes: {
      criados: toCreate.length,
      atualizados: toUpdate.length,
      removidos: toDelete.length,
    },
    pickings: pickingUpdates.length,
    produtosTrazidos,
    produtosMedidos: medidasParaGravar.size,
    avisos,
    lidas: {
      enderecoWms: {
        lidas: enderecosLidos.lidas,
        comErro: enderecosLidos.comErro,
      },
      loteWms: { lidas: lotesLidos.lidas, comErro: lotesLidos.comErro },
      lotePickingWms: {
        lidas: lotesPickingLidos?.lidas ?? 0,
        comErro: lotesPickingLidos?.comErro ?? 0,
      },
      pickingWms: {
        lidas: pickingsLidos?.lidas ?? 0,
        comErro: pickingsLidos?.comErro ?? 0,
      },
      medidaProdutoWms: {
        lidas: medidasLidas?.lidas ?? 0,
        comErro: medidasLidas?.comErro ?? 0,
      },
    },
  };
}
