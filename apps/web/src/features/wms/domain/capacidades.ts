// O que cada origem de galpão permite fazer (spec wms-p2a). O galpão do próprio NERP faz tudo; o espelho do ERP do
// cliente é só leitura, porque o NERP nunca escreve no ERP do cliente. Conferido no servidor, não só no botão.

export const WMS_SOURCES = ["NERP", "ERP"] as const;
export type WmsSource = (typeof WMS_SOURCES)[number];

export const CAPACIDADES = [
  /** Ruas, porta-paletes, áreas do processo e medidas do galpão. */
  "estrutura",
  /** Endereçar, mover e retirar lote. */
  "enderecar",
  /** Registrar e decidir ocorrência; devolução de cliente. */
  "ocorrencias",
  /** Abrir carga na doca, pedidos, avançar e cancelar. */
  "cargas",
  /** Gerar separação, pegar, ler QR, concluir e conferir. */
  "tarefas",
  /** Encostar e liberar veículo na doca. O espelho do ERP também tem: o pátio é do NERP, nada vai para o ERP. */
  "patio",
  /**
   * Áreas do processo na planta (recebimento, separação, expedição, avarias, vencidos). O espelho também tem: a área é
   * desenho do NERP sobre o galpão, nada vai para o ERP, e a sincronização só mexe nos porta-paletes.
   */
  "areas",
] as const;
export type Capacidade = (typeof CAPACIDADES)[number];

export function capacidadesDaOrigem(source: WmsSource): Capacidade[] {
  return source === "NERP" ? [...CAPACIDADES] : ["patio", "areas"];
}

export const ROTULO_DA_ORIGEM: Record<WmsSource, string> = {
  NERP: "NERP",
  ERP: "ERP",
};
