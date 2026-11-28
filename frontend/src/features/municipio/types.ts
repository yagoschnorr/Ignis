// Tipos da feature "municipio". Os dados vêm do resultado do pedido (C-6.3),
// passados pelo app/: esta feature não chama a API.

export interface DetalheDoMunicipio {
  cod_ibge: string;
  nome: string;
  total_focos: number;
  /** { "2024-01": 3, ... }: todos os meses do período, no horário de Belém. */
  focos_por_mes: Record<string, number>;
  /** PNG gerado pelo processamento, link pré-assinado (15 min). */
  mapa_url: string;
}
