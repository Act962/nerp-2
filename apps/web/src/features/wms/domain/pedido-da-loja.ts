// Regras puras da separação de pedidos online na loja (spec station-separacao-de-pedidos, etapa 1). Etapas, faltas e
// indicadores são calculados das tarefas na leitura: não há status novo nem rotina por trás.

export const MOTIVOS_DE_FALTA = ["SEM_ESTOQUE", "AVARIADO", "VENCIDO"] as const;
export type MotivoDeFalta = (typeof MOTIVOS_DE_FALTA)[number];

export const ROTULO_DO_MOTIVO: Record<MotivoDeFalta, string> = {
  SEM_ESTOQUE: "Sem estoque",
  AVARIADO: "Avariado",
  VENCIDO: "Vencido",
};

/** Menos que o motivo da regra de estoque (3 letras) não explica nada. */
export const TAMANHO_MINIMO_DO_MOTIVO = 3;

export type ResultadoDaRegra = { ok: true } | { ok: false; message: string };

/** RF-3 e RF-4: a quantidade pega vai de 0 à pedida; pegar menos exige o motivo. */
export function validarQuantidadeSeparada(input: {
  quantity: number;
  doneQuantity: number;
  reason: MotivoDeFalta | null | undefined;
}): ResultadoDaRegra {
  if (input.doneQuantity < 0 || input.doneQuantity > input.quantity) {
    return {
      ok: false,
      message: `A quantidade vai de 0 a ${input.quantity.toLocaleString("pt-BR")}`,
    };
  }
  if (input.doneQuantity < input.quantity && !input.reason) {
    return { ok: false, message: "Pegou menos que o pedido: diga o motivo" };
  }
  return { ok: true };
}

/** RF-5: quem separou não confere o próprio pedido. O dono pode, com motivo que fica registrado. */
export function podeConferir(input: {
  userId: string;
  pickerIds: (string | null)[];
  isOwner: boolean;
  reason: string | null | undefined;
}): ResultadoDaRegra {
  if (!input.pickerIds.includes(input.userId)) return { ok: true };
  if (!input.isOwner) {
    return {
      ok: false,
      message:
        "Quem separou não confere o próprio pedido. Peça a outra pessoa.",
    };
  }
  if ((input.reason?.trim().length ?? 0) < TAMANHO_MINIMO_DO_MOTIVO) {
    return {
      ok: false,
      message: "Você separou este pedido: informe o motivo para conferir.",
    };
  }
  return { ok: true };
}

export interface TarefaDoPedido {
  type: string;
  status: string;
  saleItemId: string | null;
  quantity: number;
  doneQuantity: number | null;
  startedAt: Date | null;
  completedAt: Date | null;
  notes: string | null;
}

const naoCancelada = (tarefa: TarefaDoPedido) => tarefa.status !== "CANCELADA";
const doTipo = (tarefas: TarefaDoPedido[], type: string) =>
  tarefas.filter((tarefa) => tarefa.type === type && naoCancelada(tarefa));
const todasConcluidas = (tarefas: TarefaDoPedido[]) =>
  tarefas.length > 0 &&
  tarefas.every((tarefa) => tarefa.status === "CONCLUIDA");

function ultimaData(datas: (Date | null)[]) {
  const validas = datas.filter((data): data is Date => !!data);
  if (validas.length === 0) return null;
  return new Date(Math.max(...validas.map((data) => data.getTime())));
}

function primeiraData(datas: (Date | null)[]) {
  const validas = datas.filter((data): data is Date => !!data);
  if (validas.length === 0) return null;
  return new Date(Math.min(...validas.map((data) => data.getTime())));
}

export type ChaveDaEtapa =
  | "RECEBIDO"
  | "EM_SEPARACAO"
  | "CONFERIDO"
  | "SAIU_PARA_ENTREGA"
  | "ENTREGUE";

export interface EtapaDoPedido {
  chave: ChaveDaEtapa;
  rotulo: string;
  detalhe: string;
  /** Quando a etapa aconteceu; `null` enquanto não aconteceu. */
  em: string | null;
}

/**
 * RF-6: as etapas que o cliente vê. Com carga, "saiu para entrega" é a saída do veículo; sem carga, o pedido conferido
 * já está pronto para retirada ou para a entrega da loja, e essa etapa não aparece.
 */
export function etapasDoPedido(input: {
  receivedAt: Date;
  deliveredAt: Date | null;
  load: { dispatchedAt: Date | null; deliveredAt: Date | null } | null;
  tasks: TarefaDoPedido[];
}): EtapaDoPedido[] {
  const separacoes = doTipo(input.tasks, "SEPARACAO");
  const conferencias = doTipo(input.tasks, "CONFERENCIA");
  const conferidoEm = todasConcluidas(conferencias)
    ? ultimaData(conferencias.map((tarefa) => tarefa.completedAt))
    : null;
  const toIso = (data: Date | null) => data?.toISOString() ?? null;
  const etapas: EtapaDoPedido[] = [
    {
      chave: "RECEBIDO",
      rotulo: "Recebido",
      detalhe: "A loja recebeu seu pedido",
      em: input.receivedAt.toISOString(),
    },
    {
      chave: "EM_SEPARACAO",
      rotulo: "Em separação",
      detalhe: "A equipe está separando os itens",
      em: toIso(primeiraData(separacoes.map((tarefa) => tarefa.startedAt))),
    },
    {
      chave: "CONFERIDO",
      rotulo: input.load ? "Conferido" : "Conferido e pronto",
      detalhe: input.load
        ? "Outra pessoa conferiu os itens"
        : "Pronto para retirada ou entrega",
      em: toIso(conferidoEm),
    },
  ];
  if (input.load) {
    etapas.push({
      chave: "SAIU_PARA_ENTREGA",
      rotulo: "Saiu para entrega",
      detalhe: "O pedido está a caminho",
      em: toIso(input.load.dispatchedAt),
    });
  }
  etapas.push({
    chave: "ENTREGUE",
    rotulo: "Entregue",
    detalhe: "Pedido finalizado",
    em: toIso(input.deliveredAt ?? input.load?.deliveredAt ?? null),
  });
  return etapas;
}

export interface ItemDoPedido {
  saleItemId: string;
  productName: string;
  quantity: number;
  /** Total do item já com o desconto, como o cliente pagou. */
  total: number;
}

export interface FaltaDoItem {
  saleItemId: string;
  productName: string;
  orderedQuantity: number;
  missingQuantity: number;
  reason: string | null;
  refundValue: number;
}

const emCentavos = (valor: number) => Math.round(valor * 100) / 100;

/**
 * RF-7: o que faltou em cada item e quanto devolver. Vale a conferência quando ela já terminou (pode achar menos do
 * que a separação); antes disso, a separação concluída. Item ainda em aberto não é falta.
 */
export function faltasDoPedido(
  items: ItemDoPedido[],
  tasks: TarefaDoPedido[],
): { faltas: FaltaDoItem[]; refundTotal: number } {
  const faltas: FaltaDoItem[] = [];
  for (const item of items) {
    const doItem = tasks.filter(
      (tarefa) => tarefa.saleItemId === item.saleItemId && naoCancelada(tarefa),
    );
    const separacoes = doItem.filter((tarefa) => tarefa.type === "SEPARACAO");
    const conferencias = doItem.filter(
      (tarefa) => tarefa.type === "CONFERENCIA",
    );
    if (!todasConcluidas(separacoes)) continue;
    const base = todasConcluidas(conferencias) ? conferencias : separacoes;
    const entregue = base.reduce(
      (total, tarefa) => total + (tarefa.doneQuantity ?? 0),
      0,
    );
    const faltou = item.quantity - entregue;
    if (faltou <= 0) continue;
    // Só o motivo da separação (lista fechada) vai ao cliente: a observação da conferência é texto livre da equipe.
    const comMotivo = separacoes.find(
      (tarefa) =>
        (tarefa.doneQuantity ?? 0) < tarefa.quantity && !!tarefa.notes?.trim(),
    );
    faltas.push({
      saleItemId: item.saleItemId,
      productName: item.productName,
      orderedQuantity: item.quantity,
      missingQuantity: faltou,
      reason: comMotivo?.notes?.trim() ?? null,
      refundValue:
        item.quantity > 0
          ? emCentavos((item.total / item.quantity) * faltou)
          : 0,
    });
  }
  return {
    faltas,
    refundTotal: emCentavos(
      faltas.reduce((total, falta) => total + falta.refundValue, 0),
    ),
  };
}

export interface PedidoParaIndicador {
  receivedAt: Date;
  /** Soma do pedido e do separado nas separações concluídas. */
  orderedUnits: number;
  pickedUnits: number;
  isPickingDone: boolean;
  /** Fim da conferência: é quando o pedido fica pronto. */
  readyAt: Date | null;
}

/** RF-8: pedidos separados, tempo médio do pagamento ao pronto e pedidos com falta. */
export function indicadoresDaSeparacao(pedidos: PedidoParaIndicador[]) {
  const separados = pedidos.filter((pedido) => pedido.isPickingDone);
  const prontos = separados.filter((pedido) => pedido.readyAt);
  const minutos = prontos.map(
    (pedido) =>
      ((pedido.readyAt as Date).getTime() - pedido.receivedAt.getTime()) /
      60_000,
  );
  return {
    pickedOrders: separados.length,
    readyOrders: prontos.length,
    averageMinutesToReady:
      minutos.length > 0
        ? Math.round(
            minutos.reduce((total, valor) => total + valor, 0) / minutos.length,
          )
        : null,
    ordersWithShortage: separados.filter(
      (pedido) => pedido.pickedUnits < pedido.orderedUnits,
    ).length,
  };
}

/** A lista do piloto: ids de empresa separados por vírgula, ou `all`. Vazia = ninguém. */
export function empresaEstaNoPiloto(
  listaDoAmbiente: string | undefined,
  organizationId: string,
) {
  const ids = (listaDoAmbiente ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  return ids.includes("all") || ids.includes(organizationId);
}
