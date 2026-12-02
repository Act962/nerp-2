import { addRacks } from "./add-racks";
import { addStreet } from "./add-street";
import { listDrivers, saveDriver } from "./drivers";
import {
  addSalesToLoad,
  advanceLoad,
  cancelLoad,
  listLoads,
  openLoad,
  removeSaleFromLoad,
  searchLoadableSales,
} from "./loads";
import { listVehicles, saveVehicle, saveVehicleLook } from "./vehicles";
import { deleteRack } from "./delete-rack";
import { deleteStreet } from "./delete-street";
import { getWarehouse } from "./get-warehouse";
import { getWarehouseVersion } from "./get-warehouse-version";
import { dockBoard, dockVehicle, releaseDock } from "./docks";
import { moveRacks } from "./move-racks";
import { saveAreas } from "./save-areas";
import { createMissingAreas } from "./create-missing-areas";
import { syncErpWarehouse } from "./sync-erp-warehouse";
import { setPicking, suggestAddress } from "./picking";
import { listWarehouses } from "./list-warehouses";
import { moveItem } from "./move-item";
import {
  cancelTask,
  claimTask,
  completeTask,
  generatePicking,
  listTasks,
  releaseTask,
  scanTaskAddress,
  taskProductivity,
} from "./tasks";
import {
  approveDiscard,
  cancelOccurrence,
  listOccurrences,
  recoverOccurrence,
  registerOccurrence,
  registerReturn,
  requestDiscard,
} from "./occurrences";
import { putAway } from "./put-away";
import {
  checkStoreOrderItem,
  claimStoreOrder,
  deliverStoreOrder,
  listStoreOrders,
  pickStoreOrderItem,
  releaseStoreOrder,
  storeOrderIndicators,
} from "./store-orders";
import { saveWarehouse } from "./save-warehouse";
import { setupFloorArea } from "./setup-floor-area";

export const wmsRoutes = {
  listWarehouses,
  getWarehouse,
  getWarehouseVersion,
  saveAreas,
  moveRacks,
  createMissingAreas,
  dockBoard,
  dockVehicle,
  releaseDock,
  syncErpWarehouse,
  suggestAddress,
  setPicking,
  saveWarehouse,
  addStreet,
  addRacks,
  deleteRack,
  deleteStreet,
  putAway,
  moveItem,
  setupFloorArea,
  listVehicles,
  saveVehicle,
  saveVehicleLook,
  listDrivers,
  saveDriver,
  listLoads,
  openLoad,
  searchLoadableSales,
  addSalesToLoad,
  removeSaleFromLoad,
  advanceLoad,
  cancelLoad,
  listOccurrences,
  registerOccurrence,
  requestDiscard,
  approveDiscard,
  recoverOccurrence,
  cancelOccurrence,
  registerReturn,
  listTasks,
  taskProductivity,
  generatePicking,
  claimTask,
  scanTaskAddress,
  completeTask,
  releaseTask,
  cancelTask,
  listStoreOrders,
  claimStoreOrder,
  releaseStoreOrder,
  pickStoreOrderItem,
  checkStoreOrderItem,
  deliverStoreOrder,
  storeOrderIndicators,
};
