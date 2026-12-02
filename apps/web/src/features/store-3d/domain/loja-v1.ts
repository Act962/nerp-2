// Contrato "Loja v1" (specs/loja-3d.md): o que a Loja 3D do catálogo desenha. Só dado de vitrine — nada de custo,
// estoque em número, fornecedor ou trade. Medidas em metros, no sistema do mapa da loja (x na largura, y no comprimento).
import { z } from "zod";

export const LOJA_CONTRACT_VERSION = 1;

const rectSchema = z.object({
  x: z.number(),
  y: z.number(),
  width: z.number(),
  height: z.number(),
  rotation: z.number(),
});
export type LojaRect = z.infer<typeof rectSchema>;

export const FIXTURE_KINDS = ["GONDOLA", "ISLAND", "CHECKOUT", "WALL"] as const;
export type LojaFixtureKind = (typeof FIXTURE_KINDS)[number];

/** Um produto da loja (vitrine; `staff` só na Loja 3D da equipe). */
export const lojaProdutoSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  /** `null` quando o catálogo esconde preço. */
  price: z.number().nullable(),
  /** Preço de tabela quando há oferta (para riscar). */
  listPrice: z.number().nullable(),
  hasOffer: z.boolean(),
  unit: z.string(),
  imageUrl: z.string().nullable(),
  description: z.string().nullable(),
  /** Validade mais próxima entre os lotes com saldo (data ISO), quando há. */
  expiresAt: z.string().nullable(),
  /** Código do produto para o cliente: o código de barras (está na embalagem) ou, sem ele, a referência. */
  code: z.string().nullable().optional(),
  /** Medida da embalagem em metros (cadastro do planograma); sem ela, a loja usa a altura padrão. */
  size: z
    .object({ heightM: z.number(), widthM: z.number().nullable() })
    .nullable()
    .optional(),
  isSoldOut: z.boolean(),
  /** Só na Loja 3D da equipe (spec loja-3d-equipe): nunca sai na rota pública. */
  staff: z
    .object({
      sku: z.string().nullable(),
      barcode: z.string().nullable(),
      /** Estoque da loja (StoreProduct) ou, sem ele, o do produto. */
      stock: z.number(),
      minStock: z.number(),
      location: z.string().nullable(),
      isNearRupture: z.boolean(),
    })
    .optional(),
});

export const lojaV1Schema = z.object({
  contractVersion: z.literal(LOJA_CONTRACT_VERSION),
  catalog: z.object({
    name: z.string(),
    logoUrl: z.string().nullable(),
    showPrices: z.boolean(),
    themeColor: z.string().nullable(),
    /** Paleta da marca (catálogo): a 2ª cor pinta a fachada e a 3ª os detalhes do letreiro. */
    brandColors: z.array(z.string()).optional(),
  }),
  store: z.object({
    name: z.string(),
    widthM: z.number(),
    lengthM: z.number(),
    /**
     * Pé-direito da planta (m). Com ele, a loja tem forro modular branco com painéis de LED nessa altura; sem ele, o
     * teto de galpão na altura padrão.
     */
    ceilingM: z.number().optional(),
  }),
  /** Ponto de entrada do cliente (área de entrada do mapa ou o meio da parede de baixo). */
  entrance: z.object({ x: z.number(), y: z.number() }),
  fixtures: z.array(
    z.object({
      id: z.string(),
      kind: z.enum(FIXTURE_KINDS),
      name: z.string(),
      rect: rectSchema,
      heightM: z.number().nullable(),
      /** Prateleiras de baixo para cima; cada uma com os produtos, 1 unidade de cada. */
      shelves: z.array(z.array(z.string())),
      /** Verso da gôndola dupla montado no planograma (segunda gôndola do planograma ligada ao mesmo espaço). */
      backShelves: z.array(z.array(z.string())).optional(),
      /**
       * Móvel do editor: cada produto no espaço em que foi posto (a mesma grade do editor), com os vazios. A loja
       * desenha assim, igual ao editor; sem isso, espalha os produtos de `shelves` pela prateleira.
       */
      slots: z
        .object({
          positions: z.number(),
          front: z.array(z.array(z.string().nullable())),
          back: z.array(z.array(z.string().nullable())).optional(),
        })
        .optional(),
      /** Móvel montado no editor 3D: o modelo do catálogo e como ele foi configurado (sem isso, o desenho simples). */
      model: z
        .object({
          key: z.string(),
          shelves: z.number().nullable(),
          color: z.string().nullable(),
          accent: z.string().nullable(),
          endCaps: z.boolean(),
        })
        .nullable()
        .optional(),
      /** Parede ou móvel simples pintado no editor: a cor do bloco (sem ela, a cor das paredes da loja). */
      color: z.string().nullable().optional(),
      /** Seções do móvel (placa e mapa da loja): as categorias da frente e do verso, sem repetir. */
      sections: z.array(z.string()).optional(),
      /** As seções num texto só ("Perfumaria / Limpeza"). */
      section: z.string().nullable().optional(),
      /** Só checkout: o caixa cadastrado ligado a ele, na ordem. */
      registerIndex: z.number().nullable(),
    }),
  ),
  sectors: z.array(
    z.object({ name: z.string(), x: z.number(), y: z.number() }),
  ),
  products: z.record(z.string(), lojaProdutoSchema),
  registers: z.array(z.object({ name: z.string(), isOpen: z.boolean() })),
});

export type LojaV1 = z.infer<typeof lojaV1Schema>;
export type LojaProduto = LojaV1["products"][string];
export type LojaFixture = LojaV1["fixtures"][number];
