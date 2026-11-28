// Feature "resultado" (4B.4): métricas, ranking e downloads (tela 5).
// ÚNICA porta de entrada da feature (RG-4B.1).
export { PainelResultado } from "./components/PainelResultado";
export type { PedidoDoResultado } from "./components/PainelResultado";
export { useResultado } from "./hooks/useResultado";
export type { ResultadoDoHook, SituacaoResultado } from "./hooks/useResultado";
export { posicaoNoRanking } from "./ranking";
export type { MunicipioDoResultado, Resultado } from "./types";
