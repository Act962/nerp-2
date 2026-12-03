// O MCP do NERP é a porta de entrada de agentes de IA (Claude, Cursor, o
// próprio Astro no futuro). Cada habilidade dele é um escopo: o token só ganha
// as ferramentas dos escopos que recebeu. Mapear só LÊ o banco do ERP;
// importar GRAVA no cadastro do NERP — por isso são escopos separados: um
// token pode explorar e mapear sem nunca poder escrever nada.
//
// Arquivo puro: o servidor e a tela de tokens leem as mesmas constantes.

export const CAMINHO_DO_MCP = "/api/mcp";

// Telas do OAuth dos agentes. O Better Auth manda o pedido assinado para elas;
// a de login é uma rota que devolve a pessoa ao /login do app e, depois,
// reabre a autorização.
export const ROTA_DE_LOGIN_DO_AGENTE = "/api/agentes/entrar";
export const PAGINA_DE_EMPRESA = "/conectar-agente/empresa";
export const PAGINA_DE_CONSENTIMENTO = "/conectar-agente";

/**
 * O token do agente mora na tabela de terminais (`Device`), com plataforma
 * própria: tem hash, escopos, revogação e "visto por último" de graça, e a
 * autenticação Bearer (`verifyDeviceAuth`) já revalida a cada chamada se o
 * usuário continua na organização. A tela de terminais do desktop filtra esta
 * plataforma para não listar agente como caixa.
 */
export const PLATAFORMA_DO_AGENTE = "agente-ia";

export const ESCOPO_MAPEAMENTO = "mcp:mapeamento";
export const ESCOPO_IMPORTACAO = "mcp:importacao";

/**
 * Os módulos do NERP (Book de PDV e os que vierem): o que o agente pode fazer
 * em cada um é decidido pela permissão de página do membro, reconferida a cada
 * chamada — não pelo token. É o escopo das conexões OAuth e das chaves criadas
 * na aba Agentes de IA.
 */
export const ESCOPO_MODULOS = "mcp:modulos";

export const ESCOPOS_DO_MCP = [
  ESCOPO_MAPEAMENTO,
  ESCOPO_IMPORTACAO,
  ESCOPO_MODULOS,
] as const;
export type EscopoDoMcp = (typeof ESCOPOS_DO_MCP)[number];

export const ROTULO_DO_ESCOPO: Record<EscopoDoMcp, string> = {
  [ESCOPO_MAPEAMENTO]: "Mapear o banco do ERP",
  [ESCOPO_IMPORTACAO]: "Importar dados para o NERP",
  [ESCOPO_MODULOS]: "Usar os módulos do NERP com as suas permissões",
};
