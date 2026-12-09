import { cn } from "@/lib/utils";
import Image from "next/image";

/** Logo de terceiro numa caixa de altura fixa, alinhado à esquerda. */
export function Logo({
  src,
  alt,
  largura,
  className,
}: {
  src: string;
  alt: string;
  largura: number;
  className?: string;
}) {
  return (
    <Image
      src={src}
      alt={alt}
      width={largura * 2}
      height={80}
      style={{ width: largura }}
      className={cn("h-8 object-contain object-left", className)}
    />
  );
}

export function IconeRede({
  rede,
  className,
}: {
  rede: "facebook" | "instagram" | "whatsapp" | "meta";
  className?: string;
}) {
  const largura = rede === "meta" ? 54 : 36;
  return (
    <Image
      src={`/portfolio/logos/${rede === "instagram" ? "instagram" : `${rede}-icone`}.webp`}
      alt={rede}
      width={largura * 2}
      height={72}
      style={{ width: largura }}
      className={cn("h-9 object-contain", className)}
    />
  );
}

export function SeloParceiroMeta({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "inline-flex items-center gap-3 rounded-2xl border border-[#0082FB]/40 bg-white px-4 py-3 shadow-[#0082FB]/10 shadow-lg",
        className,
      )}
    >
      <Logo src="/portfolio/logos/meta.webp" alt="Meta" largura={88} />
      <span className="border-zinc-200 border-l pl-3 font-medium text-[#465a69] text-xs leading-tight">
        Business
        <br />
        Partner
      </span>
    </div>
  );
}
