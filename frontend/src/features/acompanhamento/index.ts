// Feature "acompanhamento" (4B.3): progresso, cartões de zona e consulta periódica (telas 3 e 4).
// ÚNICA porta de entrada da feature (RG-4B.1).
export {
  idCurto,
  PainelAcompanhamento,
  tituloDoPeriodo,
  zonasPausandoOPedido,
  zonasSemResposta,
} from "./components/PainelAcompanhamento";
export { INTERVALO_CONSULTA_MS, useAcompanhamento } from "./hooks/useAcompanhamento";
export type { SituacaoAcompanhamento } from "./hooks/useAcompanhamento";
export type { MunicipioConcluido, Pedido, ZonaDoPedido } from "./types";
