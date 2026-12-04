/**
 * Escopos de integração S2S (chave da Órbita/NASA) — o que uma chave PODE
 * chamar. Mesmo modelo de `device-scopes.ts`: FAIL-CLOSED.
 *
 * Até aqui uma chave S2S válida alcançava o router inteiro: só duas
 * procedures pediam escopo (`requireScope("pdv:read")`), e `s2sScopes` era
 * decorativo para as outras 55 entidades — convidar membro, trocar
 * subdomínio, abrir checkout de Stars, tudo com a chave de leitura de PDV.
 *
 * Procedure nova nasce inacessível à chave até ser listada aqui de propósito.
 * O escopo `*` existe para a suíte de integração (que chama qualquer procedure
 * pelo contexto S2S) e para uma integração que o dono da org autorize com
 * "acesso total" na tela de consentimento — nunca é concedido por padrão.
 */

export const S2S_ESCOPO_TOTAL = "*";

/**
 * Path da procedure → escopo exigido. `Map`, não objeto literal, pelo mesmo
 * motivo de `device-scopes.ts`: um path `["constructor"]` cairia no
 * `Object.prototype`.
 */
const ESCOPO_POR_PATH = new Map<string, string>([
  ["mapObject.listSpaces", "pdv:read"],
  ["mapObject.listOpportunities", "pdv:read"],
  // Retorno do Órbita sobre pedido do Catálogo Online (modo ORBITA).
  ["catalogOrder.updateStatus", "sales:rw"],
  // Valor combinado de um pedido de orçamento (catálogo sem preço).
  ["catalogOrder.updateQuote", "sales:rw"],
  // Etapa de separação/entrega (Separado → Em rota → Entregue) — TV da loja.
  ["catalogOrder.updateStage", "sales:rw"],
  // Integração do Órbita (`src/http/nerp/**` lá): só as procedures que ele chama,
  // cada uma com o escopo que a tela de consentimento já pede.
  ["products.list", "products:rw"],
  ["products.get", "products:rw"],
  ["products.create", "products:rw"],
  ["products.update", "products:rw"],
  ["products.delete", "products:rw"],
  ["products.duplicate", "products:rw"],
  ["categories.list", "categories:rw"],
  ["categories.create", "categories:rw"],
  ["categories.update", "categories:rw"],
  ["categories.delete", "categories:rw"],
  ["catalogSettings.create", "catalog-settings:rw"],
  ["catalogSettings.list", "catalog-settings:rw"],
  ["catalogSettings.update", "catalog-settings:rw"],
  ["org.get", "org:rw"],
  ["org.checkSubdomain", "org:rw"],
  ["org.updateSubdomain", "org:rw"],
  ["customer.list", "customer:rw"],
  ["customer.getOne", "customer:rw"],
  ["customer.create", "customer:rw"],
  ["customer.update", "customer:rw"],
  ["customer.delete", "customer:rw"],
  // Carteira do Winthor (clientes, dívida, pedidos) para virar leads no Órbita.
  ["erpCarteira.listar", "customer:rw"],
  ["sales.list", "sales:rw"],
  ["sales.get", "sales:rw"],
  ["sales.create", "sales:rw"],
  ["stocks.list", "stocks:rw"],
  // Galpão do WMS para a sala NERP do Órbita Station: só leitura.
  ["wms.listWarehouses", "stocks:rw"],
  ["wms.getWarehouse", "stocks:rw"],
  ["wms.getWarehouseVersion", "stocks:rw"],
  ["wms.saveAreas", "stocks:rw"],
  ["wms.createMissingAreas", "stocks:rw"],
  // Pátio das docas pela sala do galpão (spec wms-patio-pelo-orbita).
  ["wms.dockBoard", "stocks:rw"],
  ["wms.dockVehicle", "stocks:rw"],
  ["wms.releaseDock", "stocks:rw"],
  ["dashboard.list", "dashboard:r"],
]);

/** Escopo exigido por uma procedure, ou `null` se ela não é da integração. */
export function escopoS2SExigido(path: readonly string[]): string | null {
  return ESCOPO_POR_PATH.get(path.join(".")) ?? null;
}

export function s2sPodeAcessar(
  path: readonly string[],
  scopes: readonly string[],
): boolean {
  if (scopes.includes(S2S_ESCOPO_TOTAL)) return true;
  const exigido = escopoS2SExigido(path);
  return exigido !== null && scopes.includes(exigido);
}
