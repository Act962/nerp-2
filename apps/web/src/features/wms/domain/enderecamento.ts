// Endereçamento variável ou misto (spec wms-p2c): regras puras, sem banco. No misto, os níveis de baixo dos
// porta-paletes são picking (cada endereço com o seu produto fixo) e os de cima são pulmão; no variável, tudo é vaga.

export type ModoDeEnderecamento = "VARIAVEL" | "MISTO";
export type PapelDoEndereco = "PICKING" | "PULMAO" | null;

export function papelDoEndereco(input: {
  mode: ModoDeEnderecamento;
  pickingMaxLevel: number;
  level: number;
  isFloorArea: boolean;
}): PapelDoEndereco {
  if (input.mode !== "MISTO" || input.isFloorArea) return null;
  return input.level <= input.pickingMaxLevel ? "PICKING" : "PULMAO";
}

export interface EnderecoParaSugerir {
  shelfId: string;
  address: string;
  streetId: string;
  building: number;
  level: number;
  position: number;
  role: PapelDoEndereco;
  fixedProductId: string | null;
  pickingMaxQty: number | null;
  /** Quanto do produto pedido já está no endereço. */
  quantityOfProduct: number;
  /** Algum lote (de qualquer produto) no endereço. */
  isOccupied: boolean;
  isFloorArea: boolean;
}

export interface EnderecoSugerido {
  shelfId: string;
  address: string;
  quantity: number;
  /** Por que este: "picking do produto", "pulmão perto do picking", "perto do mesmo produto", "primeira vaga livre". */
  reason: string;
}

const distance = (first: EnderecoParaSugerir, second: EnderecoParaSugerir) =>
  (first.streetId === second.streetId ? 0 : 1000) +
  Math.abs(first.building - second.building) * 10 +
  Math.abs(first.level - second.level);

const byAddress = (first: EnderecoParaSugerir, second: EnderecoParaSugerir) =>
  first.address.localeCompare(second.address, "pt-BR", { numeric: true });

/**
 * Onde guardar `quantity` do produto. Misto: o picking do produto até o máximo; o resto num pulmão livre, o mais perto
 * do picking (mesmo prédio e nível mais baixo primeiro). Variável: a vaga livre mais perto de onde o produto já está.
 * Um palete por vaga livre: o resto inteiro vai para uma vaga só. Área de chão e picking de outro produto nunca entram.
 */
export function sugerirEnderecos(
  mode: ModoDeEnderecamento,
  productId: string,
  quantity: number,
  enderecos: readonly EnderecoParaSugerir[],
): EnderecoSugerido[] {
  const sugestoes: EnderecoSugerido[] = [];
  let restante = quantity;
  const livres = enderecos.filter(
    (endereco) =>
      !endereco.isFloorArea &&
      !endereco.isOccupied &&
      (mode === "VARIAVEL" || endereco.role === "PULMAO"),
  );

  if (mode === "MISTO") {
    const picking = enderecos.find(
      (endereco) =>
        endereco.role === "PICKING" && endereco.fixedProductId === productId,
    );
    if (picking) {
      const espaco =
        picking.pickingMaxQty === null
          ? restante
          : Math.max(0, picking.pickingMaxQty - picking.quantityOfProduct);
      const noPicking = Math.min(restante, espaco);
      if (noPicking > 0) {
        sugestoes.push({
          shelfId: picking.shelfId,
          address: picking.address,
          quantity: noPicking,
          reason: "picking do produto",
        });
        restante -= noPicking;
      }
      if (restante > 0) {
        const pulmao = [...livres].sort(
          (first, second) =>
            distance(first, picking) - distance(second, picking) ||
            byAddress(first, second),
        )[0];
        if (pulmao)
          sugestoes.push({
            shelfId: pulmao.shelfId,
            address: pulmao.address,
            quantity: restante,
            reason: "pulmão perto do picking",
          });
      }
      return sugestoes;
    }
  }

  const doMesmoProduto = enderecos.filter(
    (endereco) => endereco.quantityOfProduct > 0,
  );
  const destino = doMesmoProduto.length
    ? [...livres].sort(
        (first, second) =>
          Math.min(
            ...doMesmoProduto.map((ocupado) => distance(first, ocupado)),
          ) -
            Math.min(
              ...doMesmoProduto.map((ocupado) => distance(second, ocupado)),
            ) || byAddress(first, second),
      )[0]
    : [...livres].sort(byAddress)[0];
  if (destino) {
    sugestoes.push({
      shelfId: destino.shelfId,
      address: destino.address,
      quantity: restante,
      reason: doMesmoProduto.length
        ? "perto do mesmo produto"
        : "primeira vaga livre",
    });
  }
  return sugestoes;
}

/** O endereço aceita o produto? Picking fixo é só do produto dele. */
export function motivoParaRecusarNoPicking(
  endereco: {
    role: PapelDoEndereco;
    fixedProductId: string | null;
    address: string;
  },
  productId: string,
  fixedProductName: string | null,
): string | null {
  if (
    endereco.role !== "PICKING" ||
    !endereco.fixedProductId ||
    endereco.fixedProductId === productId
  )
    return null;
  return `${endereco.address} é o picking de ${fixedProductName ?? "outro produto"}`;
}

/** Reposição: quanto descer do pulmão para o picking (até o máximo), ou `null` se o picking não está abaixo do mínimo. */
export function quantidadeDeReposicao(
  saldo: number,
  minimo: number | null,
  maximo: number | null,
): number | null {
  if (minimo === null || maximo === null || saldo >= minimo) return null;
  const quantidade = maximo - saldo;
  return quantidade > 0 ? quantidade : null;
}
