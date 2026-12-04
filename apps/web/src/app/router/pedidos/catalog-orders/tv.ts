import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import {
  CATALOG_ORIGINS,
  statusesOfGroup,
} from "@/features/pedidos/utils/catalog-order-status";
import { primeiroNome } from "@/features/pedidos/utils/tv-online";
import { rotuloDaEtapa } from "@/features/orbita-orders/lib/etapa-entrega";
import { SaleStatus } from "@/generated/prisma/enums";
import prisma from "@/lib/db";
import { z } from "zod";

// Confirmado parado há mais de meio dia sai da TV: no modo de aprovação pelo
// PDV o pedido nunca chega a "entregue" e a coluna só cresceria.
const JANELA_CONFIRMADOS_MS = 12 * 60 * 60 * 1000;
const MAX_NOVOS = 30;
const MAX_CONFIRMADOS = 12;

const pedidoDaTvSchema = z.object({
  id: z.string(),
  saleNumber: z.number(),
  primeiroNome: z.string(),
  createdAt: z.string(),
  etapa: z.string().nullable(),
  itens: z.array(
    z.object({
      nome: z.string(),
      quantidade: z.number(),
      unidade: z.string(),
    }),
  ),
});

/**
 * O que a TV da loja mostra dos pedidos do Catálogo Online. Só o necessário
 * para separar — primeiro nome e itens; nada de telefone, endereço ou valor,
 * porque a tela fica à vista de quem está na loja.
 */
export const tvCatalogOrders = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({
    method: "GET",
    summary: "Pedidos do Catálogo Online para a TV da loja",
    tags: ["kitchen"],
  })
  .input(z.object({}).optional())
  .output(
    z.object({
      orgName: z.string(),
      novos: z.array(pedidoDaTvSchema),
      confirmados: z.array(pedidoDaTvSchema),
    }),
  )
  .handler(async ({ context }) => {
    const select = {
      id: true,
      saleNumber: true,
      createdAt: true,
      fulfillmentStage: true,
      customer: { select: { name: true } },
      items: {
        select: {
          productName: true,
          quantity: true,
          product: { select: { unit: true } },
        },
      },
    } as const;

    const [novos, confirmados] = await Promise.all([
      // O mais novo em cima: na TV, o pedido que acabou de chegar tem que
      // aparecer sem rolar, mesmo com a fila cheia de pedidos antigos.
      prisma.sale.findMany({
        where: {
          organizationId: context.org.id,
          origin: { in: [...CATALOG_ORIGINS] },
          status: { in: statusesOfGroup("PENDING") },
        },
        orderBy: { createdAt: "desc" },
        take: MAX_NOVOS,
        select,
      }),
      prisma.sale.findMany({
        where: {
          organizationId: context.org.id,
          origin: { in: [...CATALOG_ORIGINS] },
          // Entregue (COMPLETED) sai da TV: o trabalho da loja acabou.
          status: { in: [SaleStatus.CONFIRMED, SaleStatus.PROCESSING] },
          updatedAt: { gte: new Date(Date.now() - JANELA_CONFIRMADOS_MS) },
        },
        orderBy: { updatedAt: "desc" },
        take: MAX_CONFIRMADOS,
        select,
      }),
    ]);

    const paraTv = (sale: (typeof novos)[number], comEtapa: boolean) => ({
      id: sale.id,
      saleNumber: sale.saleNumber,
      primeiroNome: primeiroNome(sale.customer?.name),
      createdAt: sale.createdAt.toISOString(),
      etapa: comEtapa ? rotuloDaEtapa(sale.fulfillmentStage) : null,
      itens: sale.items.map((item) => ({
        nome: item.productName,
        quantidade: Number(item.quantity),
        unidade: item.product.unit,
      })),
    });

    return {
      orgName: context.org.name,
      novos: novos.map((sale) => paraTv(sale, false)),
      confirmados: confirmados.map((sale) => paraTv(sale, true)),
    };
  });
