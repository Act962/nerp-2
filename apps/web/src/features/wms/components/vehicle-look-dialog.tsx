"use client";

// Visual do baú no galpão 3D do Station (specs/station-galpao.md, seção 7): cor e logo de cada veículo.
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { enviarImagem } from "@/features/catalogo/lib/enviar-imagem";
import { ImagePlus, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { useSaveVehicleLook } from "../hooks/use-wms";

const DEFAULT_BODY_COLOR = "#eef0f4";
const DEFAULT_CAB_COLOR = "#d9d9d9";
// PNG para a logo ter fundo transparente no baú.
const LOGO_TYPES = ["image/png"];
const LOGO_MAX_BYTES = 3 * 1024 * 1024;

export interface VehicleLookTarget {
  id: string;
  plate: string;
  bodyColor: string | null;
  bodyLogoKey: string | null;
  cabColor: string | null;
}

const logoPreviewUrl = (key: string) =>
  `/api/s3/image?key=${encodeURIComponent(key)}`;

export function VehicleLookDialog({
  vehicle,
  onClose,
}: {
  vehicle: VehicleLookTarget;
  onClose: () => void;
}) {
  const [bodyColor, setBodyColor] = useState<string | null>(vehicle.bodyColor);
  const [bodyLogoKey, setBodyLogoKey] = useState<string | null>(
    vehicle.bodyLogoKey,
  );
  const [cabColor, setCabColor] = useState<string | null>(vehicle.cabColor);
  const [isUploading, setIsUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const save = useSaveVehicleLook();

  const uploadLogo = async (file: File) => {
    if (!LOGO_TYPES.includes(file.type)) {
      toast.error("Envie a logo em PNG.");
      return;
    }
    if (file.size > LOGO_MAX_BYTES) {
      toast.error("A logo pode ter até 3 MB.");
      return;
    }
    setIsUploading(true);
    try {
      setBodyLogoKey(await enviarImagem(file));
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Falha ao enviar a logo.",
      );
    } finally {
      setIsUploading(false);
    }
  };

  const submit = () =>
    save.mutate(
      { id: vehicle.id, bodyColor, bodyLogoKey, cabColor },
      {
        onSuccess: () => {
          toast.success("Visual do caminhão salvo");
          onClose();
        },
        onError: (error) => toast.error(error.message),
      },
    );

  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Visual no 3D · {vehicle.plate}</DialogTitle>
          <DialogDescription>
            Cor da cabine, cor do baú e logo nas laterais, como o caminhão
            aparece no galpão do Station.
          </DialogDescription>
        </DialogHeader>

        <div className="flex h-28 items-end gap-1">
          <div
            className="flex h-full flex-1 items-center justify-center overflow-hidden rounded-md border"
            style={{ backgroundColor: bodyColor ?? DEFAULT_BODY_COLOR }}
          >
            {bodyLogoKey ? (
              // biome-ignore lint/performance/noImgElement: prévia da logo enviada, servida pela rota do bucket
              <img
                src={logoPreviewUrl(bodyLogoKey)}
                alt="Logo do baú"
                className="max-h-20 max-w-[70%] object-contain"
              />
            ) : (
              <span className="text-muted-foreground text-xs">Sem logo</span>
            )}
          </div>
          <div
            aria-label="Cabine"
            className="h-3/4 w-16 rounded-md rounded-tr-3xl border"
            style={{ backgroundColor: cabColor ?? DEFAULT_CAB_COLOR }}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-2">
            <Label htmlFor="vehicle-cab-color">Cor da cabine</Label>
            <div className="flex items-center gap-2">
              <Input
                id="vehicle-cab-color"
                type="color"
                className="h-9 w-14 p-1"
                value={cabColor ?? DEFAULT_CAB_COLOR}
                onChange={(event) => setCabColor(event.target.value)}
              />
              {cabColor && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setCabColor(null)}
                >
                  Cor original
                </Button>
              )}
            </div>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="vehicle-body-color">Cor do baú</Label>
            <div className="flex items-center gap-2">
              <Input
                id="vehicle-body-color"
                type="color"
                className="h-9 w-14 p-1"
                value={bodyColor ?? DEFAULT_BODY_COLOR}
                onChange={(event) => setBodyColor(event.target.value)}
              />
              {bodyColor && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setBodyColor(null)}
                >
                  Branco padrão
                </Button>
              )}
            </div>
          </div>
          <div className="col-span-2 grid gap-2">
            <Label>Logo do baú (PNG)</Label>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={isUploading}
                onClick={() => fileInput.current?.click()}
              >
                <ImagePlus />{" "}
                {isUploading
                  ? "Enviando..."
                  : bodyLogoKey
                    ? "Trocar"
                    : "Enviar"}
              </Button>
              {bodyLogoKey && (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Tirar a logo"
                  onClick={() => setBodyLogoKey(null)}
                >
                  <Trash2 />
                </Button>
              )}
            </div>
            <input
              ref={fileInput}
              type="file"
              accept={LOGO_TYPES.join(",")}
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void uploadLogo(file);
              }}
            />
          </div>
        </div>
        <p className="text-muted-foreground text-xs">
          Logo em PNG com fundo transparente fica melhor no baú. Até 3 MB.
        </p>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={submit} disabled={save.isPending || isUploading}>
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
