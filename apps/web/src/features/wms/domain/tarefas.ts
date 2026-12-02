// Regras puras das tarefas de armazém (spec wms-p2a): atraso calculado na leitura, sem rotina rodando por trás.

/** Em andamento há mais que isso: atrasada. */
export const ATRASO_EM_ANDAMENTO_MIN = 30;
/** Pendente com a carga já na doca há mais que isso: atrasada. */
export const ATRASO_NA_FILA_COM_CARGA_MIN = 60;

export const TIPOS_DE_TAREFA_ABERTA = ["PENDENTE", "EM_ANDAMENTO"] as const;

export function tarefaEstaAtrasada(
  tarefa: {
    status: string;
    startedAt: Date | null;
    loadArrivedAt: Date | null;
  },
  agora: Date,
) {
  const minutosDesde = (data: Date) =>
    (agora.getTime() - data.getTime()) / 60_000;
  if (tarefa.status === "EM_ANDAMENTO" && tarefa.startedAt)
    return minutosDesde(tarefa.startedAt) > ATRASO_EM_ANDAMENTO_MIN;
  if (tarefa.status === "PENDENTE" && tarefa.loadArrivedAt)
    return minutosDesde(tarefa.loadArrivedAt) > ATRASO_NA_FILA_COM_CARGA_MIN;
  return false;
}

export function primeiroNome(nome: string | null | undefined) {
  return nome?.trim().split(/\s+/)[0] ?? null;
}
