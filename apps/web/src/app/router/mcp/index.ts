import {
  criarChaveDeAgente,
  desconectarAgente,
  listarAgentes,
  resumoDaConexao,
  revogarChaveDeAgente,
} from "./agentes";
import {
  alterarImportacaoDoToken,
  criarTokenDoMcp,
  listarTokensDoMcp,
  revogarTokenDoMcp,
} from "./tokens";

export const mcpRoutes = {
  tokens: {
    listar: listarTokensDoMcp,
    criar: criarTokenDoMcp,
    revogar: revogarTokenDoMcp,
    alterarImportacao: alterarImportacaoDoToken,
  },
  agentes: {
    resumoDaConexao,
    listar: listarAgentes,
    desconectar: desconectarAgente,
    criarChave: criarChaveDeAgente,
    revogarChave: revogarChaveDeAgente,
  },
};
