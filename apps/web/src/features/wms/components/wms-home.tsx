"use client";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { ListChecks, Plus, Truck, Warehouse } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useWarehouses } from "../hooks/use-wms";
import { WarehouseFormDialog } from "./warehouse-form-dialog";

export function WmsHome() {
  const { data, isLoading } = useWarehouses();
  const [isCreating, setIsCreating] = useState(false);
  const router = useRouter();
  const warehouses = data?.warehouses ?? [];

  return (
    <div className="space-y-4">
      <div className="flex justify-end gap-2">
        <Button variant="outline" asChild>
          <Link href="/wms/tarefas">
            <ListChecks /> Minhas tarefas
          </Link>
        </Button>
        <Button variant="outline" asChild>
          <Link href="/wms/frota">
            <Truck /> Frota
          </Link>
        </Button>
        <Button onClick={() => setIsCreating(true)}>
          <Plus /> Novo galpão
        </Button>
      </div>
      {isLoading && <Spinner />}
      {!isLoading && warehouses.length === 0 && (
        <p className="text-muted-foreground">
          Nenhum galpão ainda. Cadastre o primeiro com as medidas reais do seu
          CD.
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {warehouses.map((warehouse) => (
          <Link key={warehouse.id} href={`/wms/${warehouse.id}`}>
            <Card className="hover:border-primary transition-colors">
              <CardHeader className="flex flex-row items-center gap-3">
                <Warehouse className="text-primary" />
                <CardTitle>{warehouse.name}</CardTitle>
              </CardHeader>
              <CardContent className="text-muted-foreground text-sm">
                <p>{warehouse.storeName}</p>
                <p>
                  {warehouse.widthM} × {warehouse.lengthM} m · pé-direito{" "}
                  {warehouse.ceilingHeightM ?? "?"} m
                </p>
                <p>
                  {warehouse.streetCount}{" "}
                  {warehouse.streetCount === 1 ? "rua" : "ruas"}
                  {warehouse.branchCode
                    ? ` · filial ${warehouse.branchCode}`
                    : ""}
                </p>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
      {isCreating && (
        <WarehouseFormDialog
          open
          onOpenChange={setIsCreating}
          onSaved={(id) => router.push(`/wms/${id}`)}
        />
      )}
    </div>
  );
}
