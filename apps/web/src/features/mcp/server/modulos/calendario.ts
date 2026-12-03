import "server-only";
import { call, ORPCError } from "@orpc/server";
import dayjs from "dayjs";
import { z } from "zod";
import type {
  EVENT_STATUSES,
  EVENT_TYPES,
  eventInputSchema,
} from "@/app/router/calendar/_schemas";
import { getChecklistProgress } from "@/app/router/calendar/checklist-progress";
import { createCalendarEvent } from "@/app/router/calendar/create";
import { getCalendarFilterOptions } from "@/app/router/calendar/filter-options";
import { getCalendarEvent } from "@/app/router/calendar/get";
import { listCalendar } from "@/app/router/calendar/list";
import { moveCalendarEvent } from "@/app/router/calendar/move";
import { createCalendarNote } from "@/app/router/calendar/notes";
import { setCalendarChecklist } from "@/app/router/calendar/set-checklist";
import { toggleChecklistItem } from "@/app/router/calendar/toggle-checklist-item";
import { updateCalendarEvent } from "@/app/router/calendar/update";
import {
  buildCommemorativeIndex,
  KIND_LABEL,
} from "@/features/calendario/lib/commemorative";
import type { AgenteAutenticado } from "../autenticar";
import {
  DIA,
  HORA,
  hojeNoFuso,
  instanteNoFuso,
  noFuso,
} from "./compartilhadas";
import {
  contextoDoAgente,
  ferramenta,
  linkDoNerp,
  type ModuloDoMcp,
} from "./ferramenta";

// Módulo "Calendário de Ações": as ações de trade (PDV, campanha, visita,
// treinamento, reunião, lançamento) com lojas, indústrias, promotores
// escalados e checklist de execução, mais os feriados e datas comemorativas.
// Criar, editar, remarcar, cancelar; excluir fica na tela — cancelar guarda o
// histórico do que foi planejado.

const TIPO = {
  acao_pdv: "ACAO_PDV",
  campanha: "CAMPANHA",
  visita: "VISITA",
  treinamento: "TREINAMENTO",
  reuniao: "REUNIAO",
  lancamento: "LANCAMENTO",
  outro: "OUTRO",
} as const satisfies Record<string, (typeof EVENT_TYPES)[number]>;

const STATUS = {
  planejado: "PLANEJADO",
  em_andamento: "EM_ANDAMENTO",
  concluido: "CONCLUIDO",
  cancelado: "CANCELADO",
} as const satisfies Record<string, (typeof EVENT_STATUSES)[number]>;

function chaveDe<T extends Record<string, string>>(
  mapa: T,
  valor: string,
): keyof T | string {
  return (
    (Object.keys(mapa) as (keyof T)[]).find((k) => mapa[k] === valor) ?? valor
  );
}

const TIPOS = Object.keys(TIPO) as [
  keyof typeof TIPO,
  ...(keyof typeof TIPO)[],
];
const STATUSES = Object.keys(STATUS) as [
  keyof typeof STATUS,
  ...(keyof typeof STATUS)[],
];

const idDaAcao = z
  .string()
  .min(1)
  .describe("Id da ação (veja agenda_do_periodo).");

/** Dia/hora de Fortaleza do início e do fim, como a pessoa lê. */
function quando(inicio: string, fim: string, diaInteiro: boolean) {
  const de = noFuso(inicio);
  const ate = noFuso(fim);
  return diaInteiro
    ? { de: de.dia, ate: ate.dia, diaInteiro: true }
    : {
        de: `${de.dia} ${de.hora}`,
        ate: `${ate.dia} ${ate.hora}`,
        diaInteiro: false,
      };
}

/** Feriados e datas comemorativas dos dias, nacionais e das UFs da empresa. */
function datasComemorativas(de: string, ate: string, ufs: string[]) {
  const dias = [];
  for (
    let dia = dayjs(de);
    !dia.isAfter(dayjs(ate)) && dias.length < 400;
    dia = dia.add(1, "day")
  ) {
    dias.push(dia);
  }
  const indice = buildCommemorativeIndex(dias, ufs);
  return [...indice.entries()].flatMap(([dia, datas]) =>
    datas.map((data) => ({
      dia,
      nome: data.title,
      tipo: KIND_LABEL[data.kind],
      ...(data.uf ? { uf: data.uf } : {}),
      paraOPdv: data.impact,
      dicas: data.tips,
    })),
  );
}

const agendaDoPeriodo = ferramenta({
  nome: "agenda_do_periodo",
  titulo: "Agenda do período",
  descricao:
    "O que acontece num período (padrão: os próximos 7 dias): as ações de trade com tipo, status, lojas, indústrias, promotores escalados e o seu progresso no checklist; as suas anotações; e os feriados e datas comemorativas (com o que significam para o PDV e dicas). Filtre por tipo, status, loja, indústria ou texto do título. Quem não gerencia o calendário vê só as ações da empresa toda, as dele e as das lojas/indústrias que atende.",
  tipo: "leitura",
  entrada: {
    de: DIA.optional().describe("Primeiro dia (AAAA-MM-DD). Padrão: hoje."),
    ate: DIA.optional().describe("Último dia. Padrão: 6 dias depois de `de`."),
    tipos: z.array(z.enum(TIPOS)).optional(),
    status: z.array(z.enum(STATUSES)).optional(),
    lojaIds: z.array(z.string()).optional(),
    industriaIds: z.array(z.string()).optional(),
    busca: z.string().optional(),
    datasComemorativas: z.boolean().default(true),
  },
  executar: async (entrada, agente) => {
    const de = entrada.de ?? hojeNoFuso();
    const ate = entrada.ate ?? dayjs(de).add(6, "day").format("YYYY-MM-DD");
    // Período invertido voltaria vazio, e o agente leria "não há nada".
    if (ate < de) {
      throw new ORPCError("BAD_REQUEST", {
        message: `O período termina (${ate}) antes de começar (${de}). Informe \`de\` e \`ate\` na ordem certa.`,
      });
    }
    const contexto = { context: contextoDoAgente(agente) };
    const [agenda, opcoes] = await Promise.all([
      call(
        listCalendar,
        {
          from: instanteNoFuso(de, "00:00"),
          to: instanteNoFuso(ate, "23:59:59.999"),
          types: entrada.tipos?.map((tipo) => TIPO[tipo]),
          statuses: entrada.status?.map((status) => STATUS[status]),
          storeIds: entrada.lojaIds,
          supplierIds: entrada.industriaIds,
          search: entrada.busca,
        },
        contexto,
      ),
      entrada.datasComemorativas
        ? call(getCalendarFilterOptions, {}, contexto)
        : null,
    ]);
    return {
      periodo: { de, ate },
      podeGerenciar: agenda.canManage,
      acoes: agenda.events.map((acao) => ({
        id: acao.id,
        titulo: acao.title,
        tipo: chaveDe(TIPO, acao.type),
        status: chaveDe(STATUS, acao.status),
        ...quando(acao.startsAt, acao.endsAt, acao.isAllDay),
        local: acao.location,
        lojas: acao.storeCount,
        industrias: acao.supplierCount,
        promotores: acao.assigneeCount,
        checklist: acao.checklistCount
          ? { itens: acao.checklistCount, feitosPorVoce: acao.myDoneCount }
          : null,
      })),
      anotacoes: agenda.notes.map((nota) => ({
        id: nota.id,
        titulo: nota.title,
        texto: nota.content,
        ...quando(nota.startsAt, nota.endsAt, nota.isAllDay),
        tarefas: nota.tasks.map((tarefa) => ({
          titulo: tarefa.title,
          feita: tarefa.isDone,
        })),
      })),
      datasComemorativas: opcoes ? datasComemorativas(de, ate, opcoes.ufs) : [],
      calendario: linkDoNerp("/trade/calendario"),
    };
  },
});

const abrirAcao = ferramenta({
  nome: "abrir_acao",
  titulo: "Abrir ação do calendário",
  descricao:
    "Detalhes de uma ação: descrição, quando, local, lojas, indústrias, promotores escalados e o checklist (com o que VOCÊ já marcou em cada loja).",
  tipo: "leitura",
  entrada: { id: idDaAcao },
  executar: async ({ id }, agente) => {
    const { canManage, event } = await call(
      getCalendarEvent,
      { id },
      { context: contextoDoAgente(agente) },
    );
    return {
      id: event.id,
      titulo: event.title,
      descricao: event.description,
      tipo: chaveDe(TIPO, event.type),
      status: chaveDe(STATUS, event.status),
      paraQuem:
        event.visibility === "ORG" ? "empresa toda" : "só os vinculados",
      ...quando(event.startsAt, event.endsAt, event.isAllDay),
      local: event.location,
      lojas: event.stores.map(({ id, name }) => ({ id, nome: name })),
      industrias: event.suppliers.map(({ id, name }) => ({ id, nome: name })),
      promotores: event.assignees.map(({ id, name }) => ({
        membroId: id,
        nome: name,
      })),
      checklist: event.checklistItems.map((item) => ({
        itemId: item.id,
        titulo: item.title,
        descricao: item.description,
        obrigatorio: item.isRequired,
        feitoPorVoceNasLojas: item.doneStoreIds,
      })),
      podeGerenciar: canManage,
    };
  },
});

const opcoesParaAcoes = ferramenta({
  nome: "opcoes_para_acoes",
  titulo: "Lojas, indústrias e promotores para uma ação",
  descricao:
    "Os ids que uma ação aceita: lojas, indústrias (favoritas primeiro) e promotores que podem ser escalados. Use antes de criar_acao ou editar_acao. Busca opcional por nome.",
  tipo: "leitura",
  entrada: { busca: z.string().optional() },
  executar: async ({ busca }, agente) => {
    const opcoes = await call(
      getCalendarFilterOptions,
      {},
      { context: contextoDoAgente(agente) },
    );
    const termo = busca?.trim().toLocaleLowerCase("pt-BR");
    const casa = (nome: string) =>
      !termo || nome.toLocaleLowerCase("pt-BR").includes(termo);
    return {
      lojas: opcoes.stores
        .filter((loja) => casa(loja.name))
        .map((loja) => ({ id: loja.id, nome: loja.name, uf: loja.state })),
      industrias: opcoes.suppliers
        .filter((industria) => casa(industria.name))
        .map((industria) => ({ id: industria.id, nome: industria.name })),
      promotores: opcoes.members
        .filter((membro) => casa(membro.name))
        .map((membro) => ({ membroId: membro.id, nome: membro.name })),
    };
  },
});

const dadosDaAcao = {
  descricao: z.string().max(2000).optional(),
  tipo: z.enum(TIPOS).optional(),
  local: z.string().max(200).optional(),
  horaInicio: HORA.optional().describe("Sem hora = dia inteiro."),
  horaFim: HORA.optional(),
  paraQuem: z
    .enum(["empresa_toda", "so_vinculados"])
    .optional()
    .describe(
      "empresa_toda: todos veem. so_vinculados: só quem atende as lojas/indústrias, os escalados e quem criou.",
    ),
  lojaIds: z.array(z.string()).optional(),
  industriaIds: z.array(z.string()).optional(),
  promotorIds: z
    .array(z.string())
    .optional()
    .describe("membroId de opcoes_para_acoes."),
};

type EntradaDaProcedure = z.input<typeof eventInputSchema>;

/** Início e fim no formato da procedure, pela regra da tela (00:00–23:59). */
function periodo(
  dias: { de: string; ate: string },
  horas: { inicio?: string; fim?: string },
): Pick<EntradaDaProcedure, "startsAt" | "endsAt" | "isAllDay"> {
  const diaInteiro = !horas.inicio;
  return {
    isAllDay: diaInteiro,
    startsAt: instanteNoFuso(dias.de, horas.inicio ?? "00:00"),
    endsAt: instanteNoFuso(
      dias.ate,
      diaInteiro ? "23:59" : (horas.fim ?? horas.inicio ?? "23:59"),
    ),
  };
}

const criarAcao = ferramenta({
  nome: "criar_acao",
  titulo: "Criar ação no calendário",
  descricao:
    "Agenda uma ação de trade (padrão: ação no PDV, dia inteiro, para a empresa toda). Datas em AAAA-MM-DD e horas HH:MM no horário de Fortaleza. Ids de lojas, indústrias e promotores em opcoes_para_acoes. O checklist vem depois, em definir_checklist_da_acao. Mostre o resumo e espere a confirmação.",
  tipo: "escrita",
  entrada: {
    titulo: z.string().trim().min(2).max(140),
    dia: DIA,
    ateODia: DIA.optional().describe("Último dia, se durar mais de um."),
    ...dadosDaAcao,
  },
  executar: async (entrada, agente) => {
    const { id } = await call(
      createCalendarEvent,
      {
        title: entrada.titulo,
        description: entrada.descricao ?? null,
        type: entrada.tipo ? TIPO[entrada.tipo] : "ACAO_PDV",
        status: "PLANEJADO",
        visibility: entrada.paraQuem === "so_vinculados" ? "LINKED" : "ORG",
        location: entrada.local ?? null,
        ...periodo(
          { de: entrada.dia, ate: entrada.ateODia ?? entrada.dia },
          { inicio: entrada.horaInicio, fim: entrada.horaFim },
        ),
        storeIds: entrada.lojaIds ?? [],
        supplierIds: entrada.industriaIds ?? [],
        memberIds: entrada.promotorIds ?? [],
      },
      { context: contextoDoAgente(agente) },
    );
    return { id, calendario: linkDoNerp("/trade/calendario") };
  },
});

/** Lê a ação e devolve a entrada completa da procedure, para editar por partes. */
async function acaoAtual(
  id: string,
  agente: AgenteAutenticado,
): Promise<EntradaDaProcedure & { id: string }> {
  const { event } = await call(
    getCalendarEvent,
    { id },
    { context: contextoDoAgente(agente) },
  );
  return {
    id: event.id,
    title: event.title,
    description: event.description,
    type: event.type,
    status: event.status,
    visibility: event.visibility,
    color: event.color,
    startsAt: event.startsAt,
    endsAt: event.endsAt,
    isAllDay: event.isAllDay,
    location: event.location,
    storeIds: event.stores.map((loja) => loja.id),
    supplierIds: event.suppliers.map((industria) => industria.id),
    memberIds: event.assignees.map((membro) => membro.id),
  };
}

const editarAcao = ferramenta({
  nome: "editar_acao",
  titulo: "Editar ação do calendário",
  descricao:
    "Altera uma ação; só o que for enviado muda. Listas (lojaIds, industriaIds, promotorIds) SUBSTITUEM as atuais: para acrescentar, mande as de agora + a nova (abrir_acao mostra as atuais). Para mudar a data mantendo a duração, prefira remarcar_acao; status (concluir, cancelar) em mudar_status_da_acao. Mostre o antes e o depois e espere a confirmação.",
  tipo: "idempotente",
  entrada: {
    id: idDaAcao,
    titulo: z.string().trim().min(2).max(140).optional(),
    dia: DIA.optional(),
    ateODia: DIA.optional(),
    ...dadosDaAcao,
  },
  executar: async (entrada, agente) => {
    const atual = await acaoAtual(entrada.id, agente);
    const mudaData =
      entrada.dia !== undefined ||
      entrada.ateODia !== undefined ||
      entrada.horaInicio !== undefined;
    const de = noFuso(atual.startsAt);
    const ate = noFuso(atual.endsAt);
    const datas = mudaData
      ? periodo(
          {
            de: entrada.dia ?? de.dia,
            ate: entrada.ateODia ?? entrada.dia ?? ate.dia,
          },
          {
            inicio:
              entrada.horaInicio ?? (atual.isAllDay ? undefined : de.hora),
            fim: entrada.horaFim ?? (atual.isAllDay ? undefined : ate.hora),
          },
        )
      : {};
    await call(
      updateCalendarEvent,
      {
        ...atual,
        ...datas,
        ...(entrada.titulo !== undefined ? { title: entrada.titulo } : {}),
        ...(entrada.descricao !== undefined
          ? { description: entrada.descricao }
          : {}),
        ...(entrada.tipo ? { type: TIPO[entrada.tipo] } : {}),
        ...(entrada.local !== undefined ? { location: entrada.local } : {}),
        ...(entrada.paraQuem
          ? {
              visibility:
                entrada.paraQuem === "so_vinculados" ? "LINKED" : "ORG",
            }
          : {}),
        ...(entrada.lojaIds ? { storeIds: entrada.lojaIds } : {}),
        ...(entrada.industriaIds ? { supplierIds: entrada.industriaIds } : {}),
        ...(entrada.promotorIds ? { memberIds: entrada.promotorIds } : {}),
      },
      { context: contextoDoAgente(agente) },
    );
    return { id: entrada.id, alterada: true };
  },
});

const remarcarAcao = ferramenta({
  nome: "remarcar_acao",
  titulo: "Remarcar ação",
  descricao:
    "Muda a ação para outro dia mantendo a duração (e a hora, se tiver). Avise a pessoa: os promotores escalados veem a nova data no app.",
  tipo: "idempotente",
  entrada: { id: idDaAcao, novoDia: DIA },
  executar: async ({ id, novoDia }, agente) => {
    const atual = await acaoAtual(id, agente);
    const hora = atual.isAllDay ? "00:00" : noFuso(atual.startsAt).hora;
    const movida = await call(
      moveCalendarEvent,
      { id, startsAt: instanteNoFuso(novoDia, hora) },
      { context: contextoDoAgente(agente) },
    );
    return {
      id,
      ...quando(movida.startsAt, movida.endsAt, atual.isAllDay ?? true),
    };
  },
});

const mudarStatus = ferramenta({
  nome: "mudar_status_da_acao",
  titulo: "Mudar o status da ação",
  descricao:
    "Marca a ação como planejada, em andamento, concluída ou cancelada. Cancelar é o jeito de tirar uma ação da agenda por aqui (excluir só na tela) e guarda o histórico.",
  tipo: "idempotente",
  entrada: { id: idDaAcao, status: z.enum(STATUSES) },
  executar: async ({ id, status }, agente) => {
    const atual = await acaoAtual(id, agente);
    await call(
      updateCalendarEvent,
      { ...atual, status: STATUS[status] },
      { context: contextoDoAgente(agente) },
    );
    return { id, status };
  },
});

const definirChecklist = ferramenta({
  nome: "definir_checklist_da_acao",
  titulo: "Definir o checklist da ação",
  descricao:
    'Define os itens que o promotor marca ao executar a ação ("ponta de gôndola montada", "preço conferido"). A lista SUBSTITUI a atual: para manter um item, mande-o com o itemId de abrir_acao (item sem id é novo; item atual que não vier é removido, junto com o que já foi marcado nele).',
  tipo: "idempotente",
  entrada: {
    id: idDaAcao,
    itens: z
      .array(
        z.object({
          itemId: z.string().optional(),
          titulo: z.string().trim().min(1).max(140),
          descricao: z.string().max(500).optional(),
          obrigatorio: z.boolean().default(true),
        }),
      )
      .max(50),
  },
  executar: async ({ id, itens }, agente) => {
    const { count } = await call(
      setCalendarChecklist,
      {
        eventId: id,
        items: itens.map((item) => ({
          id: item.itemId,
          title: item.titulo,
          description: item.descricao ?? null,
          isRequired: item.obrigatorio,
        })),
      },
      { context: contextoDoAgente(agente) },
    );
    return { id, itens: count };
  },
});

const marcarItem = ferramenta({
  nome: "marcar_item_do_checklist",
  titulo: "Marcar item do checklist",
  descricao:
    "Marca (ou desmarca) um item do checklist como feito POR VOCÊ numa loja da ação (lojaId; sem loja quando a ação não tem loja). Serve a quem executou a ação.",
  tipo: "idempotente",
  entrada: {
    itemId: z.string().min(1),
    lojaId: z.string().nullable().default(null),
    feito: z.boolean().default(true),
    observacao: z.string().max(500).optional(),
  },
  executar: async (entrada, agente) => {
    const marcado = await call(
      toggleChecklistItem,
      {
        itemId: entrada.itemId,
        storeId: entrada.lojaId,
        done: entrada.feito,
        note: entrada.observacao ?? null,
      },
      { context: contextoDoAgente(agente) },
    );
    return {
      itemId: marcado.itemId,
      lojaId: marcado.storeId,
      feito: marcado.done,
    };
  },
});

const progressoDoChecklist = ferramenta({
  nome: "progresso_do_checklist",
  titulo: "Quem já executou a ação",
  descricao:
    'Por promotor e loja, quais itens do checklist da ação já foram feitos e quais faltam. Responde "quem ainda não montou a ponta de gôndola?".',
  tipo: "leitura",
  entrada: { id: idDaAcao },
  executar: async ({ id }, agente) => {
    const { items, rows } = await call(
      getChecklistProgress,
      { eventId: id },
      { context: contextoDoAgente(agente) },
    );
    const titulo = new Map(items.map((item) => [item.id, item.title]));
    return {
      itens: items.map((item) => item.title),
      execucao: rows.map((linha) => {
        const feitos = new Set(linha.doneItemIds);
        return {
          promotor: linha.memberName,
          loja: linha.storeName,
          feitos: linha.doneItemIds.map((itemId) => titulo.get(itemId)),
          faltam: items
            .filter((item) => !feitos.has(item.id))
            .map((item) => item.title),
        };
      }),
    };
  },
});

const criarAnotacao = ferramenta({
  nome: "criar_anotacao",
  titulo: "Criar anotação no calendário",
  descricao:
    "Anotação PRIVADA da pessoa no calendário (só ela vê), com tarefas opcionais. Para lembretes pessoais; ação da equipe é criar_acao.",
  tipo: "escrita",
  entrada: {
    titulo: z.string().trim().min(1).max(140),
    texto: z.string().max(2000).optional(),
    dia: DIA,
    horaInicio: HORA.optional(),
    horaFim: HORA.optional(),
    tarefas: z.array(z.string().trim().min(1).max(200)).max(50).default([]),
  },
  executar: async (entrada, agente) => {
    const { id } = await call(
      createCalendarNote,
      {
        title: entrada.titulo,
        content: entrada.texto ?? null,
        ...periodo(
          { de: entrada.dia, ate: entrada.dia },
          { inicio: entrada.horaInicio, fim: entrada.horaFim },
        ),
        tasks: entrada.tarefas.map((titulo) => ({
          title: titulo,
          isDone: false,
        })),
      },
      { context: contextoDoAgente(agente) },
    );
    return { id };
  },
});

export const MODULO_CALENDARIO: ModuloDoMcp = {
  id: "calendario",
  pagina: "trade-calendario",
  instrucoes: `Módulo "Calendário de Ações": as ações de trade da equipe (no PDV, campanhas, visitas, treinamentos, reuniões, lançamentos), com lojas, indústrias, promotores escalados e checklist; mais feriados e datas comemorativas.
- Datas são AAAA-MM-DD e horas HH:MM no horário de Fortaleza (UTC−3). "Semana que vem", "sexta" etc.: converta e confirme o dia com a pessoa.
- agenda_do_periodo mostra ações, anotações e datas comemorativas (com dicas para o PDV) — use-as para sugerir ações. Detalhes em abrir_acao; ids para uma ação em opcoes_para_acoes.
- Criar e mudar ações (criar_acao, editar_acao, remarcar_acao, mudar_status_da_acao, definir_checklist_da_acao) é de quem gerencia o calendário; os promotores veem no app.
- Execução: progresso_do_checklist (quem fez o quê) e marcar_item_do_checklist (o que a própria pessoa fez).
- Antes de qualquer ferramenta que grava: mostre o resumo e espere a confirmação. Excluir ação só na tela; por aqui, cancele (mudar_status_da_acao).`,
  ferramentas: [
    agendaDoPeriodo,
    abrirAcao,
    opcoesParaAcoes,
    criarAcao,
    editarAcao,
    remarcarAcao,
    mudarStatus,
    definirChecklist,
    marcarItem,
    progressoDoChecklist,
    criarAnotacao,
  ],
};
