// Tipos da feature "historico". Espelham C-6.6 (docs/specs/00-contratos.md).
import type { StatusPedido } from "@/shared/api";

export interface ItemDoHistorico {
  pedido_id: string;
  status: StatusPedido;
  data_inicio: string;
  data_fim: string;
  criado_em: string;
  duracao_s: number | null;
}

/** GET /relatorios (C-6.6): leitura EVENTUAL, pode faltar o pedido recém-criado. */
export interface Historico {
  itens: ItemDoHistorico[];
  leitura: "eventual";
}
