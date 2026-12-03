// Pessoas da estação (spec 0142): roupa comum e proporção humana (Quaternius Ultimate Modular Men e Women, CC0). Cada
// modelo diz qual material do tronco é a camisa, para a cor escolhida no estúdio pintar só ela.
export const PEOPLE_MODELS = [
  { key: "man-casual", label: "Camiseta · masc.", shirtMaterials: ["LightBrown"] },
  { key: "man-hoodie", label: "Moletom · masc.", shirtMaterials: ["Purple"] },
  { key: "man-worker", label: "Operário", shirtMaterials: ["LightBrown"] },
  { key: "man-suit", label: "Terno · masc.", shirtMaterials: ["White"] },
  { key: "woman-casual", label: "Camiseta · fem.", shirtMaterials: ["White"] },
  { key: "woman-formal", label: "Social · fem.", shirtMaterials: ["LimeGreen"] },
  { key: "woman-suit", label: "Terno · fem.", shirtMaterials: ["White"] },
  { key: "woman-worker", label: "Operária", shirtMaterials: ["White"] },
] as const;

export type PersonModelKey = (typeof PEOPLE_MODELS)[number]["key"];

export const PERSON_MODEL_KEYS = PEOPLE_MODELS.map((model) => model.key) as [PersonModelKey, ...PersonModelKey[]];

function hashOf(text: string): number {
  let hash = 5381;
  for (const char of text) hash = ((hash << 5) + hash + char.charCodeAt(0)) >>> 0;
  return hash;
}

/**
 * Modelo da pessoa: o escolhido no estúdio ou, para quem ainda não escolheu (visuais salvos antes da spec 0142, leads,
 * atendentes), um fixo tirado das cores do visual: a mesma pessoa sempre aparece igual.
 */
export function personModelOf(look: { model?: PersonModelKey; skin: string; suit: string; hairColor: string }): PersonModelKey {
  return look.model ?? PERSON_MODEL_KEYS[hashOf(`${look.skin}${look.suit}${look.hairColor}`) % PERSON_MODEL_KEYS.length];
}
