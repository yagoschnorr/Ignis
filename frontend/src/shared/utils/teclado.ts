import type { KeyboardEvent } from "react";

/**
 * Teclado nas linhas clicáveis de uma tabela (handoff 7.2): ↑ e ↓ andam entre
 * as linhas, Enter (ou espaço) abre. Use no onKeyDown de cada <tr tabIndex={0}>.
 */
export function teclarNaLinha(evento: KeyboardEvent<HTMLTableRowElement>, abrir: () => void): void {
  const linha = evento.currentTarget;
  if (evento.key === "Enter" || evento.key === " ") abrir();
  else if (evento.key === "ArrowDown") (linha.nextElementSibling as HTMLElement | null)?.focus();
  else if (evento.key === "ArrowUp") (linha.previousElementSibling as HTMLElement | null)?.focus();
  else return;
  evento.preventDefault(); // as setas não rolam o painel junto
}
