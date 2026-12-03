import "server-only";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  ESCOPO_IMPORTACAO,
  ESCOPO_MAPEAMENTO,
  ESCOPO_MODULOS,
} from "../escopos";
import { type AgenteAutenticado, podeAbrirPagina } from "./autenticar";
import { registrarImportacao } from "./habilidades/importacao";
import { registrarMapeamento } from "./habilidades/mapeamento";
import { MODULO_BOOKS } from "./modulos/books";
import { MODULO_CALENDARIO } from "./modulos/calendario";
import { MODULO_FORNECEDORES } from "./modulos/fornecedores";
import { MODULO_ESTOQUE } from "./modulos/estoque";
import { MODULO_LOJAS } from "./modulos/lojas";
import { MODULO_PRECOS } from "./modulos/precos";
import { MODULO_PRODUTOS } from "./modulos/produtos";
import {
  MODULO_APP_PROMOTOR,
  MODULO_MAPA_DE_CAMPO,
  MODULO_PROMOTORES,
} from "./modulos/promotores";
import {
  linkDoNerp,
  type ModuloDoMcp,
  registrarModulo,
} from "./modulos/ferramenta";

// O servidor MCP do NERP, montado a cada requisição (modo sem sessão) só com
// o que o agente pode exercer. Dois tipos de conteúdo:
// - módulos do NERP (`modulos/`): ferramentas sobre as procedures da tela,
//   liberadas pela permissão de página do membro. Módulo novo = um arquivo em
//   `modulos/` + uma linha em MODULOS.
// - habilidades do banco do ERP (`habilidades/`): mapear e importar, com
//   escopo próprio na chave.

const MODULOS: readonly ModuloDoMcp[] = [
  MODULO_BOOKS,
  MODULO_FORNECEDORES,
  MODULO_LOJAS,
  MODULO_CALENDARIO,
  MODULO_PROMOTORES,
  MODULO_APP_PROMOTOR,
  MODULO_MAPA_DE_CAMPO,
  MODULO_PRODUTOS,
  MODULO_ESTOQUE,
  MODULO_PRECOS,
];

const INSTRUCOES_GERAIS = `Você está conectado ao NERP, ERP de varejo e trade marketing (pt-BR), em nome de uma pessoa e numa empresa dela. Você só vê e faz o que ela pode fazer na tela.
- Responda em português e fale a língua do negócio (book, PDV, indústria, loja, promotor), não a do banco de dados.
- Ids vêm das ferramentas de listar: nunca invente um.
- Antes de qualquer ferramenta que grava, mostre ao usuário o que vai mudar e espere a confirmação dele nesta conversa.
- Os resultados trazem links para as telas do NERP: ofereça-os quando a pessoa quiser conferir ou fazer algo que você não faz (como excluir).`;

const INSTRUCOES = `Este servidor ajuda a ligar o NERP ao sistema que o cliente já usa (hoje, o banco Oracle do ERP Winthor; no futuro, outros bancos).

Habilidade "mapeamento": descobrir no banco do ERP de onde vêm os dados de cada tipo do NERP (produto, estoque, categoria, cliente, preço, promoção) e gravar esse mapeamento. O mapeamento só descreve a origem — o banco do ERP é sempre lido em modo somente-leitura, nada é escrito nele.

Como trabalhar:
- Responda em português e explique as escolhas em linguagem de negócio (ex.: "PCPRODUT é o cadastro de produtos").
- Nunca invente nome de tabela ou coluna: confira com descrever_tabela antes de usar.
- Num ERP desconhecido, não presuma pelo nome: ache candidatas com buscar_colunas e confirme o conteúdo com perfilar_coluna (formatos, % preenchido, valores comuns) e amostrar_tabela.
- O nome engana: no Winthor o "código auxiliar" pode ser o EAN ou o próprio código do produto repetido; o estoque gerencial inclui reservado e bloqueado; "BLOQUEIO" é crédito, não inatividade. Use as conversões (ex.: só código de barras válido, só dígitos) e os campos certos.
- No Winthor as tabelas padrão começam com PC (PCPRODUT, PCCLIENT, PCEST, PCPEDC, PCPEDI) e as ligações quase nunca são declaradas: use ligacoes_entre_tabelas, que infere pelo nome da coluna.
- Tabela com mais de 1 milhão de linhas só pode ser lida com filtro ou janela na primeira coluna de um índice.
- Antes de salvar_mapeamento: validar, testar com um código real e pedir a confirmação do usuário.
Para um roteiro passo a passo, use o prompt "mapear_banco".`;

const INSTRUCOES_DA_IMPORTACAO = `

Habilidade "importação": subir produto, estoque e cliente do ERP para o cadastro do NERP, pelo mapeamento salvo. Esta habilidade GRAVA no NERP (o ERP continua só lido).
- Sempre simular_importacao antes, mostrar o resultado e só chamar importar com a confirmação do usuário, tipo a tipo.
- Ordem: produto → estoque → cliente. Produto e cliente vão em lotes (siga o 'proximo' até acabar); estoque vai numa chamada só.
- O ERP só preenche o que está vazio no NERP; o que o usuário já cadastrou não é sobrescrito.
Roteiro: prompt "importar_dados".`;

export function modulosDoAgente(agente: AgenteAutenticado): ModuloDoMcp[] {
  if (!agente.habilidades.includes(ESCOPO_MODULOS)) return [];
  return MODULOS.filter((modulo) => podeAbrirPagina(agente, modulo.pagina));
}

export function criarServidorMcp(agente: AgenteAutenticado): McpServer {
  const mapeia = agente.habilidades.includes(ESCOPO_MAPEAMENTO);
  const importa = agente.habilidades.includes(ESCOPO_IMPORTACAO);
  const modulos = modulosDoAgente(agente);

  const trechos = [INSTRUCOES_GERAIS];
  for (const modulo of modulos) trechos.push(modulo.instrucoes);
  if (mapeia)
    trechos.push(INSTRUCOES + (importa ? INSTRUCOES_DA_IMPORTACAO : ""));
  if (modulos.length === 0 && !mapeia) {
    trechos.push(
      "Esta pessoa ainda não tem acesso, nesta empresa, a nenhum módulo que o NERP abre para agentes. Peça a um administrador a permissão do módulo (ex.: Book de PDV, Fornecedores, Lojas e Mapas, Calendário de Ações, Vínculos de Promotores, App Promotor, Mapa de Campo, Produtos, Estoque, Tabelas de preço).",
    );
  }

  const servidor = new McpServer(
    { name: "nerp", title: "NERP", version: "1.1.0" },
    { instructions: trechos.join("\n\n") },
  );
  // Sempre presente: o agente sabe em nome de quem e em qual empresa está,
  // e o servidor nunca fica sem ferramenta (o que vira "Method not found").
  servidor.registerTool(
    "conta_conectada",
    {
      title: "Conta e empresa conectadas",
      description:
        "Em nome de quem você age, em qual empresa do NERP e quais módulos estão liberados para esta pessoa. Use quando o usuário perguntar o que você pode fazer no NERP ou se algo parecer fora de alcance.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    () => {
      const conta = {
        pessoa: { nome: agente.usuario.name, email: agente.usuario.email },
        empresa: { id: agente.org.id, nome: agente.org.name },
        conectadoPor:
          agente.credencial.tipo === "conexao"
            ? "conexão OAuth"
            : "chave de acesso",
        modulos: modulos.map((modulo) => modulo.id),
        bancoDoErp: mapeia,
        gerenciarAgentes: linkDoNerp("/configuracoes?aba=agentes"),
      };
      return {
        content: [{ type: "text", text: JSON.stringify(conta) }],
        structuredContent: conta,
      };
    },
  );
  const registradas = new Set<string>();
  for (const modulo of modulos) {
    registrarModulo(servidor, modulo, agente, registradas);
  }
  if (mapeia) registrarMapeamento(servidor, agente);
  if (importa) registrarImportacao(servidor, agente);
  return servidor;
}
