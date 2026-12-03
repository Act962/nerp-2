import { SaleFulfillmentStage, SaleStatus } from "@/generated/prisma/enums";

// Etapa de entrega vinda do Órbita → status da venda e rótulo da TV. Sem I/O.

/** Entregue encerra a venda; as outras etapas deixam ela "em andamento". */
export function statusDaEtapa(
  etapa: SaleFulfillmentStage,
): typeof SaleStatus.PROCESSING | typeof SaleStatus.COMPLETED {
  return etapa === SaleFulfillmentStage.DELIVERED
    ? SaleStatus.COMPLETED
    : SaleStatus.PROCESSING;
}

const ROTULO: Record<SaleFulfillmentStage, string> = {
  SEPARATED: "Separado",
  READY_FOR_PICKUP: "Pronto p/ retirar",
  ON_ROUTE: "Em rota",
  DELIVERED: "Entregue",
};

/** O que a TV escreve no cartão. Confirmado sem etapa = pago, esperando separar. */
export function rotuloDaEtapa(etapa: SaleFulfillmentStage | null): string {
  return etapa ? ROTULO[etapa] : "Pago";
}
