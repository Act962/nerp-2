// Adapter do galpão espelhado do ERP do cliente (spec wms-p2a). O sync do ERP grava nas mesmas tabelas do WMS com
// `source = ERP` (upsert por `externalId`); a leitura é a mesma do galpão nativo, que já devolve a origem e as
// capacidades. Comandos: nenhum. O NERP nunca escreve no ERP do cliente.
import type { GalpaoLeitura } from "../../ports/galpao-leitura";
import { leituraNativa } from "../nativo";

export function leituraDoEspelho(organizationId: string): GalpaoLeitura {
  return leituraNativa(organizationId);
}
