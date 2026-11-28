/**
 * Ranking dos municípios (handoff 2.10): do que tem mais focos para o que tem
 * menos; empate fica na MESMA posição, em ordem alfabética.
 * Só ordena os totais que o processamento calculou: não conta focos.
 */
import type { MunicipioDoResultado } from "./types";

export interface LinhaDoRanking extends MunicipioDoResultado {
  posicao: number;
}

export function montarRanking(municipios: MunicipioDoResultado[]): LinhaDoRanking[] {
  const ordenados = [...municipios].sort(
    (a, b) => b.total_focos - a.total_focos || a.nome.localeCompare(b.nome, "pt-BR"),
  );
  // Posição = 1 + quantos municípios têm MAIS focos (empate não pula para o próximo).
  return ordenados.map((municipio) => ({
    ...municipio,
    posicao: 1 + ordenados.filter((outro) => outro.total_focos > municipio.total_focos).length,
  }));
}

/** Posição de um município no ranking do resultado (null se não estiver nele). */
export function posicaoNoRanking(
  municipios: MunicipioDoResultado[],
  codIbge: string,
): number | null {
  return montarRanking(municipios).find((linha) => linha.cod_ibge === codIbge)?.posicao ?? null;
}
