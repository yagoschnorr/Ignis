// Feature "novo-relatorio" (4B.3): formulário de período e envio do pedido (telas 2 e 8a).
// ÚNICA porta de entrada da feature (RG-4B.1).
export { criarPedidoComChaveNova } from "./api";
export { PainelNovoRelatorio } from "./components/PainelNovoRelatorio";
export type { NovoPedido, PedidoCriado } from "./types";
