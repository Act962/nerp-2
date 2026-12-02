import { describe, expect, it } from "vitest";
import {
  empresaEstaNoPiloto,
  etapasDoPedido,
  faltasDoPedido,
  indicadoresDaSeparacao,
  podeConferir,
  type TarefaDoPedido,
  validarQuantidadeSeparada,
} from "./pedido-da-loja";

const at = (time: string) => new Date(`2026-11-22T${time}:00.000Z`);

const tarefa = (overrides: Partial<TarefaDoPedido>): TarefaDoPedido => ({
  type: "SEPARACAO",
  status: "CONCLUIDA",
  saleItemId: "item-1",
  quantity: 2,
  doneQuantity: 2,
  startedAt: at("10:05"),
  completedAt: at("10:15"),
  notes: null,
  ...overrides,
});

describe("validarQuantidadeSeparada", () => {
  it("CA-4: quantidade menor que a pedida sem motivo é recusada", () => {
    expect(
      validarQuantidadeSeparada({ quantity: 3, doneQuantity: 2, reason: null })
        .ok,
    ).toBe(false);
  });

  it("CA-4: com motivo, a falta é aceita; quantidade cheia dispensa motivo", () => {
    expect(
      validarQuantidadeSeparada({
        quantity: 3,
        doneQuantity: 0,
        reason: "SEM_ESTOQUE",
      }).ok,
    ).toBe(true);
    expect(
      validarQuantidadeSeparada({ quantity: 3, doneQuantity: 3, reason: null })
        .ok,
    ).toBe(true);
  });

  it("recusa quantidade acima da pedida ou negativa", () => {
    expect(
      validarQuantidadeSeparada({ quantity: 3, doneQuantity: 4, reason: null })
        .ok,
    ).toBe(false);
    expect(
      validarQuantidadeSeparada({ quantity: 3, doneQuantity: -1, reason: null })
        .ok,
    ).toBe(false);
  });
});

describe("podeConferir", () => {
  it("CA-5: quem separou não confere o próprio pedido", () => {
    const rule = podeConferir({
      userId: "ana",
      pickerIds: ["ana"],
      isOwner: false,
      reason: "estou sozinha",
    });
    expect(rule.ok).toBe(false);
  });

  it("CA-5: o dono que separou confere só com motivo", () => {
    const semMotivo = podeConferir({
      userId: "dono",
      pickerIds: ["dono"],
      isOwner: true,
      reason: " ",
    });
    const comMotivo = podeConferir({
      userId: "dono",
      pickerIds: ["dono"],
      isOwner: true,
      reason: "loja com uma pessoa só",
    });
    expect(semMotivo.ok).toBe(false);
    expect(comMotivo.ok).toBe(true);
  });

  it("CA-5: outra pessoa confere sem motivo", () => {
    expect(
      podeConferir({
        userId: "bia",
        pickerIds: ["ana", null],
        isOwner: false,
        reason: null,
      }).ok,
    ).toBe(true);
  });
});

describe("etapasDoPedido", () => {
  it("CA-6: pedido pago e ainda na fila só tem a hora do recebimento", () => {
    const etapas = etapasDoPedido({
      receivedAt: at("10:00"),
      deliveredAt: null,
      load: null,
      tasks: [
        tarefa({ status: "PENDENTE", startedAt: null, completedAt: null }),
      ],
    });
    expect(etapas.map((etapa) => etapa.chave)).toEqual([
      "RECEBIDO",
      "EM_SEPARACAO",
      "CONFERIDO",
      "ENTREGUE",
    ]);
    expect(etapas.map((etapa) => etapa.em)).toEqual([
      at("10:00").toISOString(),
      null,
      null,
      null,
    ]);
  });

  it("CA-6: cada etapa sai com a hora certa, sem carga", () => {
    const etapas = etapasDoPedido({
      receivedAt: at("10:00"),
      deliveredAt: at("11:00"),
      load: null,
      tasks: [
        tarefa({ saleItemId: "item-1", startedAt: at("10:05") }),
        tarefa({ saleItemId: "item-2", startedAt: at("10:05") }),
        tarefa({
          type: "CONFERENCIA",
          saleItemId: "item-1",
          completedAt: at("10:30"),
        }),
        tarefa({
          type: "CONFERENCIA",
          saleItemId: "item-2",
          completedAt: at("10:32"),
        }),
      ],
    });
    expect(
      Object.fromEntries(etapas.map((etapa) => [etapa.chave, etapa.em])),
    ).toEqual({
      RECEBIDO: at("10:00").toISOString(),
      EM_SEPARACAO: at("10:05").toISOString(),
      CONFERIDO: at("10:32").toISOString(),
      ENTREGUE: at("11:00").toISOString(),
    });
  });

  it("CA-6: conferência pela metade ainda não é 'conferido'", () => {
    const etapas = etapasDoPedido({
      receivedAt: at("10:00"),
      deliveredAt: null,
      load: null,
      tasks: [
        tarefa({}),
        tarefa({ type: "CONFERENCIA", completedAt: at("10:30") }),
        tarefa({
          type: "CONFERENCIA",
          saleItemId: "item-2",
          status: "EM_ANDAMENTO",
          completedAt: null,
        }),
      ],
    });
    expect(etapas.find((etapa) => etapa.chave === "CONFERIDO")?.em).toBeNull();
  });

  it("CA-6: com carga, 'saiu para entrega' é a saída do veículo", () => {
    const etapas = etapasDoPedido({
      receivedAt: at("10:00"),
      deliveredAt: null,
      load: { dispatchedAt: at("12:00"), deliveredAt: at("13:00") },
      tasks: [tarefa({}), tarefa({ type: "CONFERENCIA" })],
    });
    expect(
      etapas.find((etapa) => etapa.chave === "SAIU_PARA_ENTREGA")?.em,
    ).toBe(at("12:00").toISOString());
    expect(etapas.find((etapa) => etapa.chave === "ENTREGUE")?.em).toBe(
      at("13:00").toISOString(),
    );
  });
});

describe("faltasDoPedido", () => {
  const items = [
    {
      saleItemId: "item-1",
      productName: "Arroz 5 kg",
      quantity: 4,
      total: 100,
    },
    {
      saleItemId: "item-2",
      productName: "Feijão 1 kg",
      quantity: 2,
      total: 18,
    },
  ];

  it("CA-7: item em falta sai com o motivo e o valor a devolver", () => {
    const resultado = faltasDoPedido(items, [
      tarefa({
        saleItemId: "item-1",
        quantity: 4,
        doneQuantity: 3,
        notes: "Sem estoque",
      }),
      tarefa({ saleItemId: "item-2", quantity: 2, doneQuantity: 2 }),
    ]);
    expect(resultado.faltas).toEqual([
      {
        saleItemId: "item-1",
        productName: "Arroz 5 kg",
        orderedQuantity: 4,
        missingQuantity: 1,
        reason: "Sem estoque",
        refundValue: 25,
      },
    ]);
    expect(resultado.refundTotal).toBe(25);
  });

  it("CA-7: item ainda não separado não é falta", () => {
    const resultado = faltasDoPedido(items, [
      tarefa({
        saleItemId: "item-1",
        quantity: 4,
        status: "EM_ANDAMENTO",
        doneQuantity: null,
      }),
    ]);
    expect(resultado.faltas).toEqual([]);
    expect(resultado.refundTotal).toBe(0);
  });

  it("CA-7: a conferência que acha menos aumenta a falta, sem levar o texto da equipe ao cliente", () => {
    const resultado = faltasDoPedido(items, [
      tarefa({ saleItemId: "item-2", quantity: 2, doneQuantity: 2 }),
      tarefa({
        type: "CONFERENCIA",
        saleItemId: "item-2",
        quantity: 2,
        doneQuantity: 1,
        notes: "o João esqueceu um",
      }),
    ]);
    expect(resultado.faltas[0]).toMatchObject({
      missingQuantity: 1,
      reason: null,
      refundValue: 9,
    });
  });
});

describe("indicadoresDaSeparacao", () => {
  it("RF-8: conta separados, tempo médio até pronto e pedidos com falta", () => {
    const indicadores = indicadoresDaSeparacao([
      {
        receivedAt: at("10:00"),
        orderedUnits: 5,
        pickedUnits: 5,
        isPickingDone: true,
        readyAt: at("10:30"),
      },
      {
        receivedAt: at("11:00"),
        orderedUnits: 5,
        pickedUnits: 4,
        isPickingDone: true,
        readyAt: at("11:50"),
      },
      {
        receivedAt: at("12:00"),
        orderedUnits: 3,
        pickedUnits: 0,
        isPickingDone: false,
        readyAt: null,
      },
    ]);
    expect(indicadores).toEqual({
      pickedOrders: 2,
      readyOrders: 2,
      averageMinutesToReady: 40,
      ordersWithShortage: 1,
    });
  });
});

describe("empresaEstaNoPiloto", () => {
  it("CA-2: sem a lista, nenhuma empresa entra na fila", () => {
    expect(empresaEstaNoPiloto(undefined, "org-1")).toBe(false);
    expect(empresaEstaNoPiloto("", "org-1")).toBe(false);
  });

  it("aceita a empresa da lista e o valor 'all'", () => {
    expect(empresaEstaNoPiloto("org-2, org-1", "org-1")).toBe(true);
    expect(empresaEstaNoPiloto("org-2", "org-1")).toBe(false);
    expect(empresaEstaNoPiloto("all", "org-1")).toBe(true);
  });
});
