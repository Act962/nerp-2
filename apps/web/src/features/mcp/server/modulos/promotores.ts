import "server-only";
import { call, ORPCError } from "@orpc/server";
import { z } from "zod";
import { listDistributors } from "@/app/router/distributor/list";
import { getPromoterPositions } from "@/app/router/field-map/promoter-positions";
import { getFieldTrail } from "@/app/router/field-map/trail";
import { listMembers } from "@/app/router/members/list";
import { updateMemberTradeRole } from "@/app/router/members/update-trade-role";
import { addRouteStop } from "@/app/router/promoter-route/add-stop";
import { getMyRoute } from "@/app/router/promoter-route/get";
import { optimizeRoute } from "@/app/router/promoter-route/optimize";
import { removeRouteStop } from "@/app/router/promoter-route/remove-stop";
import { reorderRoute } from "@/app/router/promoter-route/reorder";
import { listRoutableStores } from "@/app/router/promoter-route/routable-stores";
import { capturePromotorPhoto } from "@/app/router/promotor/capture";
import { listMemberLinks } from "@/app/router/promotor/list-member-links";
import { listMyIndustries } from "@/app/router/promotor/my-industries";
import { listMyPromotorPhotos } from "@/app/router/promotor/my-photos";
import { listMyStores } from "@/app/router/promotor/my-stores";
import { getPromotorProfile } from "@/app/router/promotor/profile";
import { setMemberLinks } from "@/app/router/promotor/set-member-links";
import { listStore } from "@/app/router/store/list";
import { constructUrl } from "@/hooks/use-construct-url";
import prisma from "@/lib/db";
import type { TradeRoleValue } from "@/lib/permissions";
import type { AgenteAutenticado } from "../autenticar";
import {
  aprovarFotosDosPromotores,
  chaveDaFonte,
  exigirUmaFonte,
  FONTE_DA_IMAGEM,
  fotosParaAprovar,
  META_DO_ARQUIVO,
  mesEmUtc,
  pedirLinkDeEnvio,
  resumoDaAprovacao,
  STATUS_DO_ITEM,
} from "./compartilhadas";
import {
  contextoDoAgente,
  ferramenta,
  linkDoNerp,
  type ModuloDoMcp,
} from "./ferramenta";

// Três módulos da operação de campo, cada um preso à página que o libera:
// - Promotores (`promotor-vinculos`): a equipe, os vínculos de cada promotor
//   (indústrias, lojas, distribuidores), o cargo no trade e a fila de
//   aprovação das fotos;
// - App Promotor (`promotor`): o trabalho de quem está em campo — lojas,
//   indústrias, fotos, rota do dia e a foto de PDV mandada pela IA;
// - Mapa de Campo (`mapa-de-campo`): onde a equipe está e o trajeto do dia.
//   Quem não tem "ver o trajeto de todos" recebe só o próprio, como na tela.

const CARGO = {
  coordenador_trade: "COORDENADOR_TRADE",
  supervisor: "SUPERVISOR",
  vendedor: "VENDEDOR",
  promotor: "PROMOTOR",
} as const satisfies Record<string, TradeRoleValue>;

const CARGO_LIDO: Record<string, keyof typeof CARGO> = {
  COORDENADOR_TRADE: "coordenador_trade",
  SUPERVISOR: "supervisor",
  VENDEDOR: "vendedor",
  PROMOTOR: "promotor",
};

const ACESSO_LIDO: Record<string, string> = {
  owner: "dono",
  admin: "administrador",
  member: "membro",
};

const idDoMembro = z
  .string()
  .min(1)
  .describe("Id do membro (membroId de listar_equipe_de_campo).");

function minutos(ms: number): number {
  return Math.round(ms / 60_000);
}

// ── Promotores (gestão) ─────────────────────────────────────────────────────

const listarEquipeDeCampo = ferramenta({
  nome: "listar_equipe_de_campo",
  titulo: "Listar a equipe de campo",
  descricao:
    "Pessoas da empresa com o cargo no trade (promotor, vendedor, supervisor, coordenador de trade), o supervisor de cada uma e quantas indústrias atendem. Filtre por cargo ou nome. O membroId é o que as outras ferramentas de equipe pedem.",
  tipo: "leitura",
  entrada: {
    cargo: z
      .enum([
        "promotor",
        "vendedor",
        "supervisor",
        "coordenador_trade",
        "sem_cargo",
      ])
      .optional(),
    busca: z.string().optional().describe("Trecho do nome ou e-mail."),
  },
  executar: async (entrada, agente) => {
    const membros = await call(
      listMembers,
      {},
      { context: contextoDoAgente(agente) },
    );
    const busca = entrada.busca?.trim().toLocaleLowerCase("pt-BR");
    const filtrados = membros.filter(
      (membro) =>
        (!entrada.cargo ||
          (entrada.cargo === "sem_cargo"
            ? !membro.tradeRole
            : membro.tradeRole === CARGO[entrada.cargo])) &&
        (!busca ||
          `${membro.name} ${membro.email}`
            .toLocaleLowerCase("pt-BR")
            .includes(busca)),
    );
    return {
      total: filtrados.length,
      equipe: filtrados.map((membro) => ({
        membroId: membro.id,
        nome: membro.name,
        email: membro.email,
        acesso: ACESSO_LIDO[membro.role] ?? membro.role,
        cargoNoTrade: membro.tradeRole
          ? (CARGO_LIDO[membro.tradeRole] ?? membro.tradeRole)
          : null,
        supervisor: membro.supervisorName,
        industrias: membro.supplierIds.length,
      })),
      tela: linkDoNerp("/trade/promotor-vinculos"),
    };
  },
});

const verVinculos = ferramenta({
  nome: "ver_vinculos_do_promotor",
  titulo: "Ver os vínculos de um promotor",
  descricao:
    "Indústrias, lojas e distribuidores vinculados a uma pessoa da equipe — o que ela atende em campo.",
  tipo: "leitura",
  entrada: { membroId: idDoMembro },
  executar: async ({ membroId }, agente) => {
    const vinculos = await call(
      listMemberLinks,
      { memberId: membroId },
      { context: contextoDoAgente(agente) },
    );
    // Só os nomes, e só da org: os ids vieram da procedure, já escopados.
    const organizationId = agente.organizationId;
    const [industrias, lojas, distribuidores] = await Promise.all([
      prisma.supplier.findMany({
        where: { organizationId, id: { in: vinculos.supplierIds } },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      }),
      prisma.store.findMany({
        where: { organizationId, id: { in: vinculos.storeIds } },
        select: { id: true, name: true, city: true },
        orderBy: { name: "asc" },
      }),
      prisma.distributor.findMany({
        where: { organizationId, id: { in: vinculos.distributorIds } },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      }),
    ]);
    return {
      membroId,
      industrias: industrias.map(({ id, name }) => ({ id, nome: name })),
      lojas: lojas.map(({ id, name, city }) => ({
        id,
        nome: name,
        cidade: city,
      })),
      distribuidores: distribuidores.map(({ id, name }) => ({
        id,
        nome: name,
      })),
    };
  },
});

const listaDeIds = z.array(z.string().min(1)).max(500).default([]);

const alterarVinculos = ferramenta({
  nome: "alterar_vinculos_do_promotor",
  titulo: "Alterar os vínculos de um promotor",
  descricao:
    "Acrescenta e/ou tira indústrias, lojas e distribuidores de uma pessoa da equipe. O que não for citado continua como está. Ids de listar_fornecedores/listar_industrias, listar_lojas e listar_distribuidores. Só dono ou administrador da empresa. Mostre ao usuário o que entra e o que sai e espere a confirmação.",
  tipo: "idempotente",
  entrada: {
    membroId: idDoMembro,
    adicionar: z
      .object({
        industriaIds: listaDeIds,
        lojaIds: listaDeIds,
        distribuidorIds: listaDeIds,
      })
      .default({ industriaIds: [], lojaIds: [], distribuidorIds: [] }),
    remover: z
      .object({
        industriaIds: listaDeIds,
        lojaIds: listaDeIds,
        distribuidorIds: listaDeIds,
      })
      .default({ industriaIds: [], lojaIds: [], distribuidorIds: [] }),
  },
  executar: async ({ membroId, adicionar, remover }, agente) => {
    const contexto = { context: contextoDoAgente(agente) };
    // A procedure troca os três conjuntos de uma vez: parte do que existe para
    // que "acrescentar uma loja" não apague as outras.
    const atual = await call(listMemberLinks, { memberId: membroId }, contexto);
    const combinar = (base: string[], mais: string[], menos: string[]) => {
      const fora = new Set(menos);
      return [...new Set([...base, ...mais])].filter((id) => !fora.has(id));
    };
    const pedido = {
      supplierIds: combinar(
        atual.supplierIds,
        adicionar.industriaIds,
        remover.industriaIds,
      ),
      storeIds: combinar(atual.storeIds, adicionar.lojaIds, remover.lojaIds),
      distributorIds: combinar(
        atual.distributorIds,
        adicionar.distribuidorIds,
        remover.distribuidorIds,
      ),
    };
    const gravado = await call(
      setMemberLinks,
      { memberId: membroId, ...pedido },
      contexto,
    );
    // Id que não é da empresa some na procedure: a diferença avisa o agente.
    const ignorados = [
      ...pedido.supplierIds.filter((id) => !gravado.supplierIds.includes(id)),
      ...pedido.storeIds.filter((id) => !gravado.storeIds.includes(id)),
      ...pedido.distributorIds.filter(
        (id) => !gravado.distributorIds.includes(id),
      ),
    ];
    return {
      membroId,
      industrias: gravado.supplierIds.length,
      lojas: gravado.storeIds.length,
      distribuidores: gravado.distributorIds.length,
      idsIgnorados: ignorados,
    };
  },
});

const definirCargo = ferramenta({
  nome: "definir_cargo_no_trade",
  titulo: "Definir o cargo de alguém no trade",
  descricao:
    "Define a função de campo de uma pessoa (promotor, vendedor, supervisor, coordenador de trade) ou tira o cargo (null). Não muda o acesso dela ao sistema. Só dono ou administrador. Confirme com o usuário antes.",
  tipo: "idempotente",
  entrada: {
    membroId: idDoMembro,
    cargo: z
      .enum(["promotor", "vendedor", "supervisor", "coordenador_trade"])
      .nullable(),
  },
  executar: async ({ membroId, cargo }, agente) => {
    await call(
      updateMemberTradeRole,
      { memberId: membroId, tradeRole: cargo ? CARGO[cargo] : null },
      { context: contextoDoAgente(agente) },
    );
    return { membroId, cargo };
  },
});

const listarLojas = ferramenta({
  nome: "listar_lojas",
  titulo: "Listar lojas",
  descricao:
    "Lojas (clientes/PDVs) da empresa: nome, código, cidade, gerente, se está ativa e quantas fotos de PDV tem. Busca por nome ou código. Paginado. Use para achar o id de uma loja.",
  tipo: "leitura",
  entrada: {
    busca: z.string().optional(),
    pagina: z.number().int().min(1).default(1),
    porPagina: z.number().int().min(1).max(100).default(50),
  },
  executar: async (entrada, agente) => {
    const lista = await call(
      listStore,
      {
        search: entrada.busca,
        page: entrada.pagina,
        pageSize: entrada.porPagina,
      },
      { context: contextoDoAgente(agente) },
    );
    return {
      total: lista.totalCount,
      pagina: lista.page,
      paginas: lista.totalPages,
      lojas: lista.stores.map((loja) => ({
        id: loja.id,
        nome: loja.name,
        codigo: loja.code,
        cidade: loja.city,
        uf: loja.state,
        gerente: loja.managerName,
        ativa: loja.isActive,
        fotosDePdv: loja.pdvPhotosCount,
      })),
    };
  },
});

const listarDistribuidores = ferramenta({
  nome: "listar_distribuidores",
  titulo: "Listar distribuidores",
  descricao:
    "Distribuidores da empresa, com contato e quantas indústrias e lojas atendem. Use para achar o id de um distribuidor.",
  tipo: "leitura",
  entrada: { busca: z.string().optional() },
  executar: async ({ busca }, agente) => {
    const lista = await call(
      listDistributors,
      { search: busca },
      { context: contextoDoAgente(agente) },
    );
    return {
      distribuidores: lista.map((distribuidor) => ({
        id: distribuidor.id,
        nome: distribuidor.name,
        documento: distribuidor.document,
        contato: distribuidor.contactName,
        telefone: distribuidor.contactPhone,
        email: distribuidor.contactEmail,
        ativo: distribuidor.isActive,
        industrias: distribuidor.industryCount,
        lojas: distribuidor.storeCount,
      })),
    };
  },
});

export const MODULO_PROMOTORES: ModuloDoMcp = {
  id: "promotores",
  pagina: "promotor-vinculos",
  instrucoes: `Módulo "Promotores": a equipe de campo e o que cada um atende.
- listar_equipe_de_campo dá o membroId de cada pessoa; ver_vinculos_do_promotor mostra as indústrias, lojas e distribuidores dela. Sem vínculo, o promotor não acha a loja/indústria no app.
- alterar_vinculos_do_promotor acrescenta ou tira itens sem apagar o resto. Ids em listar_lojas, listar_distribuidores e listar_fornecedores (ou listar_industrias).
- definir_cargo_no_trade muda a função de campo, não o acesso ao sistema.
- Fila das fotos: resumo_da_aprovacao (por loja, promotor, indústria) e fotos_para_aprovar; aprovar_fotos_dos_promotores decide. Foto "enviada por IA" só a pessoa aprova, na tela.
- Antes de alterar vínculos, cargo ou aprovar/reprovar: mostre o que muda e espere a confirmação.`,
  ferramentas: [
    listarEquipeDeCampo,
    verVinculos,
    alterarVinculos,
    definirCargo,
    listarLojas,
    listarDistribuidores,
    resumoDaAprovacao,
    fotosParaAprovar,
    aprovarFotosDosPromotores,
  ],
};

// ── App Promotor (o trabalho de quem está em campo) ─────────────────────────

const meuPerfil = ferramenta({
  nome: "meu_perfil_de_promotor",
  titulo: "Meu perfil de promotor",
  descricao:
    "Nome, foto do rosto, WhatsApp e se o perfil está completo — sem rosto e WhatsApp o NERP não aceita foto de PDV. Também diz quem sai carimbado como coordenação nas fotos.",
  tipo: "leitura",
  entrada: {},
  executar: async (_entrada, agente) => {
    const perfil = await call(
      getPromotorProfile,
      {},
      { context: contextoDoAgente(agente) },
    );
    return {
      nome: perfil.name,
      foto: perfil.image,
      whatsapp: perfil.whatsapp,
      completo: perfil.isComplete,
      empresa: perfil.orgName,
      creditosNaFoto: perfil.photoCredits.map((credito) => ({
        nome: credito.name,
        funcao: credito.role,
      })),
      completarPerfil: perfil.isComplete ? null : linkDoNerp("/promotor"),
    };
  },
});

const minhasLojas = ferramenta({
  nome: "minhas_lojas",
  titulo: "Minhas lojas",
  descricao:
    "Lojas que você atende em campo (as favoritas primeiro), com cidade. Use o id em enviar_foto_de_pdv e minhas_fotos.",
  tipo: "leitura",
  entrada: { busca: z.string().optional() },
  executar: async ({ busca }, agente) => {
    const { stores } = await call(
      listMyStores,
      { search: busca },
      { context: contextoDoAgente(agente) },
    );
    return {
      lojas: stores.map((loja) => ({
        id: loja.id,
        nome: loja.name,
        cidade: loja.city,
        uf: loja.state,
        favorita: loja.isFavorite,
      })),
    };
  },
});

const minhasIndustrias = ferramenta({
  nome: "minhas_industrias",
  titulo: "Minhas indústrias",
  descricao:
    "Indústrias (marcas) que você fotografa, as favoritas primeiro, e se já têm a senha do mês cadastrada.",
  tipo: "leitura",
  entrada: { busca: z.string().optional() },
  executar: async ({ busca }, agente) => {
    const { suppliers } = await call(
      listMyIndustries,
      { search: busca },
      { context: contextoDoAgente(agente) },
    );
    return {
      industrias: suppliers.map((industria) => ({
        id: industria.id,
        nome: industria.name,
        favorita: industria.isFavorite,
        temSenha: Boolean(industria.actionCodeImage),
      })),
    };
  },
});

const STATUS_DAS_MINHAS = {
  todas: "ALL",
  aprovadas: "APPROVED",
  reprovadas: "REJECTED",
  pendentes: "PENDING",
} as const;

const minhasFotos = ferramenta({
  nome: "minhas_fotos",
  titulo: "Minhas fotos de PDV",
  descricao:
    'Suas fotos de PDV já enviadas, com o status da aprovação e o motivo das reprovadas, mais os totais. Filtre por loja, indústria, mês e status. Responde "quais fotos minhas foram reprovadas e por quê?".',
  tipo: "leitura",
  entrada: {
    status: z
      .enum(["todas", "aprovadas", "reprovadas", "pendentes"])
      .default("todas"),
    lojaId: z.string().optional(),
    industriaId: z.string().optional(),
    mes: z.number().int().min(1).max(12).optional(),
    ano: z.number().int().min(2000).max(2100).optional(),
    limite: z.number().int().min(1).max(200).default(50),
  },
  executar: async (entrada, agente) => {
    const recorte =
      entrada.mes && entrada.ano ? mesEmUtc(entrada.mes, entrada.ano) : {};
    const { photos, counts } = await call(
      listMyPromotorPhotos,
      {
        status: STATUS_DAS_MINHAS[entrada.status],
        storeId: entrada.lojaId,
        supplierId: entrada.industriaId,
        ...recorte,
      },
      { context: contextoDoAgente(agente) },
    );
    return {
      totais: {
        todas: counts.all,
        aprovadas: counts.approved,
        reprovadas: counts.rejected,
        pendentes: counts.pending,
        rascunhosNoApp: counts.appGallery,
      },
      fotos: photos.slice(0, entrada.limite).map((foto) => ({
        id: foto.id,
        loja: foto.storeName,
        industria: foto.supplierName,
        tiradaEm: foto.capturedAt,
        status: STATUS_DO_ITEM[foto.status],
        motivoDaReprovacao: foto.rejectionNote,
        imagem: foto.photoKey ? constructUrl(foto.photoKey) || null : null,
      })),
    };
  },
});

const enviarFotoDePdv = ferramenta({
  nome: "enviar_foto_de_pdv",
  titulo: "Enviar foto de PDV (pela IA)",
  descricao:
    'Registra uma foto de PDV de uma loja + indústria em seu nome, como se fosse pelo App Promotor — mas SEM GPS e SEM carimbo. Ela vai direto para a fila da coordenadora marcada "enviada por IA" e sem selo, e só uma pessoa a aprova, na tela. Prefira o App Promotor quando a pessoa está na loja. Passe UMA fonte: `imagemUrl`, `arquivo` (a imagem da conversa, no ChatGPT) ou `chave` (de pedir_link_de_envio). Ids em minhas_lojas e minhas_industrias. Mostre a imagem, a loja e a indústria e espere a confirmação.',
  tipo: "escrita",
  entrada: {
    lojaId: z.string().min(1),
    industriaId: z.string().min(1),
    codigo: z
      .string()
      .optional()
      .describe("Código da ação/senha, se a pessoa informar."),
    ...FONTE_DA_IMAGEM,
  },
  meta: META_DO_ARQUIVO,
  executar: async (entrada, agente) => {
    exigirUmaFonte(entrada);
    // Perfil, loja e indústria conferidos ANTES de baixar: pedido que a
    // captura vai recusar não deve custar download nem cota.
    const [perfil, loja, industria] = await Promise.all([
      call(getPromotorProfile, {}, { context: contextoDoAgente(agente) }),
      prisma.store.findFirst({
        where: { id: entrada.lojaId, organizationId: agente.organizationId },
        select: { name: true },
      }),
      prisma.supplier.findFirst({
        where: {
          id: entrada.industriaId,
          organizationId: agente.organizationId,
        },
        select: { name: true },
      }),
    ]);
    if (!perfil.isComplete) {
      throw new ORPCError("FORBIDDEN", {
        message: `Complete seu perfil (foto do rosto e WhatsApp) antes de enviar fotos: ${linkDoNerp("/promotor")}`,
      });
    }
    if (!loja) {
      throw new ORPCError("NOT_FOUND", { message: "Loja não encontrada" });
    }
    if (!industria) {
      throw new ORPCError("NOT_FOUND", { message: "Indústria não encontrada" });
    }
    const chave = await chaveDaFonte(entrada, agente);
    const foto = await call(
      capturePromotorPhoto,
      {
        storeId: entrada.lojaId,
        supplierId: entrada.industriaId,
        photoKey: chave,
        code: entrada.codigo,
      },
      { context: contextoDoAgente(agente) },
    );
    return {
      fotoId: foto.id,
      loja: loja.name,
      industria: industria.name,
      status: "pendente",
      alertas: [
        "enviada por IA",
        "sem selo",
        ...(foto.possibleReuse ? ["possível reuso de foto antiga"] : []),
      ],
      imagem: constructUrl(chave) || null,
      aprovacao: linkDoNerp("/books?aba=approval"),
    };
  },
});

/** A rota de quem conectou o agente, no formato das ferramentas. */
async function rotaAtual(agente: AgenteAutenticado) {
  const rota = await call(
    getMyRoute,
    {},
    { context: contextoDoAgente(agente) },
  );
  return {
    otimizadaEm: rota.optimizedAt,
    distanciaKm: Math.round(rota.totalMeters / 100) / 10,
    paradas: rota.stops.map((parada) => ({
      paradaId: parada.id,
      ordem: parada.position + 1,
      nome: parada.name,
      tipo: parada.kind === "STORE" ? "loja" : "ponto do catálogo",
      lojaId: parada.kind === "STORE" ? parada.targetId : null,
    })),
  };
}

const minhaRota = ferramenta({
  nome: "minha_rota",
  titulo: "Minha rota",
  descricao:
    "Sua rota de visitas em campo: as paradas na ordem, com a distância total em linha reta entre elas.",
  tipo: "leitura",
  entrada: {},
  executar: async (_entrada, agente) => rotaAtual(agente),
});

const lojasParaARota = ferramenta({
  nome: "lojas_para_a_rota",
  titulo: "Lojas que posso pôr na rota",
  descricao:
    "Lojas que você pode colocar na rota (as suas, ou todas para a liderança) e se já estão nela. Loja sem localização no mapa não entra.",
  tipo: "leitura",
  entrada: { busca: z.string().optional() },
  executar: async ({ busca }, agente) => {
    const lista = await call(
      listRoutableStores,
      { search: busca },
      { context: contextoDoAgente(agente) },
    );
    return {
      lojas: lista.stores.map((loja) => ({
        id: loja.id,
        nome: loja.name,
        cidade: loja.city,
        uf: loja.state,
        naRota: loja.inRoute,
      })),
      lojasSemLocalizacao: lista.withoutPosition,
    };
  },
});

const adicionarParada = ferramenta({
  nome: "adicionar_parada_na_rota",
  titulo: "Pôr loja na rota",
  descricao:
    "Coloca uma loja no fim da sua rota (id de lojas_para_a_rota). Depois de várias, ofereça otimizar_rota.",
  tipo: "escrita",
  entrada: { lojaId: z.string().min(1) },
  executar: async ({ lojaId }, agente) => {
    const parada = await call(
      addRouteStop,
      { storeId: lojaId },
      { context: contextoDoAgente(agente) },
    );
    return { paradaId: parada.stopId, ordem: parada.position + 1 };
  },
});

const removerParada = ferramenta({
  nome: "remover_parada_da_rota",
  titulo: "Tirar parada da rota",
  descricao: "Tira uma parada da sua rota (paradaId de minha_rota).",
  tipo: "idempotente",
  entrada: { paradaId: z.string().min(1) },
  executar: async ({ paradaId }, agente) => {
    const { removed } = await call(
      removeRouteStop,
      { stopId: paradaId },
      { context: contextoDoAgente(agente) },
    );
    return { paradaId, removida: removed };
  },
});

const reordenarRota = ferramenta({
  nome: "reordenar_rota",
  titulo: "Reordenar a rota",
  descricao:
    "Define a ordem das paradas: passe TODOS os paradaId de minha_rota, na ordem desejada.",
  tipo: "idempotente",
  entrada: { paradaIds: z.array(z.string().min(1)).min(1).max(200) },
  executar: async ({ paradaIds }, agente) => {
    await call(
      reorderRoute,
      { stopIds: paradaIds },
      { context: contextoDoAgente(agente) },
    );
    return rotaAtual(agente);
  },
});

const otimizarRota = ferramenta({
  nome: "otimizar_rota",
  titulo: "Otimizar a rota",
  descricao:
    "Reordena as paradas para o menor percurso (a partir de onde a pessoa está, se ela disser) e conta quanto encurtou. Precisa de 3 paradas ou mais. Mostre a nova ordem depois.",
  tipo: "idempotente",
  entrada: {
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
  },
  executar: async ({ latitude, longitude }, agente) => {
    const resultado = await call(
      optimizeRoute,
      { startLatitude: latitude, startLongitude: longitude },
      { context: contextoDoAgente(agente) },
    );
    return {
      antesKm: Math.round(resultado.beforeMeters / 100) / 10,
      depoisKm: Math.round(resultado.afterMeters / 100) / 10,
      ...(await rotaAtual(agente)),
    };
  },
});

export const MODULO_APP_PROMOTOR: ModuloDoMcp = {
  id: "app-promotor",
  pagina: "promotor",
  instrucoes: `Módulo "App Promotor": o trabalho de campo da própria pessoa.
- minhas_lojas e minhas_industrias dão os ids; minhas_fotos mostra o que foi aprovado e o motivo das reprovações.
- Rota do dia: minha_rota, lojas_para_a_rota, adicionar_parada_na_rota, remover_parada_da_rota, reordenar_rota, otimizar_rota.
- enviar_foto_de_pdv registra uma foto SEM GPS e SEM carimbo, marcada "enviada por IA": é exceção (foto tirada fora do app). Na loja, o certo é o App Promotor (${linkDoNerp("/promotor")}). Perfil incompleto (meu_perfil_de_promotor) bloqueia o envio.
- Antes de enviar foto ou mudar a rota: mostre o que vai acontecer e espere a confirmação.`,
  ferramentas: [
    meuPerfil,
    minhasLojas,
    minhasIndustrias,
    minhasFotos,
    enviarFotoDePdv,
    pedirLinkDeEnvio,
    minhaRota,
    lojasParaARota,
    adicionarParada,
    removerParada,
    reordenarRota,
    otimizarRota,
  ],
};

// ── Mapa de Campo ───────────────────────────────────────────────────────────

/** Fortaleza não tem horário de verão: o dia de trabalho é UTC−3 o ano todo. */
const FUSO = "-03:00";

function hojeNoFuso(): string {
  return new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

const dia = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use AAAA-MM-DD")
  .optional();

const ondeEstaoOsPromotores = ferramenta({
  nome: "onde_estao_os_promotores",
  titulo: "Onde estão os promotores",
  descricao:
    'Última posição conhecida de cada promotor (pela última foto com GPS): quando, em qual loja e cidade. Quem não tem a permissão "ver o trajeto de todos" vê só a si mesmo.',
  tipo: "leitura",
  entrada: {},
  executar: async (_entrada, agente) => {
    const { canSeeAll, positions } = await call(
      getPromoterPositions,
      {},
      { context: contextoDoAgente(agente) },
    );
    return {
      veTodos: canSeeAll,
      promotores: positions.map((posicao) => ({
        membroId: posicao.memberId,
        nome: posicao.name,
        em: posicao.at,
        loja: posicao.storeName,
        cidade: posicao.city,
        uf: posicao.state,
        latitude: posicao.latitude,
        longitude: posicao.longitude,
      })),
      mapa: linkDoNerp("/trade/mapa-de-campo"),
    };
  },
});

const trajetoDosPromotores = ferramenta({
  nome: "trajeto_dos_promotores",
  titulo: "Trajeto e visitas dos promotores",
  descricao:
    'Resumo do trabalho em campo num período (padrão: hoje): por promotor, primeira e última atividade, lojas visitadas, ativações (capturas) e fotos, tempo em loja, em deslocamento e parado, e o detalhe por loja. Responde "quem visitou menos lojas hoje?" ou "quanto tempo o João ficou no Atacadão?". Quem não tem "ver o trajeto de todos" vê só o próprio.',
  tipo: "leitura",
  entrada: {
    de: dia.describe("Primeiro dia (AAAA-MM-DD). Padrão: hoje."),
    ate: dia.describe("Último dia (AAAA-MM-DD). Padrão: o mesmo de `de`."),
    membroIds: z.array(z.string().min(1)).max(50).optional(),
    lojaId: z.string().optional(),
  },
  executar: async (entrada, agente) => {
    const de = entrada.de ?? hojeNoFuso();
    const ate = entrada.ate ?? de;
    const { canSeeAll, truncated, trails } = await call(
      getFieldTrail,
      {
        from: new Date(`${de}T00:00:00${FUSO}`).toISOString(),
        to: new Date(`${ate}T23:59:59.999${FUSO}`).toISOString(),
        memberIds: entrada.membroIds,
        storeId: entrada.lojaId,
      },
      { context: contextoDoAgente(agente) },
    );
    return {
      periodo: { de, ate },
      veTodos: canSeeAll,
      cortado: truncated,
      promotores: trails.map((trajeto) => ({
        membroId: trajeto.memberId,
        nome: trajeto.name,
        primeiraAtividade: trajeto.firstAt,
        ultimaAtividade: trajeto.lastAt,
        lojas: trajeto.storeCount,
        ativacoes: trajeto.activationCount,
        fotos: trajeto.imageCount,
        minutosEmLoja: minutos(trajeto.activeMs),
        minutosDeslocando: minutos(trajeto.travelMs),
        minutosParado: minutos(trajeto.idleMs),
        mediaPorVisitaMin: minutos(trajeto.avgVisitMs),
        porLoja: trajeto.byStore.map((visita) => ({
          lojaId: visita.storeId,
          loja: visita.storeName,
          visitas: visita.visits,
          ativacoes: visita.activationCount,
          fotos: visita.imageCount,
          minutos: minutos(visita.activeMs),
          primeira: visita.firstAt,
          ultima: visita.lastAt,
        })),
      })),
      mapa: linkDoNerp("/trade/mapa-de-campo"),
    };
  },
});

export const MODULO_MAPA_DE_CAMPO: ModuloDoMcp = {
  id: "mapa-de-campo",
  pagina: "mapa-de-campo",
  instrucoes: `Módulo "Mapa de Campo": onde a equipe está e o que fez no dia (pelas fotos com GPS).
- onde_estao_os_promotores dá a última posição; trajeto_dos_promotores resume visitas, fotos e tempos num período (padrão: hoje, horário de Fortaleza).
- Localização é dado pessoal: responda ao que foi perguntado, sem expor o trajeto de quem não está em questão.`,
  ferramentas: [ondeEstaoOsPromotores, trajetoDosPromotores],
};
