// Picking fixo e sugestão de endereço no galpão do próprio NERP (spec wms-p2c). As regras moram no domínio
// (`domain/enderecamento.ts`); aqui só se lê o galpão e se grava o produto fixo do endereço.
import { ORPCError } from "@orpc/server";
import prisma from "@/lib/db";
import {
  type EnderecoParaSugerir,
  sugerirEnderecos as sugerirNoGalpao,
} from "../../domain/enderecamento";
import type { DefinirPickingInput } from "../../ports/galpao-comandos";
import type { EscopoNativo } from "./escopo";
import { loadWarehouse } from "./ler-galpao";
import { findWmsShelf } from "./nivel";

export async function sugerirEnderecos(
  escopo: EscopoNativo,
  floorPlanId: string,
  productId: string,
  quantity: number,
) {
  const snapshot = await loadWarehouse(escopo.organizationId, floorPlanId);
  if (!snapshot)
    throw new ORPCError("NOT_FOUND", { message: "Galpão não encontrado" });
  const rackById = new Map(snapshot.racks.map((rack) => [rack.id, rack]));
  const itemsByShelf = new Map<string, typeof snapshot.items>();
  for (const item of snapshot.items) {
    itemsByShelf.set(item.shelfId, [
      ...(itemsByShelf.get(item.shelfId) ?? []),
      item,
    ]);
  }
  const enderecos: EnderecoParaSugerir[] = snapshot.cells.flatMap((cell) => {
    const rack = rackById.get(cell.rackId);
    if (!rack) return [];
    const items = itemsByShelf.get(cell.shelfId) ?? [];
    return [
      {
        shelfId: cell.shelfId,
        address: cell.address,
        streetId: rack.streetId,
        building: rack.building,
        level: cell.level,
        position: cell.position,
        role: cell.role,
        fixedProductId: cell.fixedProductId,
        pickingMaxQty: cell.pickingMaxQty,
        quantityOfProduct: items
          .filter((item) => item.productId === productId)
          .reduce((total, item) => total + item.quantity, 0),
        isOccupied: items.length > 0,
        isFloorArea: !!rack.floorArea,
      },
    ];
  });
  return sugerirNoGalpao(
    snapshot.warehouse.addressingMode,
    productId,
    quantity,
    enderecos,
  );
}

/** Produto fixo, mínimo e máximo de um endereço de picking. `fixedProductId: null` libera o endereço. */
export async function definirPicking(
  escopo: EscopoNativo,
  input: DefinirPickingInput,
) {
  const { organizationId } = escopo;
  const shelf = await findWmsShelf(prisma, organizationId, input.shelfId);
  if (!shelf?.floorPlanId)
    throw new ORPCError("NOT_FOUND", { message: "Endereço não encontrado" });
  if (shelf.role !== "PICKING")
    throw new ORPCError("BAD_REQUEST", {
      message:
        "Só endereço de picking tem produto fixo (galpão misto, nível de picking)",
    });
  if (input.fixedProductId) {
    const product = await prisma.product.findFirst({
      where: { id: input.fixedProductId, organizationId },
      select: { id: true },
    });
    if (!product)
      throw new ORPCError("NOT_FOUND", { message: "Produto não encontrado" });
    const other = await prisma.planogramShelf.findFirst({
      where: {
        organizationId,
        fixedProductId: input.fixedProductId,
        id: { not: input.shelfId },
        module: {
          fixture: {
            planogram: { purpose: "WMS", floorPlanId: shelf.floorPlanId },
          },
        },
      },
      select: { id: true },
    });
    if (other) {
      const otherShelf = await findWmsShelf(prisma, organizationId, other.id);
      throw new ORPCError("BAD_REQUEST", {
        message: `O produto já tem picking em ${otherShelf?.address ?? "outro endereço"}: libere aquele antes`,
      });
    }
  }
  if (
    input.minQty !== null &&
    input.maxQty !== null &&
    input.minQty > input.maxQty
  )
    throw new ORPCError("BAD_REQUEST", {
      message: "O mínimo não pode passar do máximo",
    });
  await prisma.planogramShelf.update({
    where: { id: input.shelfId },
    data: {
      fixedProductId: input.fixedProductId,
      pickingMinQty: input.fixedProductId ? input.minQty : null,
      pickingMaxQty: input.fixedProductId ? input.maxQty : null,
    },
  });
}
