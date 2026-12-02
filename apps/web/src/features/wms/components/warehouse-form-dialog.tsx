"use client";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useState } from "react";
import { toast } from "sonner";
import { useSaveWarehouse, useWmsStores } from "../hooks/use-wms";
import {
  DEFAULT_ADDRESS_MASK,
  formatAddress,
  isValidAddressMask,
} from "../lib/address";

export interface WarehouseFormValues {
  id?: string;
  storeId: string;
  name: string;
  widthM: number;
  lengthM: number;
  ceilingHeightM: number;
  branchCode: string | null;
  addressMask: string;
  /** Spec wms-p2c: variável (qualquer vaga) ou misto (picking fixo até o nível N, pulmão acima). */
  addressingMode: "VARIAVEL" | "MISTO";
  pickingMaxLevel: number;
  /** Só na criação: WMS do próprio NERP ou espelho do WMS do ERP (spec wms-espelho-swms). */
  source?: "NERP" | "ERP";
}

const EMPTY_WAREHOUSE: WarehouseFormValues = {
  storeId: "",
  name: "",
  widthM: 40,
  lengthM: 60,
  ceilingHeightM: 10,
  branchCode: null,
  addressMask: DEFAULT_ADDRESS_MASK,
  addressingMode: "VARIAVEL",
  pickingMaxLevel: 1,
  source: "NERP",
};

// Cada galpão tem as próprias medidas: largura, comprimento, pé-direito, filial e o jeito de escrever o endereço.
export function WarehouseFormDialog({
  open,
  onOpenChange,
  initial,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initial?: WarehouseFormValues;
  onSaved?: (id: string) => void;
}) {
  const [values, setValues] = useState<WarehouseFormValues>(
    initial ?? EMPTY_WAREHOUSE,
  );
  const stores = useWmsStores("");
  const save = useSaveWarehouse();
  const isMaskValid = isValidAddressMask(values.addressMask);
  const set = <Key extends keyof WarehouseFormValues>(
    key: Key,
    value: WarehouseFormValues[Key],
  ) => setValues((current) => ({ ...current, [key]: value }));

  const submit = () =>
    save.mutate(
      { ...values, branchCode: values.branchCode?.trim() || null },
      {
        onSuccess: ({ id }) => {
          toast.success(values.id ? "Galpão atualizado" : "Galpão criado");
          onOpenChange(false);
          onSaved?.(id);
        },
        onError: (error) => toast.error(error.message),
      },
    );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {values.id ? "Editar galpão" : "Novo galpão"}
          </DialogTitle>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="grid gap-2">
            <Label>Unidade (loja ou CD da empresa)</Label>
            <Select
              value={values.storeId}
              onValueChange={(storeId) => set("storeId", storeId)}
            >
              <SelectTrigger>
                <SelectValue placeholder="Escolha onde fica o galpão" />
              </SelectTrigger>
              <SelectContent>
                {(stores.data?.stores ?? []).map((store) => (
                  <SelectItem key={store.id} value={store.id}>
                    {store.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-muted-foreground text-xs">
              Não achou? Cadastre o CD em Lojas primeiro.
            </p>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="warehouse-name">Nome</Label>
            <Input
              id="warehouse-name"
              value={values.name}
              onChange={(event) => set("name", event.target.value)}
              placeholder="Ex.: CD Teresina"
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <NumberField
              label="Largura (m)"
              value={values.widthM}
              onChange={(widthM) => set("widthM", widthM)}
            />
            <NumberField
              label="Comprimento (m)"
              value={values.lengthM}
              onChange={(lengthM) => set("lengthM", lengthM)}
            />
            <NumberField
              label="Pé-direito (m)"
              value={values.ceilingHeightM}
              onChange={(ceilingHeightM) =>
                set("ceilingHeightM", ceilingHeightM)
              }
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-2">
              <Label htmlFor="warehouse-branch">Filial do ERP</Label>
              <Input
                id="warehouse-branch"
                value={values.branchCode ?? ""}
                onChange={(event) => set("branchCode", event.target.value)}
                placeholder="Ex.: 1"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="warehouse-mask">Máscara do endereço</Label>
              <Input
                id="warehouse-mask"
                value={values.addressMask}
                onChange={(event) =>
                  set("addressMask", event.target.value.toUpperCase())
                }
                aria-invalid={!isMaskValid}
              />
            </div>
          </div>
          {!values.id && (
            <div className="grid gap-2">
              <Label htmlFor="warehouse-source">Origem</Label>
              <select
                id="warehouse-source"
                className="border-input h-9 rounded-md border bg-transparent px-3 text-sm"
                value={values.source ?? "NERP"}
                onChange={(event) =>
                  set("source", event.target.value as "NERP" | "ERP")
                }
              >
                <option value="NERP">
                  WMS do NERP (o galpão é gerido aqui)
                </option>
                <option value="ERP">
                  Espelho do WMS do ERP (só leitura, vem pelo mapeamento)
                </option>
              </select>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-2">
              <Label htmlFor="warehouse-mode">Endereçamento</Label>
              <select
                id="warehouse-mode"
                className="border-input h-9 rounded-md border bg-transparent px-3 text-sm"
                value={values.addressingMode}
                onChange={(event) =>
                  set(
                    "addressingMode",
                    event.target.value as WarehouseFormValues["addressingMode"],
                  )
                }
              >
                <option value="VARIAVEL">Variável (qualquer vaga livre)</option>
                <option value="MISTO">Misto (picking fixo + pulmão)</option>
              </select>
            </div>
            {values.addressingMode === "MISTO" && (
              <div className="grid gap-2">
                <Label htmlFor="warehouse-picking">Picking até o nível</Label>
                <Input
                  id="warehouse-picking"
                  type="number"
                  min={1}
                  max={10}
                  value={values.pickingMaxLevel}
                  onChange={(event) =>
                    set("pickingMaxLevel", Number(event.target.value) || 1)
                  }
                />
              </div>
            )}
          </div>
          {values.addressingMode === "MISTO" && (
            <p className="text-muted-foreground text-xs">
              Níveis 1 a {values.pickingMaxLevel}: picking, com um produto fixo
              por endereço. Acima: pulmão, para guardar e repor o picking.
            </p>
          )}
          <p className="text-muted-foreground text-xs">
            {isMaskValid
              ? `Exemplo: ${formatAddress(values.addressMask, { street: "01", building: 3, level: 2, position: 1 })}`
              : "Use RUA, PREDIO, NIVEL e APTO, uma vez cada, separados por hífen ou ponto. NIVEL0 no lugar de NIVEL conta o chão como nível 0."}
          </p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            onClick={submit}
            disabled={
              !values.storeId ||
              !values.name.trim() ||
              !isMaskValid ||
              save.isPending
            }
          >
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function NumberField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <div className="grid gap-2">
      <Label>{label}</Label>
      <Input
        type="number"
        min={0}
        step="0.1"
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </div>
  );
}
