// Rótulos das tarefas de armazém (spec wms-p2a).
export const TASK_TYPE_LABELS: Record<string, string> = {
  SEPARACAO: "Separação",
  CONFERENCIA: "Conferência",
  ARMAZENAGEM: "Armazenagem",
  REPOSICAO: "Reposição",
  CARREGAMENTO: "Carregamento",
  MOVIMENTACAO: "Movimentação",
  INVENTARIO: "Inventário",
};

export const TASK_STATUS_LABELS: Record<string, string> = {
  PENDENTE: "Na fila",
  EM_ANDAMENTO: "Em andamento",
  CONCLUIDA: "Concluída",
  CANCELADA: "Cancelada",
};

export const timeOf = (iso: string) =>
  new Date(iso).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });
