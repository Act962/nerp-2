"use client";

// Produto na Loja 3D da equipe (specs/loja-3d-equipe.md, RF-3 e RF-4): os dados do produto na loja, adicionar foto,
// histórico de movimentações, "Movimentar produto" (a "Nova movimentação" do estoque, com o produto já escolhido) e o
// pedido de reposição com quantidade e preço sugerido.
import {
  ArrowLeftRight,
  Camera,
  History,
  ImagePlus,
  PackagePlus,
  X,
} from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { useCan } from "@/features/members/hooks/use-can";
import { CreateStockMovimentModal } from "@/components/modals/stock/create-stock-moviment-modal";
import { enviarImagem } from "@/features/catalogo/lib/enviar-imagem";
import type { LojaProduto } from "../domain/loja-v1";
import {
  useProductMovements,
  useRequestRestock,
  useSetProductImages,
} from "../hooks/use-store-3d-staff";

const formatPrice = (value: number) =>
  value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const PHOTO_TYPES = ["image/png", "image/jpeg", "image/webp"];

function Field({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] text-slate-500">{label}</p>
      <p className="truncate text-sm font-medium">{value || "—"}</p>
    </div>
  );
}

export function StaffProductSheet({
  storeId,
  product,
  onClose,
}: {
  storeId: string;
  product: LojaProduto;
  onClose: () => void;
}) {
  const staff = product.staff;
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isRestockOpen, setIsRestockOpen] = useState(false);
  const [quantity, setQuantity] = useState("");
  const [suggestedPrice, setSuggestedPrice] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const photo = photoPreview ?? product.imageUrl;
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const movements = useProductMovements(product.id, isHistoryOpen);
  const requestRestock = useRequestRestock();
  const setImages = useSetProductImages();
  const { can } = useCan();
  const canChangePhoto = can("produtos", "produto-trocar-foto");
  const status = product.isSoldOut
    ? { text: "Ruptura", tone: "bg-red-100 text-red-700" }
    : staff?.isNearRupture
      ? { text: "Perto da ruptura", tone: "bg-amber-100 text-amber-700" }
      : { text: "Em dia", tone: "bg-emerald-100 text-emerald-700" };

  const uploadPhoto = async (file: File) => {
    if (!PHOTO_TYPES.includes(file.type)) {
      toast.error("Use uma foto PNG, JPG ou WebP.");
      return;
    }
    setIsUploading(true);
    try {
      const key = await enviarImagem(file);
      // A foto nova vira a principal: é ela que aparece na gôndola e no catálogo.
      await setImages.mutateAsync({
        productId: product.id,
        keys: [key],
        mode: "append",
        setAsThumbnail: true,
      });
      setPhotoPreview(URL.createObjectURL(file));
      toast.success(
        product.imageUrl
          ? "Foto do produto trocada"
          : "Foto adicionada ao produto",
      );
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Não foi possível enviar a foto.",
      );
    } finally {
      setIsUploading(false);
    }
  };

  const submitRestock = () => {
    const amount = Number(quantity.replace(",", "."));
    const price = suggestedPrice.trim()
      ? Number(suggestedPrice.replace(",", "."))
      : null;
    if (!(amount > 0)) {
      toast.error("Informe a quantidade.");
      return;
    }
    if (price !== null && !(price > 0)) {
      toast.error("Preço sugerido inválido.");
      return;
    }
    requestRestock.mutate(
      {
        storeId,
        productId: product.id,
        quantity: amount,
        suggestedPrice: price,
        location: staff?.location ?? null,
      },
      {
        onSuccess: () => {
          toast.success("Reposição pedida: a tarefa está nas Tarefas do WMS.");
          setIsRestockOpen(false);
          setQuantity("");
          setSuggestedPrice("");
        },
        onError: (error) => toast.error(error.message),
      },
    );
  };

  return (
    <div
      className="fixed inset-x-0 bottom-0 z-30 max-h-[80dvh] overflow-y-auto p-3 sm:inset-auto sm:right-4 sm:bottom-4 sm:w-[26rem]"
      role="dialog"
      aria-label={product.name}
    >
      <div className="rounded-2xl bg-white p-4 text-slate-900 shadow-2xl">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="font-semibold leading-tight">{product.name}</p>
            <span
              className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${status.tone}`}
            >
              {status.text}
            </span>
          </div>
          <button
            type="button"
            aria-label="Fechar"
            onClick={onClose}
            className="-mt-1 -mr-1 rounded-full p-1.5 hover:bg-slate-100"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="mt-3 flex items-center gap-3 rounded-xl bg-slate-50 p-2">
          <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white">
            {photo ? (
              // biome-ignore lint/performance/noImgElement: foto do produto (chave do storage ou prévia local)
              <img
                src={photo}
                alt={product.name}
                className="size-full object-contain"
              />
            ) : (
              <span className="px-1 text-center text-[11px] text-slate-400">
                Sem foto
              </span>
            )}
          </div>
          <div className={canChangePhoto ? "grid flex-1 gap-1.5" : "hidden"}>
            <button
              type="button"
              disabled={isUploading}
              onClick={() => cameraInput.current?.click()}
              className="flex items-center justify-center gap-2 rounded-lg bg-slate-900 py-2 text-sm font-semibold text-white disabled:opacity-60"
            >
              <Camera className="size-4" />
              {isUploading ? "Enviando…" : photo ? "Trocar foto" : "Tirar foto"}
            </button>
            <button
              type="button"
              disabled={isUploading}
              onClick={() => fileInput.current?.click()}
              className="flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white py-2 text-sm font-semibold disabled:opacity-60"
            >
              <ImagePlus className="size-4" /> Da galeria
            </button>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2">
          <Field
            label="Preço"
            value={product.price !== null ? formatPrice(product.price) : null}
          />
          <Field label="Unidade" value={product.unit} />
          <Field label="Código de barras" value={staff?.barcode ?? null} />
          <Field label="SKU" value={staff?.sku ?? null} />
          <Field
            label="Estoque da loja"
            value={staff ? String(staff.stock) : null}
          />
          <Field label="Mínimo" value={staff ? String(staff.minStock) : null} />
          <Field
            label="Validade"
            value={
              product.expiresAt
                ? new Date(product.expiresAt).toLocaleDateString("pt-BR")
                : null
            }
          />
          <Field label="Localização" value={staff?.location ?? null} />
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setIsHistoryOpen(!isHistoryOpen)}
            className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 py-2.5 text-sm font-semibold"
          >
            <History className="size-4" /> Histórico
          </button>
          <CreateStockMovimentModal
            product={{ id: product.id, name: product.name }}
            trigger={
              <button
                type="button"
                className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 py-2.5 text-sm font-semibold"
              >
                <ArrowLeftRight className="size-4" /> Movimentar produto
              </button>
            }
          />
          {can("estoque-repor") && (
            <button
              type="button"
              onClick={() => setIsRestockOpen(!isRestockOpen)}
              className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2.5 text-sm font-semibold text-white"
            >
              <PackagePlus className="size-4" /> Solicitar reposição
            </button>
          )}
        </div>
        <input
          ref={fileInput}
          type="file"
          accept={PHOTO_TYPES.join(",")}
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void uploadPhoto(file);
          }}
        />
        {/* No celular, abre direto a câmera traseira (o repositor fotografa o produto na prateleira). */}
        <input
          ref={cameraInput}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void uploadPhoto(file);
          }}
        />

        {isRestockOpen && (
          <div className="mt-3 rounded-xl bg-slate-50 p-3">
            <p className="text-sm font-semibold">Pedido de reposição</p>
            <p className="text-xs text-slate-500">
              Vira uma tarefa de reposição no WMS. O preço é só sugestão para o
              gerente: nada muda sozinho.
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <label className="text-xs text-slate-600">
                Quantidade
                <input
                  inputMode="decimal"
                  value={quantity}
                  onChange={(event) => setQuantity(event.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </label>
              <label className="text-xs text-slate-600">
                Preço sugerido (opcional)
                <input
                  inputMode="decimal"
                  value={suggestedPrice}
                  onChange={(event) => setSuggestedPrice(event.target.value)}
                  placeholder={
                    product.price !== null ? String(product.price) : ""
                  }
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </label>
            </div>
            <button
              type="button"
              disabled={requestRestock.isPending}
              onClick={submitRestock}
              className="mt-2 w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
            >
              {requestRestock.isPending ? "Enviando…" : "Pedir reposição"}
            </button>
          </div>
        )}

        {isHistoryOpen && (
          <div className="mt-3 rounded-xl bg-slate-50 p-3">
            <p className="text-sm font-semibold">Últimas movimentações</p>
            {movements.isLoading ? (
              <p className="mt-1 text-xs text-slate-500">Carregando…</p>
            ) : (movements.data?.moviments ?? []).length === 0 ? (
              <p className="mt-1 text-xs text-slate-500">
                Nenhuma movimentação.
              </p>
            ) : (
              <ul className="mt-1 divide-y text-xs">
                {movements.data?.moviments.map((movement) => (
                  <li
                    key={movement.id}
                    className="flex justify-between gap-2 py-1.5"
                  >
                    <span>
                      {new Date(movement.createdAt).toLocaleDateString("pt-BR")}{" "}
                      · {movement.type} · {movement.user.name}
                    </span>
                    <span className="shrink-0 font-semibold">
                      {movement.previousStock} → {movement.newStock}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
