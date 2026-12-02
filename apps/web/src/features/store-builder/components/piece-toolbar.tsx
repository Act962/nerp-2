"use client";

// Móvel escolhido no editor 3D: o nome em cima dele e os ícones na lateral (prateleiras e produtos, pontas, ajustes,
// girar, duplicar, tirar, fechar). As prateleiras só abrem pelo ícone. No celular, tudo numa barra embaixo.
import {
  Copy,
  Group,
  LayoutGrid,
  Minus,
  PanelsTopLeft,
  Plus,
  RotateCw,
  SlidersHorizontal,
  Trash2,
  Ungroup,
  X,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { modelsOf } from "../domain/catalogo-moveis";
import { PALETTE_ROLES, PIECES, type PieceRole } from "../domain/pecas";
import {
  DEFAULT_BLOCK_COLOR,
  DEFAULT_BLOCK_HEIGHT_M,
  type DraftPiece,
} from "../domain/rascunho";

export interface BuilderCategory {
  id: string;
  name: string;
  productCount: number;
}

export function Stepper({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="text-[11px] text-slate-400">{label}</span>
      <button
        type="button"
        aria-label={`Menos ${label}`}
        disabled={value <= min}
        onClick={() => onChange(value - 1)}
        className="rounded-md bg-white/10 p-1 disabled:opacity-30"
      >
        <Minus className="size-3" />
      </button>
      <span className="w-5 text-center text-xs font-semibold">{value}</span>
      <button
        type="button"
        aria-label={`Mais ${label}`}
        disabled={value >= max}
        onClick={() => onChange(value + 1)}
        className="rounded-md bg-white/10 p-1 disabled:opacity-30"
      >
        <Plus className="size-3" />
      </button>
    </div>
  );
}

function IconButton({
  label,
  onClick,
  children,
  isDanger = false,
  isPrimary = false,
  isActive = false,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
  isDanger?: boolean;
  isPrimary?: boolean;
  isActive?: boolean;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className={cn(
        "flex size-9 items-center justify-center rounded-xl hover:bg-white/10",
        isDanger && "text-red-400",
        isPrimary && "bg-blue-600 hover:bg-blue-500",
        isActive && "bg-white/15",
      )}
    >
      {children}
    </button>
  );
}

/** O nome do móvel, em cima dele: dá para renomear ali mesmo (a entrada não muda de nome). */
export function PieceNameTag({
  piece,
  onChange,
}: {
  piece: DraftPiece;
  onChange: (patch: Partial<DraftPiece>) => void;
}) {
  const isEntrance = piece.role === "ENTRADA";
  return (
    <input
      key={`${piece.draftId}-${piece.name}`}
      defaultValue={piece.name}
      aria-label="Nome do móvel"
      disabled={isEntrance}
      size={Math.max(6, piece.name.length + 1)}
      onBlur={(event) => {
        const name = event.target.value.trim();
        if (name && name !== piece.name) onChange({ name });
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
      }}
      className="dark max-w-[70vw] rounded-full border border-white/10 bg-slate-900/90 px-3 py-1 text-center text-sm font-semibold text-white shadow-lg outline-none backdrop-blur focus:bg-slate-800"
    />
  );
}

/** Medida em metros (comprimento, espessura ou altura do bloco): grava ao sair do campo ou no Enter. */
function MeasureField({
  label,
  value,
  max = 100,
  onChange,
}: {
  label: string;
  value: number;
  max?: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="flex flex-col gap-0.5 text-[11px] text-slate-400">
      {label} (m)
      <input
        key={value}
        type="number"
        inputMode="decimal"
        step={0.05}
        min={0.02}
        max={max}
        defaultValue={Number(value.toFixed(2))}
        onBlur={(event) => {
          const next = Number(event.target.value.replace(",", "."));
          if (
            Number.isFinite(next) &&
            next >= 0.02 &&
            next <= max &&
            next !== value
          )
            onChange(next);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
        }}
        className="h-8 w-full rounded-md border border-white/15 bg-white/5 px-2 text-xs text-white"
      />
    </label>
  );
}

/**
 * Os ícones do móvel, na lateral dele (ou em linha, no celular). "Ajustes" abre o tipo e o modelo dos móveis sem
 * prateleira (caixa); os com prateleira mudam isso na tela de prateleiras e produtos.
 */
export function PieceActions({
  piece,
  isRow = false,
  onChange,
  onChangeRole,
  onDuplicate,
  onDelete,
  onClose,
  onRotate,
  onOpenFocus,
  onAddEndCaps,
  selectedCount,
  onGroup,
  onUngroup,
}: {
  piece: DraftPiece;
  isRow?: boolean;
  onChange: (patch: Partial<DraftPiece>) => void;
  onChangeRole: (role: PieceRole, modelKey: string | null) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onClose: () => void;
  onRotate: () => void;
  onOpenFocus: () => void;
  /** Gôndola dupla: cria as duas pontas como móveis próprios, encostadas nela. */
  onAddEndCaps: () => void;
  /** Quantos móveis estão escolhidos (Shift+clique): com 2 ou mais, dá para agrupar. */
  selectedCount: number;
  onGroup: () => void;
  /** Só quando o móvel está num grupo. */
  onUngroup?: () => void;
}) {
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const spec = PIECES[piece.role];
  const models = modelsOf(piece.role);
  const isEntrance = piece.role === "ENTRADA";
  const hasSettings = !isEntrance && !spec.hasProducts;

  return (
    <div
      className={cn(
        "dark flex gap-2 text-white",
        isRow ? "flex-col-reverse items-center" : "items-start",
      )}
    >
      <div
        className={cn(
          "flex gap-0.5 rounded-2xl border border-white/10 bg-slate-900/95 p-1 shadow-2xl backdrop-blur",
          isRow ? "flex-row" : "flex-col",
        )}
      >
        {spec.hasProducts && (
          <IconButton
            label="Abrir prateleiras e produtos"
            onClick={onOpenFocus}
            isPrimary
          >
            <LayoutGrid className="size-4" />
          </IconButton>
        )}
        {piece.role === "DUPLA" && (
          <IconButton
            label="Adicionar pontas (móveis próprios)"
            onClick={onAddEndCaps}
          >
            <PanelsTopLeft className="size-4" />
          </IconButton>
        )}
        {hasSettings && (
          <IconButton
            label={piece.role === "BLOCO" ? "Medidas e cor" : "Tipo e modelo"}
            onClick={() => setIsSettingsOpen((isOpen) => !isOpen)}
            isActive={isSettingsOpen}
          >
            <SlidersHorizontal className="size-4" />
          </IconButton>
        )}
        {selectedCount > 1 && (
          <IconButton
            label={`Agrupar os ${selectedCount} móveis escolhidos`}
            onClick={onGroup}
            isPrimary
          >
            <Group className="size-4" />
          </IconButton>
        )}
        {onUngroup && selectedCount === 1 && (
          <IconButton label="Desagrupar" onClick={onUngroup}>
            <Ungroup className="size-4" />
          </IconButton>
        )}
        <IconButton label="Girar 90°" onClick={onRotate}>
          <RotateCw className="size-4" />
        </IconButton>
        {!isEntrance && (
          <>
            <IconButton label="Duplicar" onClick={onDuplicate}>
              <Copy className="size-4" />
            </IconButton>
            <IconButton label="Tirar da loja" onClick={onDelete} isDanger>
              <Trash2 className="size-4" />
            </IconButton>
          </>
        )}
        <IconButton label="Fechar" onClick={onClose}>
          <X className="size-4" />
        </IconButton>
      </div>

      {hasSettings && isSettingsOpen && (
        <div className="w-80 max-w-[86vw] space-y-2 rounded-2xl border border-white/10 bg-slate-900/95 p-3 shadow-2xl backdrop-blur">
          <div className="flex flex-col gap-0.5">
            <span className="text-[11px] text-slate-400">O que é</span>
            <Select
              value={piece.role}
              onValueChange={(role) => onChangeRole(role as PieceRole, null)}
            >
              <SelectTrigger className="h-8 w-full border-white/15 bg-white/5 text-xs text-white">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="dark">
                {PALETTE_ROLES.map((role) => (
                  <SelectItem key={role} value={role}>
                    {PIECES[role].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {piece.role === "BLOCO" && (
            <>
              <div className="grid grid-cols-3 gap-1.5">
                <MeasureField
                  label="Comprimento"
                  value={piece.lengthM}
                  onChange={(lengthM) => onChange({ lengthM })}
                />
                <MeasureField
                  label="Espessura"
                  value={piece.depthM}
                  onChange={(depthM) => onChange({ depthM })}
                />
                <MeasureField
                  label="Altura"
                  value={piece.heightM ?? DEFAULT_BLOCK_HEIGHT_M}
                  max={12}
                  onChange={(heightM) => onChange({ heightM })}
                />
              </div>
              <label className="flex items-center gap-2 text-[11px] text-slate-400">
                Cor
                <input
                  type="color"
                  value={piece.color ?? DEFAULT_BLOCK_COLOR}
                  onChange={(event) => onChange({ color: event.target.value })}
                  className="size-6 cursor-pointer rounded border-0 bg-transparent p-0"
                />
              </label>
            </>
          )}
          {models.length > 1 && (
            <div className="flex flex-col gap-0.5">
              <span className="text-[11px] text-slate-400">Modelo</span>
              <Select
                value={piece.modelKey ?? undefined}
                onValueChange={(modelKey) => onChangeRole(piece.role, modelKey)}
              >
                <SelectTrigger className="h-8 w-full border-white/15 bg-white/5 text-xs text-white">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="dark">
                  {models.map((model) => (
                    <SelectItem key={model.key} value={model.key}>
                      {model.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
