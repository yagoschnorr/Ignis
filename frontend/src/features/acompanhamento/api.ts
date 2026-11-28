// Chamadas à API da feature "acompanhamento". Toda chamada usa requisitar() (C-8).
import { requisitar } from "@/shared/api";
import type { Pedido } from "./types";

/** GET /relatorios/{id}: leitura FORTE no DynamoDB (C-9), sempre a situação mais recente. */
export function buscarPedido(pedidoId: string, sinal?: AbortSignal): Promise<Pedido> {
  return requisitar<Pedido>(`/relatorios/${encodeURIComponent(pedidoId)}`, { sinal });
}
