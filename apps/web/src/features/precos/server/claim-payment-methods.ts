import type { Prisma } from "@/generated/prisma/client";
import type { PaymentMethod } from "@/generated/prisma/enums";

/**
 * Tira as formas de pagamento de todas as outras tabelas da org antes de
 * gravá-las em `priceListId`. Uma forma em duas tabelas deixaria o preço do
 * PIX dependendo de qual o banco devolvesse primeiro.
 */
export async function releasePaymentMethodsFromOtherLists(
  tx: Prisma.TransactionClient,
  args: {
    organizationId: string;
    priceListId: string | null;
    methods: PaymentMethod[];
  },
): Promise<void> {
  if (args.methods.length === 0) return;
  const others = await tx.priceList.findMany({
    where: {
      organizationId: args.organizationId,
      paymentMethods: { hasSome: args.methods },
      ...(args.priceListId ? { NOT: { id: args.priceListId } } : {}),
    },
    select: { id: true, paymentMethods: true },
  });
  for (const other of others) {
    await tx.priceList.update({
      where: { id: other.id },
      data: {
        paymentMethods: other.paymentMethods.filter(
          (m) => !args.methods.includes(m),
        ),
      },
    });
  }
}
