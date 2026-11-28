// Tipos da feature "resultado". Espelham C-6.3 (docs/specs/00-contratos.md);
// uma mudança em C-6 muda estes tipos no mesmo commit (RG-4B.3).

export interface MunicipioDoResultado {
  cod_ibge: string;
  nome: string;
  total_focos: number;
  /** { "2024-01": 3, ... }: todos os meses do período, no horário de Belém. */
  focos_por_mes: Record<string, number>;
  /** PNG do município, link pré-assinado (15 min). */
  mapa_url: string;
}

/** GET /relatorios/{id}/resultado (C-6.3). */
export interface Resultado {
  pedido_id: string;
  data_inicio: string;
  data_fim: string;
  duracao_s: number;
  total_focos: number;
  municipios_com_focos: number;
  /** Do que tem mais focos para o que tem menos. */
  municipios: MunicipioDoResultado[];
  links: { csv: string; json: string; mapa_para: string };
  links_expiram_em: string;
}
