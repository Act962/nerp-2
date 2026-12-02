// Adapter do galpão do próprio NERP (spec wms-p2a): lê e grava nas tabelas do WMS do NERP.
import type { GalpaoComandos } from "../../ports/galpao-comandos";
import type { GalpaoLeitura } from "../../ports/galpao-leitura";
import {
  criarAreasQueFaltam,
  proporAreasQueFaltam,
  salvarAreas,
} from "./areas-comandos";
import { definirPicking, sugerirEnderecos } from "./picking-comandos";
import { moverPortaPaletes } from "./porta-paletes-posicao";
import { enderecar, moverLote } from "./enderecamento";
import type { EscopoNativo } from "./escopo";
import { loadWarehouse } from "./ler-galpao";
import {
  aprovarDescarte,
  cancelarOcorrencia,
  pedirDescarte,
  recuperarOcorrencia,
  registrarDevolucao,
  registrarOcorrencia,
} from "./ocorrencias-comandos";
import {
  cancelarTarefa,
  concluirTarefa,
  devolverTarefa,
  gerarSeparacao,
  lerEndereco,
  pegarTarefa,
} from "./tarefas-comandos";
import { loadWarehouseVersion } from "./versao";

export function leituraNativa(organizationId: string): GalpaoLeitura {
  return {
    lerGalpao: (floorPlanId) => loadWarehouse(organizationId, floorPlanId),
    lerVersao: (floorPlanId) =>
      loadWarehouseVersion(organizationId, floorPlanId),
  };
}

export function comandosNativos(escopo: EscopoNativo): GalpaoComandos {
  return {
    enderecar: (input) => enderecar(escopo, input),
    moverLote: (input) => moverLote(escopo, input),
    registrarOcorrencia: (input) => registrarOcorrencia(escopo, input),
    pedirDescarte: (occurrenceId) => pedirDescarte(escopo, occurrenceId),
    aprovarDescarte: (occurrenceId, note) =>
      aprovarDescarte(escopo, occurrenceId, note),
    recuperarOcorrencia: (occurrenceId, note, toShelfId) =>
      recuperarOcorrencia(escopo, occurrenceId, note, toShelfId),
    cancelarOcorrencia: (occurrenceId) =>
      cancelarOcorrencia(escopo, occurrenceId),
    registrarDevolucao: (input) => registrarDevolucao(escopo, input),
    gerarSeparacao: (deliveryLoadId) => gerarSeparacao(escopo, deliveryLoadId),
    pegarTarefa: (taskId) => pegarTarefa(escopo, taskId),
    lerEndereco: (taskId, address) => lerEndereco(escopo, taskId, address),
    concluirTarefa: (input) => concluirTarefa(escopo, input),
    devolverTarefa: (taskId) => devolverTarefa(escopo, taskId),
    cancelarTarefa: (taskId) => cancelarTarefa(escopo, taskId),
    salvarAreas: (floorPlanId, mudancas) =>
      salvarAreas(escopo, floorPlanId, mudancas),
    moverPortaPaletes: (floorPlanId, movimentos) =>
      moverPortaPaletes(escopo, floorPlanId, movimentos),
    criarAreasQueFaltam: (floorPlanId) =>
      criarAreasQueFaltam(escopo, floorPlanId),
    proporAreasQueFaltam: (floorPlanId) =>
      proporAreasQueFaltam(escopo, floorPlanId),
    sugerirEnderecos: (floorPlanId, productId, quantity) =>
      sugerirEnderecos(escopo, floorPlanId, productId, quantity),
    definirPicking: (input) => definirPicking(escopo, input),
  };
}
