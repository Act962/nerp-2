"use client";

// Configuração da Loja 3D no catálogo (specs/loja-3d.md, D-5): qual loja (o mapa dela) vira a Loja 3D. "Desligada"
// esconde o botão da vitrine.
import Link from "next/link";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useStores } from "@/features/stores/hooks/use-stores";

const OFF = "__off__";

export function Store3dSetting({
  storeId,
  onChange,
}: {
  storeId: string | null;
  onChange: (storeId: string | null) => void;
}) {
  const { stores, isLoading } = useStores({ pageSize: 100 });
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-1">
        <Label htmlFor="loja-3d">Loja 3D</Label>
        <p className="text-muted-foreground text-xs">
          O cliente entra na loja pelo celular, anda pelos corredores e compra
          direto da prateleira. As gôndolas vêm do mapa da loja (Lojas → Mapa) e
          os produtos, do planograma e do catálogo.
        </p>
      </div>
      <Select
        value={storeId ?? OFF}
        onValueChange={(value) => onChange(value === OFF ? null : value)}
        disabled={isLoading}
      >
        <SelectTrigger id="loja-3d" className="w-full sm:w-80">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={OFF}>Desligada</SelectItem>
          {stores.map((store) => (
            <SelectItem key={store.id} value={store.id}>
              {store.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {storeId && (
        <Link href={`/lojas/${storeId}/mapa`} className="text-xs underline">
          Desenhar as gôndolas no mapa desta loja
        </Link>
      )}
    </div>
  );
}
