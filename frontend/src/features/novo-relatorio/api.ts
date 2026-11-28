// Chamadas à API da feature "novo-relatorio" (C-6.1). Toda chamada usa requisitar() (C-8).
import { requisitar } from "@/shared/api";
import type { NovoPedido, PedidoCriado } from "./types";

/**
 * POST /relatorios com a Idempotency-Key. requisitar() repete a MESMA chave em
 * todas as tentativas: se a primeira chegou ao servidor e só a resposta se
 * perdeu, a repetição devolve o mesmo pedido em vez de criar outro.
 */
export function criarPedido(corpo: NovoPedido, idempotencyKey: string): Promise<PedidoCriado> {
  return requisitar<PedidoCriado>("/relatorios", { metodo: "POST", corpo, idempotencyKey });
}
