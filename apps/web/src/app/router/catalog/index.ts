import { createSettingsCatalog } from "./create";
import { getUserCatalog } from "./get-user";
import { listSettingsCatalog } from "./list";
import { listProductsOfCart } from "./list-my-products";
import { listOfferCatalogs } from "./offer-catalogs";
import { listShowcaseCategories } from "./showcase-categories";
import { updateCategoryAppearance } from "./update-category-appearance";
import { listOffers } from "./list-offers";
import { listProducts } from "./list-products";
import { listPublicCategories } from "./public-categories";
import { loginCatalog } from "./login";
import { logoutCatalog } from "./logout";
import { orbitaConnectionCatalog } from "./orbita-connection";
import { getProductAndProductsByCategory } from "./product_with_category";
import { publicSettingsCatalog } from "./public";
import { signupCatalog } from "./signup";
import { store3dCatalog } from "./store-3d";
import { updateSettingsCatalog } from "./update";
import { updateCustomer } from "./update-customer";

export const catalogSettingsRouter = {
  create: createSettingsCatalog,
  list: listSettingsCatalog,
  public: publicSettingsCatalog,
  update: updateSettingsCatalog,
  relatedProducts: getProductAndProductsByCategory,
  listProducts: listProducts,
  publicCategories: listPublicCategories,
  listOffers,
  loginCatalog: loginCatalog,
  logoutCatalog,
  signupCatalog: signupCatalog,
  getUser: getUserCatalog,
  updateCustomer: updateCustomer,
  listProductsOfCart: listProductsOfCart,
  showcaseCategories: listShowcaseCategories,
  updateCategoryAppearance,
  offerCatalogs: listOfferCatalogs,
  orbitaConnection: orbitaConnectionCatalog,
  store3d: store3dCatalog,
};
