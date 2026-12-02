"use client";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { GalpaoV1 as WarehouseSnapshot } from "@/features/wms/domain/galpao-v1";
import { useState } from "react";
import { toast } from "sonner";
import { useSyncErpWarehouse } from "../hooks/use-wms";

type Report = Awaited<
  ReturnType<ReturnType<typeof useSyncErpWarehouse>["mutateAsync"]>
>;

/** Medidas do porta-palete que já está no espelho; sem nenhum, o valor inicial que a pessoa confirma. */
function initialMeasures(snapshot: WarehouseSnapshot) {
  const rack = snapshot.racks.find((candidate) => !candidate.floorArea);
  const levels = rack?.levelHeightsMm ?? [];
  return {
    positionWidthMm: rack?.positionWidthsMm[0] ?? 1300,
    depthMm: rack?.depthMm ?? 1100,
    levelHeightMm: levels.length > 1 ? levels[1] - levels[0] : 1500,
    aisleMm: 3000,
  };
}

/** Já sincronizado com ímpares e pares frente a frente: algum prédio está virado para o corredor de cima. */
const isFacingSides = (snapshot: WarehouseSnapshot) =>
  snapshot.racks.some((rack) => rack.placement?.rotation === 180);

const FIELDS = [
  { key: "positionWidthMm", label: "Largura do vão (mm)" },
  { key: "depthMm", label: "Profundidade do porta-palete (mm)" },
  { key: "levelHeightMm", label: "Altura de cada nível (mm)" },
  { key: "aisleMm", label: "Corredor entre ruas (mm)" },
] as const;

// Galpão espelhado do ERP (spec wms-espelho-swms): o ERP diz rua, prédio, nível e apto; a medida física é de quem
// sincroniza. Posição de porta-palete que já existe só muda com "Refazer a planta".
export function ErpSyncDialog({
  snapshot,
  onClose,
}: {
  snapshot: WarehouseSnapshot;
  onClose: () => void;
}) {
  const sync = useSyncErpWarehouse();
  const [measures, setMeasures] = useState(() => initialMeasures(snapshot));
  const [ladosOpostos, setLadosOpostos] = useState(() =>
    isFacingSides(snapshot),
  );
  const [redesenhar, setRedesenhar] = useState(false);
  const [report, setReport] = useState<Report | null>(null);

  const submit = () =>
    sync.mutate(
      {
        warehouseId: snapshot.warehouse.id,
        ...measures,
        ladosOpostos,
        redesenhar,
      },
      {
        onSuccess: (result) => {
          setReport(result);
          toast.success("Galpão sincronizado com o ERP");
        },
        onError: (error) => toast.error(error.message),
      },
    );

  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Sincronizar com o ERP</DialogTitle>
        </DialogHeader>
        <p className="text-muted-foreground text-sm">
          Lê o WMS do ERP pelo mapeamento de banco (Integrações → Mapeamento) e
          atualiza este galpão. O ERP só é lido. As medidas valem para os
          porta-paletes novos; os que já existem só mudam com "Refazer a
          planta".
        </p>
        <div className="grid grid-cols-2 gap-3">
          {FIELDS.map((field) => (
            <div key={field.key} className="grid gap-1">
              <Label>{field.label}</Label>
              <Input
                type="number"
                value={measures[field.key]}
                onChange={(event) =>
                  setMeasures((current) => ({
                    ...current,
                    [field.key]: Number(event.target.value),
                  }))
                }
              />
            </div>
          ))}
        </div>
        <div className="grid gap-2">
          <div className="flex items-center gap-2">
            <Checkbox
              id="erp-sync-facing-sides"
              checked={ladosOpostos}
              onCheckedChange={(checked) => setLadosOpostos(checked === true)}
            />
            <Label htmlFor="erp-sync-facing-sides" className="font-normal">
              Prédios ímpares de um lado da rua e pares do outro, frente a
              frente
            </Label>
          </div>
          <div className="flex items-center gap-2">
            <Checkbox
              id="erp-sync-redraw"
              checked={redesenhar}
              onCheckedChange={(checked) => setRedesenhar(checked === true)}
            />
            <Label htmlFor="erp-sync-redraw" className="font-normal">
              Refazer a planta: reposiciona e remede os prédios que já existem
            </Label>
          </div>
        </div>
        {report && (
          <div className="grid gap-1 rounded-md bg-muted/60 p-3 text-sm">
            <p>
              {report.ruas} rua(s) · {report.predios} prédio(s) ·{" "}
              {report.enderecos} endereço(s)
            </p>
            <p>
              Lotes: {report.lotes.criados} criado(s),{" "}
              {report.lotes.atualizados} atualizado(s), {report.lotes.removidos}{" "}
              removido(s) · {report.pickings} picking(s) ·{" "}
              {report.produtosTrazidos} produto(s) trazido(s) ·{" "}
              {report.produtosMedidos} com medida da caixa
            </p>
            {report.avisos.map((aviso) => (
              <p key={aviso} className="text-amber-700 dark:text-amber-400">
                {aviso}
              </p>
            ))}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Fechar
          </Button>
          <Button onClick={submit} disabled={sync.isPending}>
            {sync.isPending ? "Sincronizando…" : "Sincronizar agora"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
