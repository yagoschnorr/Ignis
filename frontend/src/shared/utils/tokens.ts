/**
 * Lê o valor de um token CSS (ex.: "--map-c1") para usar em JavaScript.
 *
 * O Leaflet recebe cores como texto nas opções dos polígonos e pontos; em vez
 * de repetir "#fff1a8" no código (proibido pela RG-4B.2), o mapa lê o valor do
 * próprio tokens.css carregado na página.
 */
const cache = new Map<string, string>();

export function lerToken(nome: string): string {
  const guardado = cache.get(nome);
  if (guardado !== undefined) return guardado;
  const valor = getComputedStyle(document.documentElement).getPropertyValue(nome).trim();
  if (valor) cache.set(nome, valor); // vazio = CSS ainda não carregou (ou teste): não guarda
  return valor;
}
