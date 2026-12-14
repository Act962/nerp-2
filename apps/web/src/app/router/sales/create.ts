import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { PaymentMethod, SaleStatus } from "@/generated/prisma/enums";
import prisma from "@/lib/db";
import { resolveManyPrices } from "@/features/precos/server/resolve-price";
import { resolveSalePriceListId } from "@/features/precos/server/sale-price-list";
import {
  PAYMENT_METHOD_LABELS,
  pricingMethodFromPayments,
} from "@/features/precos/payment-pricing";
import {
  mixedRemaining,
  mixedTolerance,
  tableDiscountPercent,
} from "@/features/precos/mixed-payment-discount";
import { createSaleFinanceEntries } from "@/features/financeiro/server/sale-entries";
import { applySaleStockOut } from "@/features/sales/server/stock-out";
import { round2 } from "@/utils/pricing";
import z from "zod";

export const createSale = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({
    method: "POST",
    summary: "Criar uma venda",
    tags: ["sales"],
  })
  .input(
    z.object({
      customerId: z.string().optional(),
      // Override manual da tabela — se ausente, resolve pelo cliente (ou default da org).
      priceListId: z.string().nullable().optional(),
      subtotal: z.number(),
      discount: z.number(),
      /**
       * Como ler `discount`. Ausente = reais, que era o único comportamento do
       * servidor: ele fazia `subtotal - discount` sempre. Com o PDV mandando
       * percentual nesse mesmo campo, o total do servidor divergia do da tela e
       * a venda era RECUSADA por pagamento fora do total.
       */
      discountType: z.enum(["percent", "value"]).default("value"),
      total: z.number(),
      status: z.enum(SaleStatus),
      // Pagamento por forma. Uma forma só = array de um item; várias = misto.
      payments: z
        .array(
          z.object({
            method: z.enum(PaymentMethod),
            amount: z.number().positive(),
            /**
             * Só no misto: desconto da tabela desta forma sobre a parte paga
             * nela. O operador pode baixar, nunca passar do da tabela.
             */
            discountPercent: z.number().min(0).max(99).optional(),
          }),
        )
        .min(1),
      items: z.array(
        z.object({
          productId: z.string(),
          productName: z.string(),
          // O server IGNORA esse valor e recalcula via resolveManyPrices —
          // mantido só pra o front continuar mandando enquanto migramos.
          unitPrice: z.number().optional(),
          quantity: z.number(),
        }),
      ),
    }),
  )
  .output(
    z.object({
      saleNumber: z.number(),
    }),
  )
  .handler(async ({ context, input, errors }) => {
    const orgId = context.org.id;

    // Venda só entra numa sessão de caixa aberta do operador. Sem isso não há
    // gaveta para registrar o dinheiro nem controle de fechamento.
    const member = await prisma.member.findFirst({
      where: { organizationId: orgId, userId: context.user.id },
      select: { id: true },
    });
    if (!member)
      throw errors.FORBIDDEN({
        message: "Você não é membro desta organização",
      });

    const session = await prisma.cashSession.findFirst({
      where: { organizationId: orgId, memberId: member.id, status: "OPEN" },
      select: { id: true },
    });
    if (!session)
      throw errors.FORBIDDEN({
        message: "Nenhum caixa aberto. Abra o caixa antes de vender.",
      });

    // Produtos da venda revalidados contra a org, com o estoque atual para a
    // baixa e o movimento de auditoria.
    const products = await prisma.product.findMany({
      where: {
        id: { in: input.items.map((item) => item.productId) },
        organizationId: orgId,
      },
      select: {
        id: true,
        currentStock: true,
        trackStock: true,
        // Base do CMV lançado no Financeiro.
        costPrice: true,
      },
    });
    const productById = new Map(
      products.map((product) => [product.id, product]),
    );
    for (const item of input.items) {
      if (!productById.has(item.productId))
        throw errors.NOT_FOUND({
          message: `Produto ${item.productName} não encontrado nesta organização`,
        });
    }

    // Preço é resolvido SEMPRE no server — o client mandava o `unitPrice` e a
    // gente confiava (vazamento de preço antigo). A escolha da tabela (manual,
    // cliente, forma de pagamento, padrão) é a mesma do `precos.resolveMany`,
    // que o PDV usa para mostrar o carrinho. O total/subtotal enviados servem
    // só de sanity — se divergirem do resolvido, aborta.
    const effectivePriceListId = await resolveSalePriceListId({
      organizationId: orgId,
      priceListId: input.priceListId,
      customerId: input.customerId,
      paymentMethod: pricingMethodFromPayments(input.payments),
    });
    const resolved = await resolveManyPrices({
      organizationId: orgId,
      priceListId: effectivePriceListId,
      items: input.items.map((i) => ({
        productId: i.productId,
        quantity: i.quantity,
      })),
    });
    const resolvedPriceByProduct = new Map(
      resolved.map((r, i) => [`${r.productId}:${i}`, r.unitPrice] as const),
    );
    // O resolver mantém a ordem dos itens, então casamos por índice para
    // suportar o mesmo produto em linhas distintas do carrinho.
    const resolvedByIndex = resolved.map((r) => r.unitPrice);
    const usedPriceListId = resolved[0]?.priceListId ?? null;

    const computedSubtotal = round2(
      input.items.reduce(
        (sum, item, i) => sum + resolvedByIndex[i] * item.quantity,
        0,
      ),
    );
    // O desconto é resolvido AQUI: percentual só vira dinheiro depois que o
    // servidor sabe o subtotal de verdade. `Sale.discount` é coluna de dinheiro
    // (`Decimal(10,2)`) — gravar um percentual nela seria um valor mentiroso no
    // histórico e no financeiro.
    let discountAmount = Math.min(
      Math.max(
        0,
        round2(
          input.discountType === "percent"
            ? (computedSubtotal * input.discount) / 100
            : input.discount,
        ),
      ),
      computedSubtotal,
    );
    // Server é autoritativo — usa computedTotal em vez do total do client.
    // Enquanto o PDV não re-resolve preços ao vivo (spec futura), o valor
    // exibido no balcão pode divergir do que grava; o snapshot no `SaleItem`
    // sempre reflete o que o server calculou.
    let computedTotal = round2(computedSubtotal - discountAmount);
    // Silencia unused-var do map (mantido pro caso de debug futuro).
    void resolvedPriceByProduct;

    const paidTotal = round2(
      input.payments.reduce((sum, payment) => sum + payment.amount, 0),
    );
    const isMixed = pricingMethodFromPayments(input.payments) === null;
    const discountedParts = isMixed
      ? input.payments.filter((payment) => (payment.discountPercent ?? 0) > 0)
      : [];

    if (discountedParts.length > 0) {
      // Misto com desconto por forma: cada percentual é conferido contra a
      // tabela da forma sobre ESTE carrinho, e a conta tem de fechar com cada
      // parte cobrindo o valor pago acrescido do próprio desconto.
      for (const part of discountedParts) {
        const methodListId = await resolveSalePriceListId({
          organizationId: orgId,
          priceListId: input.priceListId,
          customerId: input.customerId,
          paymentMethod: part.method,
        });
        let maxPercent = 0;
        if (methodListId && methodListId !== effectivePriceListId) {
          const methodPrices = await resolveManyPrices({
            organizationId: orgId,
            priceListId: methodListId,
            items: input.items.map((i) => ({
              productId: i.productId,
              quantity: i.quantity,
            })),
          });
          const methodSubtotal = input.items.reduce(
            (sum, item, i) =>
              sum + (methodPrices[i]?.unitPrice ?? 0) * item.quantity,
            0,
          );
          maxPercent = tableDiscountPercent(computedSubtotal, methodSubtotal);
        }
        if ((part.discountPercent ?? 0) > maxPercent + 0.01)
          throw errors.BAD_REQUEST({
            message: `O desconto de ${(part.discountPercent ?? 0).toLocaleString("pt-BR")}% em ${PAYMENT_METHOD_LABELS[part.method]} passa do da tabela (${maxPercent.toLocaleString("pt-BR")}%).`,
          });
      }
      const remaining = mixedRemaining(computedTotal, input.payments);
      if (Math.abs(remaining) > mixedTolerance(input.payments.length))
        throw errors.BAD_REQUEST({
          message: `Os pagamentos com desconto não fecham a conta: falta R$ ${remaining.toFixed(2)}.`,
        });
      // O que foi pago é o total da venda; a diferença é desconto.
      discountAmount = round2(discountAmount + computedTotal - paidTotal);
      computedTotal = paidTotal;
    } else if (Math.abs(paidTotal - computedTotal) > 0.01) {
      // A soma das formas de pagamento tem de bater com o total resolvido no
      // server (tolerância de 1 centavo pra arredondamento). Quando o cliente
      // usa tabela de atacado/etc., o `computedTotal` pode diferir do que o
      // PDV mostrou; é responsabilidade do UI recalcular antes de fechar.
      throw errors.BAD_REQUEST({
        message: `A soma dos pagamentos (R$ ${paidTotal.toFixed(2)}) deve bater com o total resolvido pela tabela de preço (R$ ${computedTotal.toFixed(2)}).`,
      });
    }
    const dominantMethod = [...input.payments].sort(
      (a, b) => b.amount - a.amount,
    )[0].method;

    /*
      O contador ficou atrás das vendas que já existem?

      `lastSaleNumber` é a fonte da numeração, e quem grava venda por fora dele
      (o seed de dados de exemplo fazia isso) deixa o contador para trás. Aí a
      próxima venda tenta um número já usado, bate no índice único e falha — e
      como o incremento vive na mesma transação que sofre rollback, ela falha
      PARA SEMPRE, não só uma vez.

      A raiz foi corrigida no seed. Este conserto fica porque orgs criadas
      antes dele continuariam travadas, e porque a próxima rotina que gravar
      venda direto não pode ter o poder de deixar uma loja sem vender.
    */
    await sincronizarContadorDeVendas(orgId);

    const saleNumber = await prisma.$transaction(async (tx) => {
      // Numeração atômica por org (substitui o `count()` sujeito a corrida).
      const org = await tx.organization.update({
        where: { id: orgId },
        data: { lastSaleNumber: { increment: 1 } },
        select: { lastSaleNumber: true },
      });
      const nextNumber = org.lastSaleNumber;

      const sale = await tx.sale.create({
        data: {
          organizationId: orgId,
          customerId: input.customerId,
          priceListId: usedPriceListId,
          cashSessionId: session.id,
          createdById: context.user.id,
          paymentMethod: dominantMethod,
          subtotal: computedSubtotal,
          discount: discountAmount,
          total: computedTotal,
          saleNumber: nextNumber,
          status: input.status,
          paidAt: input.status === "COMPLETED" ? new Date() : null,
          completedAt: input.status === "COMPLETED" ? new Date() : null,
          items: {
            createMany: {
              data: input.items.map((item, i) => ({
                productId: item.productId,
                productName: item.productName,
                quantity: item.quantity,
                unitPrice: resolvedByIndex[i],
                total: resolvedByIndex[i] * item.quantity,
              })),
            },
          },
          // Detalhe por forma — fonte de verdade para relatórios de pagamento.
          payments: {
            createMany: {
              data: input.payments.map((payment) => ({
                method: payment.method,
                amount: payment.amount,
              })),
            },
          },
        },
        select: { id: true, saleNumber: true },
      });

      // Baixa de estoque + movimento de auditoria (só para produtos que
      // controlam estoque).
      await applySaleStockOut(tx, {
        organizationId: orgId,
        saleId: sale.id,
        createdById: context.user.id,
        items: input.items,
        productById,
      });

      // Um movimento de caixa POR forma: só as parcelas em DINHEIRO afetam a
      // gaveta física; cartão/PIX entram no total da sessão, não na gaveta.
      for (const payment of input.payments) {
        await tx.cashMovement.create({
          data: {
            organizationId: orgId,
            sessionId: session.id,
            type: "VENDA",
            amount: payment.amount,
            paymentMethod: payment.method,
            saleId: sale.id,
            description: `Venda #${sale.saleNumber}`,
            createdById: context.user.id,
          },
        });
      }

      // Financeiro: a venda vira receita (uma linha por forma de pagamento) e
      // custo (CMV). Sem isto, nada do PDV aparece no DRE/DRO/fluxo de caixa —
      // era o que acontecia até aqui. Só venda CONCLUÍDA lança: pendente de
      // aprovação ainda pode não virar receita.
      if (input.status === "COMPLETED") {
        const cmv = input.items.reduce((sum, item) => {
          const product = productById.get(item.productId);
          return sum + Number(product?.costPrice ?? 0) * item.quantity;
        }, 0);

        await createSaleFinanceEntries(tx, {
          organizationId: orgId,
          saleId: sale.id,
          createdById: context.user.id,
          saleNumber: sale.saleNumber,
          saleDate: new Date(),
          payments: input.payments,
          total: computedTotal,
          cmv,
        });
      }

      return sale.saleNumber;
    });

    return { saleNumber };
  });

/**
 * Põe `lastSaleNumber` à frente da maior venda que existe.
 *
 * Só escreve quando está atrasado, então no caminho normal é uma leitura e
 * nada mais. `updateMany` condicionado ao valor lido para duas vendas
 * simultâneas não se atropelarem: a segunda encontra zero linhas e segue, que
 * é o certo — o incremento atômico logo adiante resolve a ordem.
 */
async function sincronizarContadorDeVendas(orgId: string): Promise<void> {
  const [org, maior] = await Promise.all([
    prisma.organization.findUnique({
      where: { id: orgId },
      select: { lastSaleNumber: true },
    }),
    prisma.sale.aggregate({
      where: { organizationId: orgId },
      _max: { saleNumber: true },
    }),
  ]);

  const usado = maior._max.saleNumber ?? 0;
  const contador = org?.lastSaleNumber ?? 0;
  if (contador >= usado) return;

  await prisma.organization.updateMany({
    where: { id: orgId, lastSaleNumber: contador },
    data: { lastSaleNumber: usado },
  });
}
