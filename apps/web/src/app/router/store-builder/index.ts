import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { PIECE_ROLES } from "@/features/store-builder/domain/pecas";
import {
  type BuilderState,
  buscarProdutosParaEspacos,
  MAX_SLOT_PRODUCT_IDS,
  carregarMontagem,
  definirTamanho,
  preencherTudo,
  publicarRascunho,
} from "@/features/store-builder/server/store-builder";
import { requireMemberPermission } from "@/lib/org-access";
import { z } from "zod";

// "Montar loja" em 3D (specs/loja-3d-montar-loja.md): carrega, cria/redimensiona a planta e publica o rascunho.
const authed = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  // A mesma permissão da página: quem chama a rota direto não passa por ela.
  .use(async ({ context, next }) => {
    await requireMemberPermission(context, ["lojas"]);
    return next({});
  });
const MAX_PIECES = 400;

const get = authed
  .input(z.object({ storeId: z.string().min(1) }))
  .handler(async ({ input, context, errors }): Promise<BuilderState> => {
    const state = await carregarMontagem(context.org.id, input.storeId);
    if (!state) throw errors.NOT_FOUND({ message: "Loja não encontrada" });
    return state;
  });

const setSize = authed
  .input(
    z.object({
      storeId: z.string().min(1),
      widthM: z.number().min(5).max(300),
      heightM: z.number().min(5).max(300),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    const result = await definirTamanho({
      organizationId: context.org.id,
      ...input,
    });
    if (!result) throw errors.NOT_FOUND({ message: "Loja não encontrada" });
    return result;
  });

const hexColor = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/)
  .nullable();

const pieceSchema = z.object({
  id: z.string().min(1).nullable(),
  draftId: z.string().min(1).max(64),
  role: z.enum(PIECE_ROLES),
  modelKey: z.string().max(60).nullable(),
  name: z.string().trim().min(1).max(60),
  centerX: z.number().min(-50).max(400),
  centerY: z.number().min(-50).max(400),
  // Parede e porta são blocos finos: a espessura chega a poucos centímetros.
  lengthM: z.number().min(0.02).max(100),
  depthM: z.number().min(0.02).max(100),
  heightM: z.number().min(0.05).max(12).nullable(),
  groupId: z.string().min(1).max(64).nullable(),
  rotation: z.number().min(-720).max(720),
  shelves: z.number().int().min(1).max(8).nullable(),
  color: hexColor,
  accent: hexColor,
  endCaps: z.boolean(),
  frontCategoryId: z.string().min(1).nullable(),
  backCategoryId: z.string().min(1).nullable(),
  slots: z
    .object({
      front: z.array(z.array(z.string().min(1).nullable()).max(400)).max(10),
      back: z.array(z.array(z.string().min(1).nullable()).max(400)).max(10),
    })
    .nullable(),
  slotsEdited: z.boolean(),
});

const publish = authed
  .input(
    z.object({
      floorPlanId: z.string().min(1),
      baseUpdatedAt: z.string().min(1),
      pieces: z.array(pieceSchema).max(MAX_PIECES),
      deletedIds: z.array(z.string().min(1)).max(MAX_PIECES),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    const result = await publicarRascunho({
      organizationId: context.org.id,
      userId: context.user.id,
      ...input,
    });
    if (result.status === "nao-encontrado")
      throw errors.NOT_FOUND({ message: "Loja não encontrada" });
    if (result.status === "categoria-invalida")
      throw errors.NOT_FOUND({ message: "Categoria não encontrada" });
    if (result.status === "produto-invalido")
      throw errors.NOT_FOUND({ message: "Produto não encontrado" });
    if (result.status === "desatualizado")
      throw errors.BAD_REQUEST({
        message:
          "Outra pessoa publicou esta loja depois que você abriu. Recarregue para ver a versão nova.",
      });
    return { idByDraft: result.idByDraft, montadas: result.montadas };
  });

const fillAll = authed
  .input(z.object({ floorPlanId: z.string().min(1) }))
  .handler(async ({ input, context, errors }) => {
    const result = await preencherTudo({
      organizationId: context.org.id,
      userId: context.user.id,
      floorPlanId: input.floorPlanId,
    });
    if (!result) throw errors.NOT_FOUND({ message: "Loja não encontrada" });
    return result;
  });

const products = authed
  .input(
    z.object({
      categoryId: z.string().min(1).nullable(),
      search: z.string().max(80).nullable(),
      ids: z.array(z.string().min(1)).max(MAX_SLOT_PRODUCT_IDS).nullable(),
    }),
  )
  .handler(({ input, context }) =>
    buscarProdutosParaEspacos({ organizationId: context.org.id, ...input }),
  );

export const storeBuilderRouter = { get, setSize, publish, fillAll, products };
