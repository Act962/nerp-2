import { categoryRoutes } from "./category";
import { forcaVendasRoutes } from "./forca-vendas";
import { forcaVendasGestaoRoutes } from "./forca-vendas-gestao";
import { jornadasRoutes } from "./jornadas";
import { melhoriasRoutes } from "./melhorias";
import { onboardingRoutes } from "./onboarding";
import { orgRoutes } from "./org";
import { deviceRoutes } from "./device";
import { desktopReleaseRoutes } from "./desktop-release";
import { productsRoutes } from "./products";
import { catalogSettingsRouter } from "./catalog";
import { store3dRouter } from "./store-3d";
import { storeBuilderRouter } from "./store-builder";
import { catalogOrderRoutes } from "./catalog-order";
import { stockRoutes } from "./stock";
import { scannerRoutes } from "./scanner";
import { inventoryRoutes } from "./inventory";
import { purchaseRoutes } from "./purchase";
import { checkoutRouter } from "./checkout";
import { dashboardRoutes } from "./dashboard";
import { customerRoutes } from "./customer";
import { SalesRoutes } from "./sales";
import { caixaRoutes } from "./caixa";
import { cashRegisterRoutes } from "./cash-register";
import { pdvMediaRoutes } from "./pdv-media";
import { pdvSettingsRoutes } from "./pdv-settings";
import { cancelRequestRoutes } from "./cancel-request";
import { financeiroRoutes } from "./financeiro";
import { receiptTemplateRoutes } from "./receipt-template";
import { kitchenRoutes } from "./pedidos";
import { collaboratorRoutes } from "./collaborators";
import { calendarRoutes } from "./calendar";
import { fieldMapRoutes } from "./field-map";
import { promoterRouteRoutes } from "./promoter-route";
import { memberRoutes } from "./members";
import { promotionalCatalogRouter } from "./promotional-catalog";
import { rankingRouter } from "./ranking";
import { supplierRoutes } from "./supplier";
import { storeRoutes } from "./store";
import { brandRoutes } from "./brand";
import { floorPlanRoutes } from "./floor-plan";
import { mapLayerRoutes } from "./map-layer";
import { mapObjectRoutes } from "./map-object";
import { mapAnnotationRoutes } from "./map-annotation";
import { pdvPhotoRoutes } from "./pdv-photo";
import { planogramRoutes } from "./planogram";
import { wmsRoutes } from "./wms";
import { stationRoutes } from "./station";
import { bookRoutes } from "./book";
import { bookFolderRoutes } from "./book-folder";
import { spaceNegotiationRoutes } from "./space-negotiation";
import { mediaTypeRoutes } from "./trade-catalog/media-type";
import { negotiationTypeRoutes } from "./trade-catalog/negotiation-type";
import { storeSectorRoutes } from "./trade-catalog/store-sector";
import { mediaTypePriceRoutes } from "./trade-catalog/media-type-price";
import { tradePricingSettingsRoutes } from "./trade-catalog/pricing-settings";
import { regionCostBenchmarkRoutes } from "./trade-catalog/region-benchmark";
import { catalogPdvRoutes } from "./trade-catalog/catalog-pdv";
import { tradeCatalogDocRoutes } from "./trade-catalog/catalog-doc";
import { mediaModelPhotoRoutes } from "./media-model-photo";
import { tradeCatalogSeedRoutes } from "./trade-catalog/seed";
import { invitationRoutes } from "./invitation";
import { promotorRoutes } from "./promotor";
import { billingRoutes } from "./billing";
import { couponRoutes } from "./coupon";
import { directoryRoutes } from "./directory";
import { distributorRoutes } from "./distributor";
import { shopperRoutes } from "./shopper";
import { shopperInsightsRoutes } from "./shopper-insights";
import { storeInventoryRoutes } from "./store-inventory";
import { tradegramPublicRoutes } from "./tradegram-public";
import { tradeDashboardRoutes } from "./trade-dashboard";
import { tradeInterestRoutes } from "./trade-interest";
import { erpSyncRoutes } from "./erp-sync";
import { erpCarteiraRoutes } from "./erp-carteira";
import { agendaRoutes } from "./agenda";
import { automacoesRoutes } from "./automacoes";
import { campanhasRoutes } from "./campanhas";
import { conversationRoutes } from "./conversation";
import { crmRoutes } from "./crm";
import { messageRoutes } from "./message";
import { astroRoutes } from "./astro";
import { starsRoutes } from "./stars";
import { whatsappRoutes } from "./whatsapp";
import { integracoesRoutes } from "./integracoes";
import { fiscalConfigRoutes } from "./fiscal-config";
import { googleDriveRoutes } from "./google-drive";
import { oracleExplorerRoutes } from "./oracle-explorer";
import { mapeamentoBancoRoutes } from "./mapeamento-banco";
import { mcpRoutes } from "./mcp";
import { dashboardWidgetsRoutes } from "./dashboard-widgets";
import { orgDashboardRoutes } from "./org-dashboard";
import { precosRoutes } from "./precos";
import { siteRoutes } from "./site";

export const router = {
  products: productsRoutes,
  categories: categoryRoutes,
  catalogSettings: catalogSettingsRouter,
  store3d: store3dRouter,
  storeBuilder: storeBuilderRouter,
  catalogOrder: catalogOrderRoutes,
  stocks: stockRoutes,
  scanner: scannerRoutes,
  inventory: inventoryRoutes,
  purchase: purchaseRoutes,
  org: orgRoutes,
  checkout: checkoutRouter,
  dashboard: dashboardRoutes,
  customer: customerRoutes,
  sales: SalesRoutes,
  caixa: caixaRoutes,
  cashRegister: cashRegisterRoutes,
  pdvMedia: pdvMediaRoutes,
  pdvSettings: pdvSettingsRoutes,
  cancelRequest: cancelRequestRoutes,
  financeiro: financeiroRoutes,
  receiptTemplate: receiptTemplateRoutes,
  kitchen: kitchenRoutes,
  collaborators: collaboratorRoutes,
  calendar: calendarRoutes,
  fieldMap: fieldMapRoutes,
  promoterRoute: promoterRouteRoutes,
  members: memberRoutes,
  promotionalCatalog: promotionalCatalogRouter,
  ranking: rankingRouter,
  supplier: supplierRoutes,
  store: storeRoutes,
  brand: brandRoutes,
  floorPlan: floorPlanRoutes,
  mapLayer: mapLayerRoutes,
  mapObject: mapObjectRoutes,
  mapAnnotation: mapAnnotationRoutes,
  pdvPhoto: pdvPhotoRoutes,
  promotor: promotorRoutes,
  planogram: planogramRoutes,
  wms: wmsRoutes,
  station: stationRoutes,
  book: bookRoutes,
  bookFolder: bookFolderRoutes,
  spaceNegotiation: spaceNegotiationRoutes,
  mediaType: mediaTypeRoutes,
  negotiationType: negotiationTypeRoutes,
  storeSector: storeSectorRoutes,
  mediaTypePrice: mediaTypePriceRoutes,
  tradePricingSettings: tradePricingSettingsRoutes,
  regionCostBenchmark: regionCostBenchmarkRoutes,
  catalogPdv: catalogPdvRoutes,
  tradeCatalogDoc: tradeCatalogDocRoutes,
  mediaModelPhoto: mediaModelPhotoRoutes,
  tradeCatalogSeed: tradeCatalogSeedRoutes,
  invitation: invitationRoutes,
  tradegramPublic: tradegramPublicRoutes,
  tradeDashboard: tradeDashboardRoutes,
  tradeInterest: tradeInterestRoutes,
  distributor: distributorRoutes,
  directory: directoryRoutes,
  billing: billingRoutes,
  shopper: shopperRoutes,
  coupon: couponRoutes,
  storeInventory: storeInventoryRoutes,
  shopperInsights: shopperInsightsRoutes,
  erpSync: erpSyncRoutes,
  erpCarteira: erpCarteiraRoutes,
  forcaVendas: forcaVendasRoutes,
  forcaVendasGestao: forcaVendasGestaoRoutes,
  agenda: agendaRoutes,
  automacoes: automacoesRoutes,
  campanhas: campanhasRoutes,
  conversation: conversationRoutes,
  crm: crmRoutes,
  message: messageRoutes,
  stars: starsRoutes,
  astro: astroRoutes,
  onboarding: onboardingRoutes,
  jornadas: jornadasRoutes,
  melhorias: melhoriasRoutes,
  whatsapp: whatsappRoutes,
  integracoes: integracoesRoutes,
  fiscalConfig: fiscalConfigRoutes,
  googleDrive: googleDriveRoutes,
  oracleExplorer: oracleExplorerRoutes,
  mapeamentoBanco: mapeamentoBancoRoutes,
  mcp: mcpRoutes,
  dashboardWidgets: dashboardWidgetsRoutes,
  orgDashboard: orgDashboardRoutes,
  precos: precosRoutes,
  site: siteRoutes,
  device: deviceRoutes,
  desktopRelease: desktopReleaseRoutes,
};
