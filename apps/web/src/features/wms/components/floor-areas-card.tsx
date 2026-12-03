"use client";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { GalpaoV1 as WarehouseSnapshot } from "@/features/wms/domain/galpao-v1";
import { toast } from "sonner";
import { useSetupFloorArea } from "../hooks/use-wms";
import {
  FLOOR_AREA_DEFAULT_NAMES,
  FLOOR_AREA_TYPES,
  floorSlotCount,
} from "../lib/floor-areas";

type RectGeometry = { kind?: string; width?: number; height?: number };

// Áreas da planta (recebimento, separação, expedição, avarias, vencidos): as que ainda não guardam palete ganham o
// botão "Criar vagas". As que já têm vagas aparecem como ruas, logo abaixo.
export function FloorAreasCard({ snapshot }: { snapshot: WarehouseSnapshot }) {
  const setupFloorArea = useSetupFloorArea();
  const linkedAreaIds = new Set(
    snapshot.racks.flatMap((rack) =>
      rack.floorArea ? [rack.floorArea.id] : [],
    ),
  );
  const areas = snapshot.areas.filter((area) =>
    (FLOOR_AREA_TYPES as readonly string[]).includes(area.type),
  );
  if (areas.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        Desenhe recebimento, separação, expedição, avarias e vencidos em
        &quot;Desenhar planta&quot; para receberem paletes no chão.
      </p>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Áreas do processo</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        {areas.map((area) => {
          const geometry = area.geometry as RectGeometry | null;
          const name =
            area.name?.trim() || FLOOR_AREA_DEFAULT_NAMES[area.type] || "Área";
          const isLinked = linkedAreaIds.has(area.id);
          const slots =
            geometry?.kind === "RECT" && geometry.width && geometry.height
              ? floorSlotCount(geometry.width, geometry.height)
              : 0;
          return (
            <div
              key={area.id}
              className="flex items-center gap-3 rounded-md border px-3 py-2 text-sm"
            >
              <span className="font-medium">{name}</span>
              {isLinked ? (
                <span className="text-muted-foreground text-xs">
                  com vagas no WMS
                </span>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={slots === 0 || setupFloorArea.isPending}
                  onClick={() =>
                    setupFloorArea.mutate(
                      { warehouseId: snapshot.warehouse.id, areaId: area.id },
                      {
                        onSuccess: (result) =>
                          toast.success(
                            `${name}: ${result.slots} vagas, endereços ${result.street}-01-01-01 em diante`,
                          ),
                        onError: (error) => toast.error(error.message),
                      },
                    )
                  }
                >
                  Criar {slots} vagas
                </Button>
              )}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
