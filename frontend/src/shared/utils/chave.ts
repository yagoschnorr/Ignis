/**
 * Idempotency-Key nova (RF-4B3.2): um UUID versão 4 em texto.
 *
 * Não usa crypto.randomUUID(): o navegador só oferece essa função em página
 * segura (HTTPS ou localhost). Pelo ALB a página é HTTP, a função não existe e
 * o envio do pedido quebrava. crypto.getRandomValues() existe em qualquer página
 * e dá os mesmos 16 bytes aleatórios; aqui só montamos o texto do UUID.
 */
export function novaChaveIdempotencia(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  // Marcas do UUID v4 (RFC 9562): versão 4 no byte 6 e variante "10" no byte 8.
  // "?? 0" só satisfaz o TypeScript: o array tem 16 posições, então os índices existem.
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
