"use client";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { ArrowLeft, Printer } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useWarehouse } from "../hooks/use-wms";
import {
  ADDRESS_LABEL_HEIGHT_MM,
  ADDRESS_LABEL_WIDTH_MM,
  AddressLabel,
  addressQrUrl,
} from "./address-label";

const ALL = "__all__";

// Impressão das etiquetas de endereço: uma por página de 20 × 8 cm (impressora de etiqueta), filtradas por rua, prédio
// ou nível. Na impressão só as etiquetas aparecem; menu e filtros somem.
export function AddressLabelsPrint({ warehouseId }: { warehouseId: string }) {
  const { data: snapshot, isLoading, error } = useWarehouse(warehouseId);
  const [streetId, setStreetId] = useState(ALL);
  const [rackId, setRackId] = useState(ALL);
  const [level, setLevel] = useState(ALL);

  const streets = useMemo(
    () => [
      ...new Map(
        (snapshot?.racks ?? []).map((rack) => [rack.streetId, rack.streetName]),
      ).entries(),
    ],
    [snapshot],
  );
  const racks = (snapshot?.racks ?? []).filter(
    (rack) => streetId === ALL || rack.streetId === streetId,
  );
  const levels = [
    ...new Set(
      racks.flatMap((rack) => rack.levelHeightsMm.map((_, index) => index + 1)),
    ),
  ].sort((first, second) => first - second);
  const rackIds = new Set(
    racks
      .filter((rack) => rackId === ALL || rack.id === rackId)
      .map((rack) => rack.id),
  );
  const cells = (snapshot?.cells ?? [])
    .filter(
      (cell) =>
        rackIds.has(cell.rackId) &&
        (level === ALL || cell.level === Number(level)),
    )
    .sort((first, second) => first.address.localeCompare(second.address));

  if (isLoading) return <Spinner />;
  if (error || !snapshot)
    return (
      <p className="text-destructive">
        {error?.message ?? "Galpão não encontrado"}
      </p>
    );
  const origin = typeof window === "undefined" ? "" : window.location.origin;

  return (
    <div className="space-y-4">
      <style>{`
        @page { size: ${ADDRESS_LABEL_WIDTH_MM}mm ${ADDRESS_LABEL_HEIGHT_MM}mm; margin: 0; }
        @media print {
          body * { visibility: hidden; }
          .wms-labels, .wms-labels * { visibility: visible; }
          .wms-labels { position: absolute; inset: 0 auto auto 0; gap: 0 !important; }
          .wms-labels > * { break-after: page; border: 0 !important; border-radius: 0 !important; }
        }
      `}</style>

      <div className="flex flex-wrap items-end gap-3 print:hidden">
        <Button variant="outline" asChild>
          <Link href={`/wms/${warehouseId}`}>
            <ArrowLeft /> {snapshot.warehouse.name}
          </Link>
        </Button>
        <Filter
          label="Rua"
          value={streetId}
          onChange={(value) => {
            setStreetId(value);
            setRackId(ALL);
          }}
          options={streets.map(([id, name]) => ({ id, name }))}
        />
        <Filter
          label="Prédio"
          value={rackId}
          onChange={setRackId}
          options={racks.map((rack) => ({
            id: rack.id,
            name: `${rack.streetName} · ${rack.name}`,
          }))}
        />
        <Filter
          label="Nível"
          value={level}
          onChange={setLevel}
          options={levels.map((value) => ({
            id: String(value),
            name: `Nível ${value}`,
          }))}
        />
        <Button onClick={() => window.print()} disabled={cells.length === 0}>
          <Printer /> Imprimir {cells.length}{" "}
          {cells.length === 1 ? "etiqueta" : "etiquetas"}
        </Button>
      </div>
      <p className="text-muted-foreground text-sm print:hidden">
        Tamanho real: 20 × 8 cm, uma por página. Para baixar, escolha
        &quot;Salvar como PDF&quot; no destino da impressão. O QR abre o
        endereço no WMS do NERP (com login) para pôr, mover ou retirar.
      </p>

      <div className="wms-labels flex flex-col gap-4">
        {cells.map((cell) => (
          <AddressLabel
            key={cell.shelfId}
            address={cell.address}
            qrUrl={addressQrUrl(origin, warehouseId, cell.address)}
            caption={snapshot.warehouse.name}
          />
        ))}
      </div>
    </div>
  );
}

function Filter({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { id: string; name: string }[];
}) {
  return (
    <div className="grid gap-1">
      <Label>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger className="w-48">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>Todos</SelectItem>
          {options.map((option) => (
            <SelectItem key={option.id} value={option.id}>
              {option.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
