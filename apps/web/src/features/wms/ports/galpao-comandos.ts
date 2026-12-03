// Porta de comandos do galpão (spec wms-p2a). Só o adapter do próprio NERP implementa; o espelho do ERP do cliente é só
// leitura. A organização e o usuário vêm na construção do adapter, não como parâmetro opcional.

export interface EnderecarInput {
  shelfId: string;
  productId: string;
  quantity: number;
  lot: string | null;
  expiresAt: Date | null;
}

export interface MoverLoteInput {
  lotId: string;
  toShelfId: string | null;
  quantity?: number;
}

export interface RegistrarOcorrenciaInput {
  lotId: string;
  type: "AVARIA" | "VENCIDO" | "BLOQUEIO" | "QUARENTENA";
  origin:
    | "RECEBIMENTO"
    | "ARMAZENAGEM"
    | "SEPARACAO"
    | "TRANSPORTE"
    | "INVENTARIO";
  quantity: number;
  reason: string;
  moveToShelfId?: string | null;
  deliveryLoadId?: string | null;
  /** Tarefa em que o problema foi achado (avaria na separação). */
  taskId?: string | null;
}

export interface RegistrarDevolucaoInput {
  productId: string;
  quantity: number;
  shelfId: string;
  reason: string;
  saleId?: string | null;
  lot?: string | null;
  expiresAt?: Date | null;
}

export interface ConcluirTarefaInput {
  taskId: string;
  doneQuantity: number;
  notes?: string | null;
}

/** Tipos de área que o Órbita pode desenhar (spec wms-planta-pelo-orbita). Porta-palete fica de fora. */
export const TIPOS_DE_AREA_EDITAVEIS = [
  "ENTRANCE",
  "SECTOR",
  "EXIT",
  "DEPOSIT",
  "RESTRICTED_AREA",
  "AISLE",
] as const;
export type TipoDeAreaEditavel = (typeof TIPOS_DE_AREA_EDITAVEIS)[number];

export interface AreaEditavel {
  type: TipoDeAreaEditavel;
  name: string | null;
  geometry: {
    x: number;
    y: number;
    width: number;
    height: number;
    rotation: number;
  };
}

export type MudancaDeArea =
  | { kind: "create"; area: AreaEditavel }
  | {
      kind: "update";
      id: string;
      expectedUpdatedAt: string;
      area: AreaEditavel;
    }
  | { kind: "delete"; id: string; expectedUpdatedAt: string };

export type ResultadoDaArea =
  | {
      status: "ok";
      id: string;
      updatedAt: string;
      /** Vagas de chão refeitas pelo tamanho novo da área. */
      slots?: { before: number; after: number };
    }
  | { status: "conflict" }
  | { status: "refused"; reason: string };

/** Spec wms-p2c: produto fixo de um endereço de picking (`null` libera) e quando repor e até quanto. */
export interface DefinirPickingInput {
  shelfId: string;
  fixedProductId: string | null;
  minQty: number | null;
  maxQty: number | null;
}

export interface MovimentoDePortaPalete {
  rackId: string;
  x: number;
  y: number;
  rotation: number;
}

export interface GalpaoComandos {
  enderecar(input: EnderecarInput): Promise<{ id: string }>;
  moverLote(input: MoverLoteInput): Promise<{ id: string }>;

  registrarOcorrencia(input: RegistrarOcorrenciaInput): Promise<{ id: string }>;
  pedirDescarte(occurrenceId: string): Promise<void>;
  aprovarDescarte(occurrenceId: string, note: string): Promise<void>;
  recuperarOcorrencia(
    occurrenceId: string,
    note: string | null,
    toShelfId: string | null,
  ): Promise<void>;
  cancelarOcorrencia(occurrenceId: string): Promise<void>;
  registrarDevolucao(input: RegistrarDevolucaoInput): Promise<{ id: string }>;

  gerarSeparacao(deliveryLoadId: string): Promise<{
    created: number;
    shortages: { productId: string; quantity: number }[];
  }>;
  pegarTarefa(taskId: string): Promise<void>;
  lerEndereco(
    taskId: string,
    address: string,
  ): Promise<{ isRightAddress: boolean }>;
  concluirTarefa(input: ConcluirTarefaInput): Promise<void>;
  devolverTarefa(taskId: string): Promise<void>;
  cancelarTarefa(taskId: string): Promise<void>;

  salvarAreas(
    floorPlanId: string,
    mudancas: MudancaDeArea[],
  ): Promise<ResultadoDaArea[]>;
  /** Lugar e giro novos de porta-paletes na planta (spec wms-planta-arrastar). Tamanho não muda. */
  moverPortaPaletes(
    floorPlanId: string,
    movimentos: MovimentoDePortaPalete[],
  ): Promise<{ moved: number }>;
  /** Recebimento, Separação, Expedição, Avarias e Vencidos que o galpão ainda não tem (spec wms-areas-padrao). */
  criarAreasQueFaltam(
    floorPlanId: string,
  ): Promise<{ created: string[]; refused: string[] }>;
  /** As mesmas áreas, só com o lugar proposto, para o Órbita mostrar no editor antes de gravar. */
  proporAreasQueFaltam(floorPlanId: string): Promise<AreaEditavel[]>;

  sugerirEnderecos(
    floorPlanId: string,
    productId: string,
    quantity: number,
  ): Promise<
    { shelfId: string; address: string; quantity: number; reason: string }[]
  >;
  definirPicking(input: DefinirPickingInput): Promise<void>;
}
