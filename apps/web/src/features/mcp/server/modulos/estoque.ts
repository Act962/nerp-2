import "server-only";
import { call } from "@orpc/server";
import { z } from "zod";
import { listStock } from "@/app/router/stock/list";
import { registerAdjustment } from "@/app/router/stock/register-adjustment";
import { registerEntry } from "@/app/router/stock/register-entry";
import { registerOutput } from "@/app/router/stock/register-output";
import { MIN_REASON_LENGTH } from "@/features/stock/server/register-movement";
import { MovementType } from "@/generated/prisma/enums";
import {
  contextoDoAgente,
  ferramenta,
  linkDoNerp,
  type ModuloDoMcp,
} from "./ferramenta";
import { acharProdutoPorCodigo, idDoProduto, listarProdutos } from "./produtos";

// Módulo "Estoque": consultar movimentações e registrar entrada, saída e
// ajuste por contagem. As procedures gravam o movimento com saldo anterior e
// novo, então tudo o que o agente faz fica na auditoria da tela.

const ENTRADA = {
  entrada: MovementType.ENTRADA,
  compra: MovementType.COMPRA,
  devolucao: MovementType.DEVOLUCAO,
} as const;

const SAIDA = {
  saida: MovementType.SAIDA,
  perda: MovementType.PERDA,
} as const;

const TIPO_LIDO: Record<MovementType, string> = {
  ENTRADA: "entrada",
  SAIDA: "saida",
  VENDA: "venda",
  COMPRA: "compra",
  DEVOLUCAO: "devolucao",
  AJUSTE: "ajuste",
  TRANSFERENCIA: "transferencia",
  PERDA: "perda",
};

const movimentosDeEstoque = ferramenta({
  nome: "movimentos_de_estoque",
  titulo: "Movimentações de estoque",
  descricao:
    "As movimentações de estoque mais recentes (entrada, saída, venda, compra, devolução, ajuste, perda), com saldo antes e depois, quem fez e a observação. Filtre por produto. Paginado.",
  tipo: "leitura",
  entrada: {
    produtoId: idDoProduto.optional(),
    pagina: z.number().int().min(1).default(1),
    porPagina: z.number().int().min(1).max(100).default(30),
  },
  executar: async (entrada, agente) => {
    const { moviments } = await call(
      listStock,
      {
        productId: entrada.produtoId,
        // `offset` da procedure é a página, contada a partir de 1.
        offset: entrada.pagina,
        limit: entrada.porPagina,
      },
      { context: contextoDoAgente(agente) },
    );
    return {
      pagina: entrada.pagina,
      movimentacoes: moviments.map((movimento) => ({
        id: movimento.id,
        quando: movimento.createdAt,
        tipo: TIPO_LIDO[movimento.type],
        quantidade: movimento.quantity,
        saldoAntes: movimento.previousStock,
        saldoDepois: movimento.newStock,
        observacao: movimento.notes,
        produto: { id: movimento.product.id, nome: movimento.product.name },
        por: movimento.user.name,
      })),
      tela: linkDoNerp("/estoque/movimentacoes"),
    };
  },
});

const registrarEntradaDeEstoque = ferramenta({
  nome: "registrar_entrada_de_estoque",
  titulo: "Registrar entrada de estoque",
  descricao:
    "Soma uma quantidade ao estoque de um produto (entrada manual, compra ou devolução). Mostre o produto, a quantidade, o motivo e o saldo resultante e espere a confirmação. Não é idempotente: chamar duas vezes soma duas vezes.",
  tipo: "escrita",
  entrada: {
    produtoId: idDoProduto,
    quantidade: z.number().positive(),
    tipo: z.enum(["entrada", "compra", "devolucao"]).default("entrada"),
    motivo: z
      .string()
      .trim()
      .min(MIN_REASON_LENGTH)
      .max(500)
      .describe("Por que o estoque mudou. Obrigatório: fica na auditoria."),
  },
  executar: async (entrada, agente) => {
    const { movimentId } = await call(
      registerEntry,
      {
        productId: entrada.produtoId,
        quantity: entrada.quantidade,
        type: ENTRADA[entrada.tipo],
        description: entrada.motivo,
      },
      { context: contextoDoAgente(agente) },
    );
    return { movimentacaoId: movimentId };
  },
});

const registrarSaidaDeEstoque = ferramenta({
  nome: "registrar_saida_de_estoque",
  titulo: "Registrar saída de estoque",
  descricao:
    "Tira uma quantidade do estoque de um produto (saída manual ou perda/quebra). Recusa se o saldo ficaria negativo. Venda não entra aqui: ela baixa sozinha pelo PDV. Mostre e espere a confirmação; chamar duas vezes tira duas vezes.",
  tipo: "escrita",
  entrada: {
    produtoId: idDoProduto,
    quantidade: z.number().positive(),
    tipo: z.enum(["saida", "perda"]).default("saida"),
    motivo: z
      .string()
      .trim()
      .min(MIN_REASON_LENGTH)
      .max(500)
      .describe("Por que o estoque mudou. Obrigatório: fica na auditoria."),
  },
  executar: async (entrada, agente) => {
    const { movimentId } = await call(
      registerOutput,
      {
        productId: entrada.produtoId,
        quantity: entrada.quantidade,
        type: SAIDA[entrada.tipo],
        description: entrada.motivo,
      },
      { context: contextoDoAgente(agente) },
    );
    return { movimentacaoId: movimentId };
  },
});

const ajustarEstoquePorContagem = ferramenta({
  nome: "ajustar_estoque_por_contagem",
  titulo: "Ajustar estoque pela contagem",
  descricao:
    "Inventário: informe quanto foi CONTADO na prateleira e o NERP calcula a diferença e grava o ajuste. Se bater com o sistema, nada é gravado. Repetir com a mesma contagem não muda nada.",
  tipo: "idempotente",
  entrada: {
    produtoId: idDoProduto,
    quantidadeContada: z.number().min(0),
    motivo: z
      .string()
      .trim()
      .min(MIN_REASON_LENGTH)
      .max(500)
      .describe("Por que o estoque mudou. Obrigatório: fica na auditoria."),
  },
  executar: async (entrada, agente) => {
    const ajuste = await call(
      registerAdjustment,
      {
        productId: entrada.produtoId,
        countedQuantity: entrada.quantidadeContada,
        description: entrada.motivo,
      },
      { context: contextoDoAgente(agente) },
    );
    return {
      movimentacaoId: ajuste.movimentId,
      saldoAntes: ajuste.previousStock,
      saldoDepois: ajuste.newStock,
      diferenca: ajuste.difference,
    };
  },
});

export const MODULO_ESTOQUE: ModuloDoMcp = {
  id: "estoque",
  pagina: "estoque",
  instrucoes: `Módulo "Estoque": saldo e movimentações dos produtos.
- Ache o produto com listar_produtos ou achar_produto_por_codigo; histórico em movimentos_de_estoque.
- Contagem de inventário: ajustar_estoque_por_contagem (diga quanto foi contado, não a diferença).
- Toda movimentação exige motivo (mínimo 3 letras); pergunte se a pessoa não disse.
- registrar_entrada_de_estoque e registrar_saida_de_estoque somam/tiram: chamar duas vezes repete o movimento. Mostre produto, quantidade e saldo final e espere a confirmação.
- Venda baixa o estoque sozinha pelo PDV; não registre saída para venda.`,
  ferramentas: [
    listarProdutos,
    acharProdutoPorCodigo,
    movimentosDeEstoque,
    registrarEntradaDeEstoque,
    registrarSaidaDeEstoque,
    ajustarEstoquePorContagem,
  ],
};
