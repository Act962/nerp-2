"use client";

import { Armchair } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useStationItems, usePlaceStationRoomDefaults } from "../hooks/use-station";
import { ROOM_KINDS } from "../layout/room-kinds";
import type { RoomLayout } from "../layout/station-layout";

/**
 * Móveis da sala na ficha do editor (spec 0131, seção 15): aviso de Atendimento sem cadeira de atendente (RF-61) e
 * "Pôr os móveis padrão" do tipo da sala (RF-56). Os móveis em si são itens: mexe-se neles em "Decorar a estação".
 */
export function RoomFurnitureBox({ room, isSaved }: { room: RoomLayout; isSaved: boolean }) {
  const items = useStationItems().data?.items ?? [];
  const placeDefaults = usePlaceStationRoomDefaults();
  const inRoom = items.filter((item) => Math.abs(item.x - room.cx) <= room.halfX && Math.abs(item.z - room.cz) <= room.halfZ);
  const attendantSeats = inRoom.filter((item) => item.role === "attendant_seat").length;
  const kindLabel = ROOM_KINDS[room.kind].label;

  const place = () =>
    placeDefaults.mutate(
      { roomKey: room.key },
      {
        onSuccess: ({ placed, skipped }) =>
          toast.success(placed ? `${placed} móveis postos${skipped ? `; ${skipped} ficaram de fora por falta de espaço` : ""}.` : "Não sobrou espaço para os móveis padrão."),
        onError: (error) => toast.error(error.message),
      },
    );

  return (
    <section className="space-y-2 rounded-xl border border-white/10 bg-white/5 p-3">
      <p className="text-xs uppercase tracking-wider text-white/60">Móveis da sala</p>
      <p className="text-xs text-white/60">
        {inRoom.length} {inRoom.length === 1 ? "móvel" : "móveis"} nesta sala. Mova, gire, tire ou mude a função de cada um em &quot;Decorar a estação&quot;.
      </p>
      {room.kind === "chat" && attendantSeats === 0 && (
        <p className="rounded-lg bg-warning/20 p-2 text-xs text-white">Esta sala não tem cadeira de atendente: os atendentes não aparecem sentados. Escolha a função &quot;Cadeira de atendente&quot; numa cadeira.</p>
      )}
      <Button size="sm" variant="secondary" className="w-full" disabled={!isSaved || placeDefaults.isPending} onClick={place}>
        <Armchair /> Pôr os móveis padrão de {kindLabel}
      </Button>
      {!isSaved && <p className="text-[11px] text-white/50">Salve a estação antes de pôr os móveis padrão.</p>}
    </section>
  );
}
