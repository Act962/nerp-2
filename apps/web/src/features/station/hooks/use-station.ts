// Hooks do Station do NERP (spec station.md). Os nomes e o comportamento seguem os do Órbita Station.
"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { orpc } from "@/lib/orpc";

export function useStation() {
  return useQuery({ ...orpc.station.getStation.queryOptions(), staleTime: Infinity, refetchOnWindowFocus: false });
}

export function useUpdateStation() {
  const queryClient = useQueryClient();
  return useMutation({
    ...orpc.station.updateStation.mutationOptions(),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: orpc.station.getStation.key() });
      // Sala nova ganha os móveis padrão e sala movida leva os móveis junto (spec 0131, seção 15).
      void queryClient.invalidateQueries({ queryKey: orpc.station.items.list.key() });
    },
  });
}

/** Galpões, membros e colaboradores do editor da estação. Só busca com o editor ou a decoração aberta. */
export function useStationEditorOptions(enabled: boolean) {
  return useQuery({ ...orpc.station.getEditorOptions.queryOptions(), enabled, staleTime: 60_000 });
}

export type EditorOptions = NonNullable<ReturnType<typeof useStationEditorOptions>["data"]>;

/** Galpões do WMS para escolher na sala do galpão. */
export function useStationWarehouses(enabled: boolean) {
  return useQuery({ ...orpc.station.galpao.warehouses.queryOptions(), enabled, staleTime: 60_000 });
}

const NERP_VERSION_INTERVAL_MS = 30_000;
const NERP_RETRY_INTERVAL_MS = 10_000;
/** Leitura completa mesmo sem mudança de versão: pega o que a versão aproximada do WMS não enxerga. */
const NERP_FULL_READ_MS = 10 * 60_000;

/**
 * Galpão da sala NERP (specs 0134 e 0135). Pergunta a versão a cada 30 s e só baixa o galpão quando ela muda. As
 * perguntas só rodam com a pessoa na sala ou com um painel do galpão aberto (`isActive`); fora disso fica o último
 * galpão lido. Falha na leitura não apaga o galpão: `snapshot` é o último que veio certo e `isOffline` avisa.
 */
export function useStationWarehouse(roomKey: string | null, isActive: boolean) {
  const input = { roomKey: roomKey ?? "" };
  const versionQuery = useQuery({
    ...orpc.station.galpao.warehouseVersion.queryOptions({ input }),
    enabled: !!roomKey && isActive,
    refetchInterval: (query) => (query.state.data?.status === "connected" ? NERP_VERSION_INTERVAL_MS : NERP_RETRY_INTERVAL_MS),
    staleTime: 0,
  });
  const version = versionQuery.data?.version ?? null;
  const warehouseOptions = orpc.station.galpao.warehouse.queryOptions({ input });
  const warehouseQuery = useQuery({
    ...warehouseOptions,
    queryKey: [...warehouseOptions.queryKey, version],
    // Fora da sala lê uma vez (o galpão aparece no mapa da estação); dentro, a cada versão nova.
    // Na sala, espera a primeira versão para não baixar o galpão duas vezes ao entrar.
    enabled: !!roomKey && (!isActive || versionQuery.isFetched),
    staleTime: NERP_FULL_READ_MS,
    // Leitura que falhou (NERP lento ou fora) tenta de novo logo, mesmo fora da sala: sem isso o galpão some até a próxima versão.
    refetchInterval: (query) => (query.state.data?.status === "error" || query.state.status === "error" ? NERP_RETRY_INTERVAL_MS : isActive ? NERP_FULL_READ_MS : false),
    placeholderData: keepPreviousData,
  });

  // Último galpão que veio certo: guardado no estado durante a renderização (padrão do React para "valor anterior").
  const [lastGood, setLastGood] = useState<{ data: NonNullable<typeof warehouseQuery.data>; syncedAt: number } | null>(null);
  const data = warehouseQuery.data;
  if (data?.status === "connected" && data.snapshot && lastGood?.data !== data) {
    setLastGood({ data, syncedAt: warehouseQuery.dataUpdatedAt });
  }
  const isVersionOk = versionQuery.data?.status === "connected" && !versionQuery.isError;
  const isOffline =
    (!!data && data.status === "error") || warehouseQuery.isError || (versionQuery.isFetched && !isVersionOk && versionQuery.data?.status !== "unlinked");
  const syncedAt = Math.max(lastGood?.syncedAt ?? 0, isVersionOk && !isOffline ? versionQuery.dataUpdatedAt : 0);
  return {
    data: lastGood?.data ?? data,
    message: data?.message ?? null,
    isOffline,
    syncedAt: syncedAt || null,
  };
}

/** Grava as áreas do editor da planta no NERP (spec 0138) e relê a versão e o galpão da sala. */
export function useSaveStationWarehouseAreas() {
  const queryClient = useQueryClient();
  return useMutation({
    ...orpc.station.galpao.saveAreas.mutationOptions(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: orpc.station.galpao.warehouseVersion.key() });
      void queryClient.invalidateQueries({ queryKey: orpc.station.galpao.warehouse.key() });
    },
  });
}

/** Áreas do processo que faltam no galpão, com o lugar proposto pelo NERP (não grava). */
export function useProposeStationMissingAreas() {
  return useMutation(orpc.station.galpao.missingAreas.mutationOptions());
}

/** Docas da sala do galpão (spec 0140): buscadas só com o painel de docas aberto. */
export function useStationDockBoard(roomKey: string, enabled: boolean) {
  return useQuery({ ...orpc.station.galpao.docks.queryOptions({ input: { roomKey } }), enabled, staleTime: 0 });
}

/** Encostar e liberar mexem no galpão: relê as docas, a versão e o galpão para o caminhão aparecer ou sair. */
function useDockMutationOptions() {
  const queryClient = useQueryClient();
  return {
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: orpc.station.galpao.docks.key() });
      void queryClient.invalidateQueries({ queryKey: orpc.station.galpao.warehouseVersion.key() });
      void queryClient.invalidateQueries({ queryKey: orpc.station.galpao.warehouse.key() });
    },
  };
}

export function useDockStationVehicle() {
  return useMutation({ ...orpc.station.galpao.dockVehicle.mutationOptions(), ...useDockMutationOptions() });
}

export function useReleaseStationDock() {
  return useMutation({ ...orpc.station.galpao.releaseDock.mutationOptions(), ...useDockMutationOptions() });
}

export type StationWarehouseRoomData = NonNullable<ReturnType<typeof useStationWarehouse>["data"]>;

/** Token da sala de tempo real. Pedido sob demanda (na conexão e em cada reconexão), sem cache. */
export function useFetchStationJoinToken() {
  const queryClient = useQueryClient();
  return () => queryClient.fetchQuery({ ...orpc.station.getJoinToken.queryOptions(), staleTime: 0 });
}

export function useSaveStationAvatar() {
  return useMutation(orpc.station.avatar.save.mutationOptions());
}

/** Itens de decoração da estação (spec 0118). Relidos ao receber o aviso `items` dos colegas (RF-14). */
export function useStationItems() {
  return useQuery({ ...orpc.station.items.list.queryOptions(), staleTime: Infinity, refetchOnWindowFocus: false });
}

export function usePlaceStationItem() {
  const queryClient = useQueryClient();
  return useMutation({
    ...orpc.station.items.place.mutationOptions(),
    onSettled: () => queryClient.invalidateQueries({ queryKey: orpc.station.items.list.key() }),
  });
}

export function useMoveStationItem() {
  const queryClient = useQueryClient();
  return useMutation({
    ...orpc.station.items.move.mutationOptions(),
    onSettled: () => queryClient.invalidateQueries({ queryKey: orpc.station.items.list.key() }),
  });
}

export function usePickUpStationItem() {
  const queryClient = useQueryClient();
  return useMutation({
    ...orpc.station.items.pickUp.mutationOptions(),
    onSettled: () => queryClient.invalidateQueries({ queryKey: orpc.station.items.list.key() }),
  });
}

/** Função do móvel (spec 0131, RF-57): cadeira de atendente, de espera, lugar de fila ou mesa de trabalho. */
export function useSetStationItemRole() {
  const queryClient = useQueryClient();
  return useMutation({
    ...orpc.station.items.setRole.mutationOptions(),
    onSettled: () => queryClient.invalidateQueries({ queryKey: orpc.station.items.list.key() }),
  });
}

/** "Pôr os móveis padrão" de uma sala (spec 0131, RF-56). */
export function usePlaceStationRoomDefaults() {
  const queryClient = useQueryClient();
  return useMutation({
    ...orpc.station.items.placeDefaults.mutationOptions(),
    onSettled: () => queryClient.invalidateQueries({ queryKey: orpc.station.items.list.key() }),
  });
}

/** Relê os itens: depois do aviso de um colega pela sala do LiveKit. */
export function useRefreshStationItems() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: orpc.station.items.list.key() });
}

export type StationDecorItem = NonNullable<ReturnType<typeof useStationItems>["data"]>["items"][number];

const POINTS_INTERVAL_MS = 30_000;

/** Pontos do Órbita para a barra da estação: a cada 30 s, só com a aba visível. `null` = sem Órbita ligado. */
export function useStationPoints() {
  return useQuery({
    ...orpc.station.getPoints.queryOptions(),
    refetchInterval: POINTS_INTERVAL_MS,
    refetchIntervalInBackground: false,
    retry: 1,
  });
}

export type StationPointsData = NonNullable<ReturnType<typeof useStationPoints>["data"]>;

/** Relê os pontos: chamado quando o galpão mostra uma tarefa nova feita, para as moedas aparecerem logo. */
export function useRefreshStationPoints() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: orpc.station.getPoints.key() });
}
