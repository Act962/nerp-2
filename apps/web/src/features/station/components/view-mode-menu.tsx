"use client";

// Botão do olho: escolhe a câmera da estação (vista de cima, 1ª pessoa ou 3ª pessoa). A tecla V passa de uma para outra.
import { Eye } from "lucide-react";
import { useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { StationViewMode } from "../engine/station-engine";

const VIEW_MODES: { mode: StationViewMode; label: string; detail: string }[] = [
  { mode: "top", label: "Vista de cima", detail: "A estação inteira, de cima" },
  { mode: "avatar", label: "1ª pessoa", detail: "Pelos olhos do seu avatar" },
  { mode: "behind", label: "3ª pessoa", detail: "Atrás do seu avatar" },
];

export const NEXT_VIEW_MODE: Record<StationViewMode, StationViewMode> = { top: "avatar", avatar: "behind", behind: "top" };

export function ViewModeMenu({ viewMode, onChange }: { viewMode: StationViewMode; onChange: (viewMode: StationViewMode) => void }) {
  const [isOpen, setIsOpen] = useState(false);
  const current = VIEW_MODES.find((option) => option.mode === viewMode) ?? VIEW_MODES[0];
  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>
        <button type="button" className="sg-icon-btn" aria-label={`Câmera: ${current.label} (V)`} title={`Câmera: ${current.label} (V)`} aria-pressed={viewMode !== "top"}>
          <Eye />
        </button>
      </PopoverTrigger>
      {/* Cores escuras próprias: o balão vai para fora da estação (portal), onde o tema do NERP é claro. */}
      <PopoverContent side="left" align="center" className="w-56 border-white/15 bg-zinc-950/95 p-1.5 text-white backdrop-blur">
        <div role="radiogroup" aria-label="Câmera" className="grid gap-1">
          {VIEW_MODES.map((option) => (
            <button
              key={option.mode}
              type="button"
              role="radio"
              aria-checked={option.mode === viewMode}
              onClick={() => {
                onChange(option.mode);
                setIsOpen(false);
              }}
              className={cn("rounded-md px-3 py-2 text-left transition-colors", option.mode === viewMode ? "bg-primary text-primary-foreground" : "hover:bg-white/10")}
            >
              <span className="block text-sm font-semibold">{option.label}</span>
              <span className={cn("block text-[11px]", option.mode === viewMode ? "text-primary-foreground/80" : "text-white/60")}>{option.detail}</span>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
