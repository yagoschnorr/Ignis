// Feature "mapa" (4B.2): mapa do Pará, coroplético, focos, legenda e popup.
// ÚNICA porta de entrada da feature (RG-4B.1): outras partes importam daqui.
export { classe, descricaoDaClasse, FAIXAS, tokenDaClasse } from "./classes";
export { CartaoMapaPublico } from "./components/CartaoMapaPublico";
export { MapaPara } from "./components/MapaPara";
export { useMapaDoPedido } from "./hooks/useMapaDoPedido";
export type { SituacaoMapaDoPedido } from "./hooks/useMapaDoPedido";
export { INTERVALO_ATUALIZACAO_MS, useMapaPublico } from "./hooks/useMapaPublico";
export type { SituacaoMapaPublico } from "./hooks/useMapaPublico";
export type { DadosDoMapa, EstadoCarga, MapaDoPedido, MapaPublico, SituacaoPainel } from "./types";
