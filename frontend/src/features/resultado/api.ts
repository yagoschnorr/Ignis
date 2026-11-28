// Chamadas à API da feature "resultado" (C-6.3). Toda chamada usa requisitar() (C-8).
import { requisitar } from "@/shared/api";
import type { Resultado } from "./types";

export function buscarResultado(pedidoId: string, sinal?: AbortSignal): Promise<Resultado> {
  return requisitar<Resultado>(`/relatorios/${encodeURIComponent(pedidoId)}/resultado`, { sinal });
}
