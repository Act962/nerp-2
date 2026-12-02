// Planejar a separação de uma carga (spec wms-p2a): regra pura, sem banco. Cada item de pedido sai dos lotes do
// produto em ordem FEFO (vence primeiro, sai primeiro; sem validade por último). O que não couber nos lotes vira
// falta, e nada é inventado.

export interface LinhaParaSeparar {
  saleId: string;
  saleItemId: string;
  productId: string;
  /** Quanto ainda falta planejar (pedido − tarefas abertas ou concluídas do item). */
  quantity: number;
}

export interface LoteDisponivel {
  lotId: string;
  productId: string;
  address: string;
  lot: string | null;
  expiresAt: Date | null;
  /** Quantidade do lote − ocorrências abertas − separações abertas nele. */
  available: number;
  /** Spec wms-p2c (misto): o lote está no picking fixo do próprio produto. */
  isPicking?: boolean;
}

export interface SeparacaoPlanejada {
  saleId: string;
  saleItemId: string;
  productId: string;
  lotId: string;
  fromAddress: string;
  lot: string | null;
  quantity: number;
  /** Produto com picking, mas este pedaço saiu do pulmão (picking sem o suficiente). */
  isOutsidePicking: boolean;
}

export interface FaltaDeEndereco {
  saleItemId: string;
  productId: string;
  quantity: number;
}

/** Ordem FEFO: validade mais próxima primeiro; sem validade por último; empate pelo endereço. */
export function ordemFefo(first: LoteDisponivel, second: LoteDisponivel) {
  const firstTime = first.expiresAt?.getTime() ?? Number.POSITIVE_INFINITY;
  const secondTime = second.expiresAt?.getTime() ?? Number.POSITIVE_INFINITY;
  return (
    firstTime - secondTime ||
    first.address.localeCompare(second.address, "pt-BR", { numeric: true })
  );
}

export function planejarSeparacao(
  linhas: readonly LinhaParaSeparar[],
  lotes: readonly LoteDisponivel[],
) {
  const restante = new Map(lotes.map((lote) => [lote.lotId, lote.available]));
  // Misto (spec wms-p2c): o que está no picking do produto sai primeiro; o resto, em FEFO.
  const ordenados = [...lotes].sort(
    (first, second) =>
      Number(second.isPicking ?? false) - Number(first.isPicking ?? false) ||
      ordemFefo(first, second),
  );
  const comPicking = new Set(
    lotes.filter((lote) => lote.isPicking).map((lote) => lote.productId),
  );
  const separacoes: SeparacaoPlanejada[] = [];
  const faltas: FaltaDeEndereco[] = [];
  for (const linha of linhas) {
    let falta = linha.quantity;
    for (const lote of ordenados) {
      if (falta <= 0) break;
      if (lote.productId !== linha.productId) continue;
      const livre = restante.get(lote.lotId) ?? 0;
      if (livre <= 0) continue;
      const quantity = Math.min(livre, falta);
      restante.set(lote.lotId, livre - quantity);
      falta -= quantity;
      separacoes.push({
        saleId: linha.saleId,
        saleItemId: linha.saleItemId,
        productId: linha.productId,
        lotId: lote.lotId,
        fromAddress: lote.address,
        lot: lote.lot,
        quantity,
        isOutsidePicking: comPicking.has(linha.productId) && !lote.isPicking,
      });
    }
    if (falta > 0)
      faltas.push({
        saleItemId: linha.saleItemId,
        productId: linha.productId,
        quantity: falta,
      });
  }
  return { separacoes, faltas };
}
