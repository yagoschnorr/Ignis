import type { ErroApi } from "@/shared/api";

/** Código técnico pequeno do aviso de erro (handoff 2.15): "HTTP 503 · 3ª tentativa". */
export function codigoTecnico(erro: ErroApi): string {
  const origem = erro.status
    ? `HTTP ${erro.status}`
    : erro.codigo === "prazo_esgotado"
      ? "Tempo esgotado"
      : "Sem conexão";
  return `${origem} · ${erro.tentativas}ª tentativa`;
}
