import "server-only";
import { call } from "@orpc/server";
import { z } from "zod";
import { searchMapPlaces } from "@/app/router/field-map/search-places";
import { setStoreLogo } from "@/app/router/field-map/set-store-logo";
import { setStorePosition } from "@/app/router/field-map/set-store-position";
import { exportFloorPlanPdf } from "@/app/router/floor-plan/export-pdf";
import { listFloorPlan } from "@/app/router/floor-plan/list";
import { listOpportunities } from "@/app/router/map-object/list-opportunities";
import { listSpaces } from "@/app/router/map-object/list-spaces";
import { createStore } from "@/app/router/store/create";
import { getStore } from "@/app/router/store/get";
import { listStore } from "@/app/router/store/list";
import { matchDirectoryStore } from "@/app/router/store/match-directory";
import { storeOverview } from "@/app/router/store/overview";
import { updateStore } from "@/app/router/store/update";
import { constructUrl } from "@/hooks/use-construct-url";
import prisma from "@/lib/db";
import type { AgenteAutenticado } from "../autenticar";
import {
  chaveDaFonte,
  exigirUmaFonte,
  FONTE_DA_IMAGEM,
  listarLojas,
  META_DO_ARQUIVO,
  pedirLinkDeEnvio,
} from "./compartilhadas";
import {
  contextoDoAgente,
  ferramenta,
  linkDoNerp,
  type ModuloDoMcp,
} from "./ferramenta";

// Módulo "Lojas e Mapas": o cadastro das lojas (clientes/PDVs), o pino de
// cada uma no mapa de campo e as plantas internas com os espaços de gôndola.
// Ler, criar e editar; excluir loja fica na tela (leva plantas, fotos e books
// junto). Desenhar a planta também: é desenho, não dado.

const idDaLoja = z.string().min(1).describe("Id da loja (veja listar_lojas).");

const ORIGEM_DO_PINO: Record<string, string> = {
  MANUAL: "marcado por uma pessoa",
  FOTO: "pelas fotos dos promotores",
  GEOCODED: "pelo endereço",
  OSM: "pelo OpenStreetMap",
  IMPORTED: "pela planilha de importação",
};

const SEM_PINO: Record<string, string> = {
  PENDING: "ainda não localizada",
  QUEUED: "na fila para localizar pelo endereço",
  OK: "sem coordenadas",
  NOT_FOUND: "o endereço não foi achado no mapa",
  FAILED: "falhou ao localizar pelo endereço",
};

const ESTADO_DO_ESPACO = {
  LIVRE: "livre",
  EXECUTADO: "executado",
  PENDENTE: "pendente",
} as const;

const ESTADO_PEDIDO = {
  livre: "LIVRE",
  executado: "EXECUTADO",
  pendente: "PENDENTE",
} as const;

const TIPO_DE_ESPACO: Record<string, string> = {
  GONDOLA: "gôndola",
  ISLAND: "ilha",
  CHECKOUT: "checkout",
  SECTOR: "setor",
  AISLE: "corredor",
  PIN: "ponto",
};

/** Nomes de lojas e indústrias da empresa, para ids que vêm das procedures. */
async function nomes(
  agente: AgenteAutenticado,
  ids: { lojas: string[]; industrias: string[] },
) {
  const organizationId = agente.organizationId;
  const [lojas, industrias] = await Promise.all([
    prisma.store.findMany({
      where: { organizationId, id: { in: ids.lojas } },
      select: { id: true, name: true },
    }),
    prisma.supplier.findMany({
      where: { organizationId, id: { in: ids.industrias } },
      select: { id: true, name: true },
    }),
  ]);
  return {
    loja: new Map(lojas.map((loja) => [loja.id, loja.name])),
    industria: new Map(industrias.map((item) => [item.id, item.name])),
  };
}

const painelDasLojas = ferramenta({
  nome: "painel_das_lojas",
  titulo: "Painel das lojas",
  descricao:
    "Números das lojas: quantas há, quantas ainda sem planta (mapa interno), plantas, fotos de PDV, books (com PDF gerado e sem PDF) e o valor total das ações.",
  tipo: "leitura",
  entrada: {},
  executar: async (_entrada, agente) => {
    const painel = await call(
      storeOverview,
      {},
      { context: contextoDoAgente(agente) },
    );
    return {
      lojas: painel.stores,
      lojasSemPlanta: painel.storesWithoutMap,
      plantas: painel.floorPlans,
      fotosDePdv: painel.pdvPhotos,
      books: painel.books,
      booksComPdfGerado: painel.booksReady,
      booksSemPdf: painel.booksPending,
      valorDasAcoes: painel.actionValueTotal,
      tela: linkDoNerp("/lojas"),
    };
  },
});

const abrirLoja = ferramenta({
  nome: "abrir_loja",
  titulo: "Abrir loja",
  descricao:
    "Cadastro completo de uma loja: endereço, gerente, área, custo mensal, clientes por dia, observações, logo, onde está o pino no mapa (e se é confiável), as plantas internas e os promotores que a atendem.",
  tipo: "leitura",
  entrada: { id: idDaLoja },
  executar: async ({ id }, agente) => {
    const contexto = { context: contextoDoAgente(agente) };
    const [{ store }, { floorPlans }] = await Promise.all([
      call(getStore, { id }, contexto),
      call(listFloorPlan, { storeId: id }, contexto),
    ]);
    // Pino e promotores não estão em `getStore`; o id já foi conferido nele.
    const [pino, promotores] = await Promise.all([
      prisma.store.findFirst({
        where: { id, organizationId: agente.organizationId },
        select: {
          latitude: true,
          longitude: true,
          geoSource: true,
          geoStatus: true,
          geoSampleCount: true,
          geoError: true,
        },
      }),
      prisma.promoterStore.findMany({
        where: { storeId: id, organizationId: agente.organizationId },
        select: {
          member: { select: { id: true, user: { select: { name: true } } } },
        },
      }),
    ]);
    const temPino = pino?.latitude != null && pino.longitude != null;
    return {
      id: store.id,
      nome: store.name,
      codigo: store.code,
      gerente: store.managerName,
      endereco: store.address,
      cidade: store.city,
      uf: store.state,
      observacoes: store.notes,
      ativa: store.isActive,
      areaM2: store.areaM2,
      custoMensal: store.monthlyCost,
      clientesPorDia: store.customersPerDay,
      logo: store.coverImageKey
        ? constructUrl(store.coverImageKey) || null
        : null,
      pino: temPino
        ? {
            latitude: pino.latitude,
            longitude: pino.longitude,
            origem: pino.geoSource
              ? (ORIGEM_DO_PINO[pino.geoSource] ?? pino.geoSource)
              : null,
            // Mesma régua da captura: marcado à mão ou firmado por 3+ fotos.
            confiavel:
              pino.geoSource === "MANUAL" ||
              (pino.geoSource === "FOTO" && pino.geoSampleCount >= 3),
          }
        : null,
      semPinoPorque: temPino
        ? null
        : (pino?.geoError ??
          (pino ? (SEM_PINO[pino.geoStatus] ?? pino.geoStatus) : null)),
      plantas: floorPlans.map((planta) => ({
        id: planta.id,
        nome: planta.name,
        objetos: planta.objectsCount,
        temImagemDeFundo: planta.hasBackground,
        atualizadaEm: planta.updatedAt,
        editar: linkDoNerp(`/lojas/${id}/mapa`),
      })),
      promotores: promotores.map(({ member }) => ({
        membroId: member.id,
        nome: member.user.name,
      })),
      tela: linkDoNerp(`/lojas/${id}`),
    };
  },
});

// Categorias de via do OpenStreetMap: uma avenida vem em dezenas de trechos,
// cada um com CEP e bairro próprios. Estabelecimento NÃO entra aqui — dois
// "Atacadão" na mesma cidade são lojas diferentes.
const EH_VIA =
  /^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service|pedestrian|road)(_link)?$/;

/** "Rua X, Bairro, Teresina, Piauí, Região Nordeste, 64000-000, Brasil" → cidade e o que vem depois, sem CEP. */
function cidadeDoEndereco(endereco: string): string {
  const partes = endereco
    .split(",")
    .map((parte) => parte.trim())
    .filter((parte) => !/^\d{5}-?\d{3}$/.test(parte));
  return partes.slice(-4).join(", ");
}

const buscarLugar = ferramenta({
  nome: "buscar_lugar_no_mapa",
  titulo: "Buscar um lugar no mapa",
  descricao:
    'Procura um endereço ou estabelecimento ("Atacadão Teresina", "Av. Frei Serafim 2000, Teresina") e devolve os candidatos com coordenadas. Use para achar o ponto antes de criar_loja ou corrigir_localizacao_da_loja; mostre os candidatos e deixe a pessoa escolher. Uma rua ou avenida vem num candidato só, com `trechos` quando é longa: aí o ponto é aproximado, peça o número ou um estabelecimento próximo.',
  tipo: "leitura",
  entrada: { busca: z.string().trim().min(3).max(120) },
  executar: async ({ busca }, agente) => {
    const { places } = await call(
      searchMapPlaces,
      { query: busca },
      { context: contextoDoAgente(agente) },
    );
    const lugares: {
      nome: string;
      endereco: string;
      latitude: number;
      longitude: number;
      categoria: string | null;
      supermercado: boolean;
      trechos?: number;
    }[] = [];
    const viaPorChave = new Map<string, (typeof lugares)[number]>();
    for (const lugar of places) {
      const item = {
        nome: lugar.name,
        endereco: lugar.label,
        latitude: lugar.latitude,
        longitude: lugar.longitude,
        categoria: lugar.category,
        supermercado: lugar.isSupermarket,
      };
      if (!lugar.category || !EH_VIA.test(lugar.category)) {
        lugares.push(item);
        continue;
      }
      // Trechos da mesma via na mesma cidade viram um candidato só: o ponto é
      // o do primeiro, e `trechos` avisa que a via é longa — peça o número.
      const chave = `${lugar.name}|${cidadeDoEndereco(lugar.label)}`;
      const existente = viaPorChave.get(chave);
      if (existente) {
        existente.trechos = (existente.trechos ?? 1) + 1;
        continue;
      }
      viaPorChave.set(chave, item);
      lugares.push(item);
    }
    return { lugares };
  },
});

const dadosDaLoja = {
  codigo: z.string().optional().describe("Código da loja no ERP do cliente."),
  gerente: z.string().optional(),
  endereco: z.string().optional().describe("Rua e número."),
  cidade: z.string().optional(),
  uf: z.string().length(2).optional(),
  observacoes: z.string().optional(),
  areaM2: z.number().positive().nullable().optional(),
  custoMensal: z.number().nonnegative().nullable().optional(),
  clientesPorDia: z.number().int().nonnegative().nullable().optional(),
};

const criarLoja = ferramenta({
  nome: "criar_loja",
  titulo: "Cadastrar loja",
  descricao:
    'Cadastra uma loja (cliente/PDV). Sem coordenadas, o NERP acha o ponto pelo endereço; com latitude/longitude (de buscar_lugar_no_mapa), usa o ponto dado. A loja é ligada ao catálogo nacional de lojas quando casa. Se já existir uma loja com o mesmo nome na mesma cidade, não cria outra: devolve a existente. Para uma lista, mostre-a inteira, espere o "sim" e cadastre uma por uma.',
  tipo: "escrita",
  entrada: {
    nome: z.string().min(2),
    ...dadosDaLoja,
    cnpj: z.string().optional().describe("CNPJ do estabelecimento, se houver."),
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
  },
  executar: async (entrada, agente) => {
    const contexto = { context: contextoDoAgente(agente) };
    const mesmo = (
      a: string | null | undefined,
      b: string | null | undefined,
    ) =>
      (a ?? "").trim().toLocaleLowerCase("pt-BR") ===
      (b ?? "").trim().toLocaleLowerCase("pt-BR");
    const { stores } = await call(
      listStore,
      { search: entrada.nome, page: 1, pageSize: 20 },
      contexto,
    );
    const existente = stores.find(
      (loja) =>
        mesmo(loja.name, entrada.nome) &&
        (!entrada.cidade || mesmo(loja.city, entrada.cidade)),
    );
    if (existente) {
      return {
        criada: false,
        id: existente.id,
        nome: existente.name,
        aviso:
          "Já existe uma loja com este nome nesta cidade; nada foi criado.",
      };
    }

    const uf = entrada.uf?.toUpperCase();
    const temPonto =
      entrada.latitude !== undefined && entrada.longitude !== undefined;
    // Sem ponto, o mesmo passo do formulário: geocode do endereço + casamento
    // com o catálogo nacional (o banner "já existe no TradeGram").
    const casamento = temPonto
      ? null
      : await call(
          matchDirectoryStore,
          {
            name: entrada.nome,
            address: entrada.endereco,
            city: entrada.cidade,
            state: uf,
            document: entrada.cnpj,
          },
          contexto,
        );
    const criada = await call(
      createStore,
      {
        name: entrada.nome,
        code: entrada.codigo,
        managerName: entrada.gerente,
        address: entrada.endereco,
        city: entrada.cidade,
        state: uf,
        notes: entrada.observacoes,
        areaM2: entrada.areaM2,
        monthlyCost: entrada.custoMensal,
        customersPerDay: entrada.clientesPorDia,
        latitude: temPonto ? entrada.latitude : casamento?.latitude,
        longitude: temPonto ? entrada.longitude : casamento?.longitude,
        directoryStoreId: casamento?.match?.directoryStoreId ?? null,
        document: entrada.cnpj,
      },
      contexto,
    );
    return {
      criada: true,
      id: criada.id,
      nome: criada.name,
      noMapa: temPonto || Boolean(casamento?.geocoded),
      noCatalogoDeLojas: casamento?.match
        ? { nome: casamento.match.name, cidade: casamento.match.city }
        : null,
      depois:
        temPonto || casamento?.geocoded
          ? null
          : "O endereço não deu um ponto no mapa: ofereça buscar_lugar_no_mapa + corrigir_localizacao_da_loja.",
    };
  },
});

const editarLoja = ferramenta({
  nome: "editar_loja",
  titulo: "Editar loja",
  descricao:
    "Altera o cadastro de uma loja; só os campos enviados mudam. `ativa: false` tira a loja de uso sem apagar o histórico. Mudar o endereço NÃO move o pino: para isso, corrigir_localizacao_da_loja. Mostre o antes e o depois e espere a confirmação.",
  tipo: "idempotente",
  entrada: {
    id: idDaLoja,
    nome: z.string().min(2).optional(),
    ...dadosDaLoja,
    ativa: z.boolean().optional(),
  },
  executar: async (entrada, agente) => {
    await call(
      updateStore,
      {
        id: entrada.id,
        name: entrada.nome,
        code: entrada.codigo,
        managerName: entrada.gerente,
        address: entrada.endereco,
        city: entrada.cidade,
        state: entrada.uf?.toUpperCase(),
        notes: entrada.observacoes,
        areaM2: entrada.areaM2,
        monthlyCost: entrada.custoMensal,
        customersPerDay: entrada.clientesPorDia,
        isActive: entrada.ativa,
      },
      { context: contextoDoAgente(agente) },
    );
    return { id: entrada.id, alterada: true };
  },
});

const corrigirLocalizacao = ferramenta({
  nome: "corrigir_localizacao_da_loja",
  titulo: "Corrigir o pino da loja no mapa",
  descricao:
    'Põe o pino da loja num ponto exato (de buscar_lugar_no_mapa ou dado pela pessoa). Vale como marcado à mão: passa a ser a referência para o alerta "fora da loja" das fotos e nada automático o move depois. Mostre o endereço do ponto e espere a confirmação.',
  tipo: "idempotente",
  entrada: {
    id: idDaLoja,
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
  },
  executar: async (entrada, agente) => {
    await call(setStorePosition, entrada, {
      context: contextoDoAgente(agente),
    });
    return {
      id: entrada.id,
      latitude: entrada.latitude,
      longitude: entrada.longitude,
    };
  },
});

const definirLogoDaLoja = ferramenta({
  nome: "definir_logo_da_loja",
  titulo: "Trocar a logo da loja",
  descricao:
    "Troca a logo/foto de fachada da loja (vira o desenho do pino no mapa). Passe UMA fonte: `imagemUrl`, `arquivo` (a imagem da conversa, no ChatGPT) ou `chave` (de pedir_link_de_envio); ou `remover: true` para tirar a logo.",
  tipo: "idempotente",
  entrada: {
    id: idDaLoja,
    remover: z.boolean().default(false),
    ...FONTE_DA_IMAGEM,
  },
  meta: META_DO_ARQUIVO,
  executar: async (entrada, agente) => {
    const contexto = { context: contextoDoAgente(agente) };
    if (entrada.remover) {
      await call(
        setStoreLogo,
        { id: entrada.id, coverImageKey: null },
        contexto,
      );
      return { id: entrada.id, logo: null };
    }
    exigirUmaFonte(entrada);
    // Confere a loja ANTES de baixar: id errado não deve custar download.
    await call(getStore, { id: entrada.id }, contexto);
    const chave = await chaveDaFonte(entrada, agente);
    await call(
      setStoreLogo,
      { id: entrada.id, coverImageKey: chave },
      contexto,
    );
    return { id: entrada.id, logo: constructUrl(chave) || null };
  },
});

const espacosDaLoja = ferramenta({
  nome: "espacos_das_lojas",
  titulo: "Espaços de gôndola",
  descricao:
    'Espaços negociáveis desenhados nas plantas (gôndolas, ilhas, checkouts...): código, estado (livre, executado, pendente), categoria, indústria e tipo de mídia. Filtre por loja, estado, categoria ou indústria. Responde "quais espaços livres temos na Loja Centro?".',
  tipo: "leitura",
  entrada: {
    lojaId: z.string().optional(),
    estado: z.enum(["livre", "executado", "pendente"]).optional(),
    categoria: z.string().optional(),
    industriaId: z.string().optional(),
    limite: z.number().int().min(1).max(200).default(100),
  },
  executar: async (entrada, agente) => {
    const { items, nextCursor } = await call(
      listSpaces,
      {
        storeId: entrada.lojaId,
        spaceState: entrada.estado ? ESTADO_PEDIDO[entrada.estado] : undefined,
        category: entrada.categoria,
        supplierId: entrada.industriaId,
        limit: entrada.limite,
      },
      { context: contextoDoAgente(agente) },
    );
    const nome = await nomes(agente, {
      lojas: items.map((espaco) => espaco.floorPlan.storeId),
      industrias: items.flatMap((espaco) =>
        espaco.supplierId ? [espaco.supplierId] : [],
      ),
    });
    return {
      haMais: nextCursor !== null,
      espacos: items.map((espaco) => ({
        id: espaco.id,
        codigo: espaco.spaceCode,
        nome: espaco.name,
        tipo: TIPO_DE_ESPACO[espaco.type] ?? espaco.type,
        estado: espaco.spaceState ? ESTADO_DO_ESPACO[espaco.spaceState] : null,
        categoria: espaco.category,
        industria: espaco.supplierId
          ? (nome.industria.get(espaco.supplierId) ?? null)
          : null,
        tipoDeMidia: espaco.mediaType?.name ?? null,
        loja: nome.loja.get(espaco.floorPlan.storeId) ?? null,
        plantaId: espaco.floorPlan.id,
      })),
    };
  },
});

const oportunidadesDeEspaco = ferramenta({
  nome: "oportunidades_de_espaco",
  titulo: "Oportunidades de espaço",
  descricao:
    "O que dá para vender às indústrias: espaços LIVRES agora e espaços com negociação fechada que VENCE nos próximos dias (padrão 30). Filtre por loja.",
  tipo: "leitura",
  entrada: {
    lojaId: z.string().optional(),
    dias: z.number().int().min(1).max(365).default(30),
  },
  executar: async (entrada, agente) => {
    const { vacant, expiring } = await call(
      listOpportunities,
      { storeId: entrada.lojaId, horizonDays: entrada.dias },
      { context: contextoDoAgente(agente) },
    );
    const nome = await nomes(agente, {
      lojas: [...vacant, ...expiring].map((espaco) => espaco.storeId),
      industrias: expiring.flatMap((espaco) =>
        espaco.supplierId ? [espaco.supplierId] : [],
      ),
    });
    const espaco = (item: (typeof vacant)[number]) => ({
      id: item.mapObjectId,
      codigo: item.spaceCode,
      nome: item.name,
      tipo: TIPO_DE_ESPACO[item.type] ?? item.type,
      categoria: item.category,
      loja: nome.loja.get(item.storeId) ?? null,
    });
    return {
      livres: vacant.map(espaco),
      vencendo: expiring.map((item) => ({
        ...espaco(item),
        industria: item.supplierId
          ? (nome.industria.get(item.supplierId) ?? null)
          : null,
        venceEm: item.endDate,
      })),
    };
  },
});

const pdfDaPlanta = ferramenta({
  nome: "pdf_da_planta",
  titulo: "PDF da planta da loja",
  descricao:
    "Gera o PDF de uma planta (mapa interno) da loja, com os espaços e legendas, e devolve o link do arquivo. Ids das plantas em abrir_loja.",
  tipo: "escrita",
  entrada: { plantaId: z.string().min(1) },
  executar: async ({ plantaId }, agente) => {
    const { key } = await call(
      exportFloorPlanPdf,
      { floorPlanId: plantaId },
      { context: contextoDoAgente(agente) },
    );
    return { plantaId, pdf: constructUrl(key) || null };
  },
});

export const MODULO_LOJAS: ModuloDoMcp = {
  id: "lojas",
  pagina: "lojas",
  instrucoes: `Módulo "Lojas e Mapas": as lojas (clientes/PDVs) da empresa, o pino de cada uma no mapa de campo e as plantas internas com os espaços de gôndola.
- Ache com listar_lojas; detalhes, pino, plantas e promotores em abrir_loja. painel_das_lojas dá os números gerais.
- criar_loja acha o ponto pelo endereço e não duplica nome+cidade. Para pôr ou corrigir o pino: buscar_lugar_no_mapa → a pessoa escolhe → corrigir_localizacao_da_loja.
- editar_loja muda o cadastro (inclusive desativar); mudar o endereço não move o pino.
- Espaços: espacos_das_lojas e oportunidades_de_espaco (livres e contratos vencendo); pdf_da_planta entrega a planta em PDF.
- Antes de criar_loja, editar_loja, corrigir_localizacao_da_loja ou definir_logo_da_loja: mostre o que muda e espere a confirmação.
- Excluir loja e desenhar a planta não são feitos por aqui: mande o link da tela.`,
  ferramentas: [
    painelDasLojas,
    listarLojas,
    abrirLoja,
    buscarLugar,
    criarLoja,
    editarLoja,
    corrigirLocalizacao,
    definirLogoDaLoja,
    pedirLinkDeEnvio,
    espacosDaLoja,
    oportunidadesDeEspaco,
    pdfDaPlanta,
  ],
};
