import { updateCatalogOrderQuote } from "./update-quote";
import { updateCatalogOrderStage } from "./update-stage";
import { updateCatalogOrderStatus } from "./update-status";

export const catalogOrderRoutes = {
  updateStatus: updateCatalogOrderStatus,
  updateQuote: updateCatalogOrderQuote,
  updateStage: updateCatalogOrderStage,
};
