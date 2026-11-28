/**
 * Classes fixas do coroplético (handoff 4.2). Fixas para que relatórios de
 * períodos diferentes possam ser comparados. Limites inclusivos:
 * 1–25, 26–100, 101–250, 251–500, 501–1.000 e mais de 1.000.
 */
export const LIMITES = [25, 100, 250, 500, 1000] as const;

/** -1 = sem focos; 0 a 5 = classes 1 a 6. */
export function classe(focos: number): number {
  if (focos <= 0) return -1;
  const indice = LIMITES.findIndex((limite) => focos <= limite);
  return indice === -1 ? LIMITES.length : indice;
}

/** Token CSS da cor de cada classe (o valor vem do tokens.css). */
export const TOKENS_CLASSES = [
  "--map-c1",
  "--map-c2",
  "--map-c3",
  "--map-c4",
  "--map-c5",
  "--map-c6",
] as const;

export function tokenDaClasse(focos: number): string {
  const indice = classe(focos);
  return indice === -1 ? "--map-sem-focos" : (TOKENS_CLASSES[indice] ?? "--map-c6");
}

/** Faixa por extenso (legenda vertical e popup). */
export const FAIXAS = [
  "1 – 25",
  "26 – 100",
  "101 – 250",
  "251 – 500",
  "501 – 1.000",
  "Mais de 1.000",
] as const;

/** Faixa curta (legenda horizontal). */
export const FAIXAS_CURTAS = [
  "1–25",
  "26–100",
  "101–250",
  "251–500",
  "501–1 mil",
  "> 1 mil",
] as const;

/** "Classe 6 · mais de 1.000" (popup). Sem focos: null. */
export function descricaoDaClasse(focos: number): string | null {
  const indice = classe(focos);
  if (indice === -1) return null;
  const faixa = FAIXAS[indice] ?? "";
  return `Classe ${indice + 1} · ${faixa.charAt(0).toLowerCase()}${faixa.slice(1)}`;
}
