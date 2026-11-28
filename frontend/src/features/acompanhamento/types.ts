// Tipos da feature "acompanhamento". Espelham C-6.2 (docs/specs/00-contratos.md);
// uma mudança em C-6 muda estes tipos no mesmo commit (RG-4B.3).
import type { StatusPedido } from "@/shared/api";

/** Último município concluído numa zona (C-3, campo zonas). */
export interface ZonaDoPedido {
  instancia_id: string;
  cod_ibge: string;
  nome: string;
  /** Quando o município foi concluído (ISO 8601 UTC). */
  em: string;
}

/** Zona e total de cada município concluído (C-3, campo municipios; D-4B3.3). */
export interface MunicipioConcluido {
  az: string;
  total_focos: number;
}

/** GET /relatorios/{id} (C-6.2). */
export interface Pedido {
  pedido_id: string;
  status: StatusPedido;
  data_inicio: string;
  data_fim: string;
  satelite: string;
  criado_em: string;
  processando_em: string | null;
  concluido_em: string | null;
  duracao_s: number | null;
  progresso: { concluidos: number; total: number };
  municipios_concluidos: string[];
  municipios: Record<string, MunicipioConcluido>;
  zonas: Record<string, ZonaDoPedido>;
  erro: { codigo: string; detalhe: string; cod_ibge: string | null } | null;
  /** Relógio do servidor: base de "há N s", sem depender do relógio do navegador. */
  servidor_agora: string;
  leitura: "forte";
}
