import prisma from "@/lib/db";
import type { PaymentMethod } from "@/generated/prisma/enums";

/**
 * Tabela de preço de uma venda do PDV. Mesma regra no `resolveMany` (o que a
 * tela mostra) e no `sales/create` (o que é gravado) — se divergissem, a venda
 * seria recusada por total diferente.
 *
 * Precedência, do mais específico ao mais geral:
 *   1) tabela escolhida à mão na venda;
 *   2) tabela do cliente vinculado (preço negociado vence o desconto à vista);
 *   3) tabela ligada à forma de pagamento;
 *   4) null → o resolver cai na tabela padrão da org.
 *
 * `undefined` em `priceListId` é "não escolheu"; `null` é "escolheu a padrão".
 */
export async function resolveSalePriceListId(args: {
  organizationId: string;
  priceListId?: string | null;
  customerId?: string | null;
  paymentMethod?: PaymentMethod | null;
}): Promise<string | null> {
  if (args.priceListId !== undefined) return args.priceListId;

  if (args.customerId) {
    const customer = await prisma.customer.findFirst({
      where: { id: args.customerId, organizationId: args.organizationId },
      select: { priceListId: true },
    });
    if (customer?.priceListId) return customer.priceListId;
  }

  if (args.paymentMethod) {
    const list = await prisma.priceList.findFirst({
      where: {
        organizationId: args.organizationId,
        isActive: true,
        paymentMethods: { has: args.paymentMethod },
      },
      select: { id: true },
    });
    if (list) return list.id;
  }

  return null;
}
