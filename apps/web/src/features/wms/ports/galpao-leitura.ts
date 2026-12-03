// Porta de leitura do galpão (spec wms-p2a). Quem lê (tela do WMS, Órbita Station) não sabe se o galpão é do próprio
// NERP ou espelho do ERP do cliente: recebe sempre o Galpão v1.
import type { GalpaoV1, GalpaoV1Versao } from "../domain/galpao-v1";

export interface GalpaoLeitura {
  lerGalpao(floorPlanId: string): Promise<GalpaoV1 | null>;
  /** "O galpão mudou?": só datas e contagens. */
  lerVersao(floorPlanId: string): Promise<GalpaoV1Versao | null>;
}
