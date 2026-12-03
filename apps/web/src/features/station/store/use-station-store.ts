import { create } from "zustand";
import type { RoomLayout } from "../layout/station-layout";

export type StationStatus = "loading" | "ready" | "no-webgl" | "error";
export type StationPanel = "none" | "studio" | "map" | "editor" | "decor";

interface OrbitaStationState {
  status: StationStatus;
  errorMessage: string | null;
  currentRoom: RoomLayout | null;
  panel: StationPanel;
  setStatus: (status: StationStatus, errorMessage?: string) => void;
  setCurrentRoom: (room: RoomLayout | null) => void;
  setPanel: (panel: StationPanel) => void;
}

export const useStationStore = create<OrbitaStationState>((set) => ({
  status: "loading",
  errorMessage: null,
  currentRoom: null,
  panel: "none",
  setStatus: (status, errorMessage) => set({ status, errorMessage: errorMessage ?? null }),
  setCurrentRoom: (currentRoom) => set({ currentRoom }),
  setPanel: (panel) => set({ panel }),
}));
