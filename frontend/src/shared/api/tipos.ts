/**
 * Tipos compartilhados que espelham o contrato C-6 (docs/specs/00-contratos.md).
 * Uma mudança em C-6 muda estes tipos no mesmo commit (RG-4B.3).
 * Os tipos de cada resposta ficam no types.ts da feature que a usa.
 */

/** Estados do pedido (C-2). */
export type StatusPedido = "RECEBIDO" | "PROCESSANDO" | "CONSOLIDANDO" | "CONCLUIDO" | "FALHOU";

/** Corpo de erro de qualquer endpoint (C-6). */
export interface ErroDaApi {
  codigo: string;
  detalhe: string;
}
