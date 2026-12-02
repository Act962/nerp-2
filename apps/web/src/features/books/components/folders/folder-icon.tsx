import { cn } from "@/lib/utils";
import { FolderIcon as LucideFolder } from "lucide-react";
import type { FolderColor } from "../../lib/book-folders";

// Classes literais para o Tailwind enxergar. A chave vem do banco; uma chave
// desconhecida cai no cinza.
export const FOLDER_COLOR_CLASS: Record<FolderColor, string> = {
  gray: "text-muted-foreground",
  blue: "text-blue-500",
  red: "text-red-500",
  amber: "text-amber-500",
  green: "text-emerald-500",
  cyan: "text-cyan-500",
  violet: "text-violet-500",
  pink: "text-pink-500",
};

export const FOLDER_COLOR_LABEL: Record<FolderColor, string> = {
  gray: "Cinza",
  blue: "Azul",
  red: "Vermelho",
  amber: "Amarelo",
  green: "Verde",
  cyan: "Ciano",
  violet: "Roxo",
  pink: "Rosa",
};

function colorClass(color: string | null | undefined) {
  return color && color in FOLDER_COLOR_CLASS
    ? FOLDER_COLOR_CLASS[color as FolderColor]
    : FOLDER_COLOR_CLASS.gray;
}

export function FolderIcon({
  color,
  className,
}: {
  color: string | null | undefined;
  className?: string;
}) {
  return (
    <LucideFolder
      aria-hidden
      className={cn(
        "size-5 shrink-0 fill-current",
        colorClass(color),
        className,
      )}
    />
  );
}
