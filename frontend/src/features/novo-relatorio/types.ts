// Tipos da feature "novo-relatorio". Espelham C-6.1 (docs/specs/00-contratos.md).
import type { StatusPedido } from "@/shared/api";

/** Corpo do POST /relatorios: datas AAAA-MM-DD no horário de Belém, inclusivas. */
export interface NovoPedido {
  data_inicio: string;
  data_fim: string;
  satelite: "referencia";
}

/** O que esta feature usa da resposta do POST (o pedido completo é o de C-6.2). */
export interface PedidoCriado {
  pedido_id: string;
  status: StatusPedido;
}

/** Mensagem de erro de cada campo, quando houver. */
export interface ErrosDoPeriodo {
  inicio?: string;
  fim?: string;
}
