"use client";

import { useState } from "react";
import { Smile } from "lucide-react";
import { EMOTES, type EmoteKey } from "../lib/emotes";

/** Botão de emotes do topo: os colegas veem ao vivo (mensagem `emote`). Teclas 1 a 4 fazem o mesmo. */
export function EmoteMenu({ showKeys, onEmote }: { showKeys: boolean; onEmote: (key: EmoteKey) => void }) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <div className="relative">
      <button type="button" className="sg-icon-btn" aria-label="Emotes" aria-expanded={isOpen} aria-pressed={isOpen} onClick={() => setIsOpen(!isOpen)}>
        <Smile />
      </button>
      {isOpen && (
        <div className="sg-panel absolute right-0 top-14 z-20 w-44 space-y-1 p-2" role="menu">
          {EMOTES.map((emote, index) => (
            <button
              key={emote.key}
              type="button"
              role="menuitem"
              onClick={() => {
                onEmote(emote.key);
                setIsOpen(false);
              }}
              className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm transition hover:bg-white/10"
            >
              {emote.label}
              {showKeys && <kbd className="rounded bg-white/15 px-1.5 text-xs">{index + 1}</kbd>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
