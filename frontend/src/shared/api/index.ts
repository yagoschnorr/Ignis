// Porta de entrada do cliente HTTP: as features importam daqui ("@/shared/api").
export {
  CANCELADO,
  ErroApi,
  ESPERAS_MS,
  PRAZO_ESGOTADO,
  PRAZO_MS,
  requisitar,
  SEM_CONEXAO,
  TENTATIVAS,
} from "./cliente";
export type { Dependencias, OpcoesRequisicao } from "./cliente";
export type { ErroDaApi, StatusPedido } from "./tipos";
