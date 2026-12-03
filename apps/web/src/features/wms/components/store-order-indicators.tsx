"use client";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { formatBRL } from "@/utils/currency-formatter";
import { useState } from "react";
import { useStoreOrderIndicators } from "../hooks/use-wms";

const PERIODS = [7, 30, 90] as const;
type Period = (typeof PERIODS)[number];

// Indicadores básicos da separação na loja (spec station-separacao-de-pedidos, RF-8), só para o gestor. A devolução da
// falta é manual no piloto: a lista é o lembrete do que a loja precisa devolver.
export function StoreOrderIndicators() {
  const [isOpen, setIsOpen] = useState(false);
  const [days, setDays] = useState<Period>(7);
  const { data, isLoading } = useStoreOrderIndicators(days, isOpen);

  if (!isOpen) {
    return (
      <Button variant="outline" size="sm" onClick={() => setIsOpen(true)}>
        Ver indicadores da separação
      </Button>
    );
  }

  return (
    <Card>
      <CardContent className="space-y-3 p-4 text-sm">
        <div className="flex items-center justify-between gap-2">
          <p className="font-medium">Indicadores da separação</p>
          <div className="flex gap-1">
            {PERIODS.map((period) => (
              <Button
                key={period}
                size="sm"
                variant={period === days ? "default" : "ghost"}
                onClick={() => setDays(period)}
              >
                {period} dias
              </Button>
            ))}
          </div>
        </div>
        {isLoading && <p className="text-muted-foreground">Carregando…</p>}
        {data?.stores.length === 0 && (
          <p className="text-muted-foreground">
            Nenhum pedido passou pela fila neste período.
          </p>
        )}
        {data?.stores.map((store) => (
          <div key={store.floorPlanId} className="space-y-1 border-t pt-2">
            <p className="font-medium">{store.storeName}</p>
            <dl className="grid grid-cols-3 gap-2 text-center">
              <Indicator label="Separados" value={store.pickedOrders} />
              <Indicator
                label="Até ficar pronto"
                value={
                  store.averageMinutesToReady === null
                    ? "–"
                    : `${store.averageMinutesToReady} min`
                }
              />
              <Indicator label="Com falta" value={store.ordersWithShortage} />
            </dl>
          </div>
        ))}
        {data && data.refunds.length > 0 && (
          <div className="space-y-1 border-t pt-2">
            <p className="font-medium">Valores a devolver por falta</p>
            <ul className="space-y-1">
              {data.refunds.map((refund) => (
                <li key={refund.saleId} className="flex justify-between gap-2">
                  <span>
                    Pedido #{refund.saleNumber} ·{" "}
                    {new Date(refund.receivedAt).toLocaleDateString("pt-BR")}
                  </span>
                  <span className="font-medium">
                    {formatBRL(refund.refundTotal)}
                  </span>
                </li>
              ))}
            </ul>
            <p className="text-muted-foreground text-xs">
              A devolução é feita pela loja, fora do sistema. A lista mostra os{" "}
              {data.refunds.length} pedidos mais recentes com falta.
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function Indicator({
  label,
  value,
}: {
  label: string;
  value: number | string;
}) {
  return (
    <div className="rounded-md bg-muted p-2">
      <dd className="font-semibold text-lg">{value}</dd>
      <dt className="text-muted-foreground text-xs">{label}</dt>
    </div>
  );
}
