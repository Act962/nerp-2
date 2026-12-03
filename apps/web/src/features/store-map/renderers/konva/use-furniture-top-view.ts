"use client";

// Móvel montado no editor da loja (`properties.builder`): a foto dele visto de cima, para o mapa desenhar o móvel de
// verdade no lugar do retângulo. O motor 3D só carrega quando há um móvel assim no mapa.
import { useEffect, useState } from "react";
import useImage from "use-image";
import { MODEL_BY_KEY } from "@/features/store-builder/domain/catalogo-moveis";
import {
  PIECE_ROLES,
  type PieceRole,
} from "@/features/store-builder/domain/pecas";
import type { TopViewPiece } from "@/features/store-builder/engine/furniture-top-view";
import type { SceneObject } from "../../engine/types";

type RawBuilder = {
  role?: unknown;
  modelKey?: unknown;
  shelves?: unknown;
  color?: unknown;
  accent?: unknown;
  endCaps?: unknown;
};

/** O móvel do editor guardado no espaço do mapa, se for um modelo do catálogo e o espaço for um retângulo. */
function topViewPieceOf(object: SceneObject): TopViewPiece | null {
  if (object.geometry.kind !== "RECT") return null;
  const properties = object.properties as { builder?: RawBuilder } | null;
  const builder = properties?.builder;
  if (!builder || typeof builder.modelKey !== "string") return null;
  if (!MODEL_BY_KEY.has(builder.modelKey)) return null;
  if (
    typeof builder.role !== "string" ||
    !(PIECE_ROLES as readonly string[]).includes(builder.role)
  )
    return null;
  // O editor grava o comprimento na largura do retângulo e o fundo na altura, girando pelo `rotation`.
  return {
    role: builder.role as PieceRole,
    modelKey: builder.modelKey,
    lengthM: object.geometry.width,
    depthM: object.geometry.height,
    shelves: typeof builder.shelves === "number" ? builder.shelves : null,
    color: typeof builder.color === "string" ? builder.color : null,
    accent: typeof builder.accent === "string" ? builder.accent : null,
    endCaps: builder.endCaps === true,
  };
}

export function useFurnitureTopView(
  object: SceneObject,
): HTMLImageElement | undefined {
  const piece = topViewPieceOf(object);
  const pieceKey = piece ? JSON.stringify(piece) : null;
  const [url, setUrl] = useState<string | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `pieceKey` resume o móvel; a foto só muda com ele
  useEffect(() => {
    if (!piece) {
      setUrl(null);
      return;
    }
    let isCurrent = true;
    void import("@/features/store-builder/engine/furniture-top-view")
      .then(({ furnitureTopView }) => furnitureTopView(piece))
      .then((photo) => {
        if (isCurrent) setUrl(photo);
      })
      .catch(() => {
        if (isCurrent) setUrl(null);
      });
    return () => {
      isCurrent = false;
    };
  }, [pieceKey]);

  const [image] = useImage(url ?? "");
  return url ? image : undefined;
}
