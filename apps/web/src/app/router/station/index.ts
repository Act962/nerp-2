import { dockVehicle, getDockBoard, getWarehouse, getWarehouseVersion, listWarehousesForEditor, proposeMissingAreas, releaseDock, saveAreas } from "./galpao";
import { listItems, moveItem, pickUpItem, placeItem, placeRoomDefaults, setItemRole } from "./decor-items";
import { getEditorOptions } from "./get-editor-options";
import { getJoinToken } from "./get-join-token";
import { getPoints } from "./get-points";
import { getStation } from "./get-station";
import { saveAvatar, saveCollaboratorAvatar } from "./save-avatar";
import { updateStation } from "./update-station";

// Station do NERP (spec station.md). Nenhuma procedure daqui entra em `lib/s2s-scopes.ts`: só a sessão do usuário.
export const stationRoutes = {
  getStation,
  getJoinToken,
  getPoints,
  getEditorOptions,
  updateStation,
  items: {
    list: listItems,
    place: placeItem,
    move: moveItem,
    pickUp: pickUpItem,
    setRole: setItemRole,
    placeDefaults: placeRoomDefaults,
  },
  galpao: {
    warehouses: listWarehousesForEditor,
    warehouse: getWarehouse,
    warehouseVersion: getWarehouseVersion,
    saveAreas,
    missingAreas: proposeMissingAreas,
    docks: getDockBoard,
    dockVehicle,
    releaseDock,
  },
  avatar: {
    save: saveAvatar,
    saveCollaborator: saveCollaboratorAvatar,
  },
};
