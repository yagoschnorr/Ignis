// Chamadas à API da feature "historico" (C-6.6). Toda chamada usa requisitar() (C-8).
import { requisitar } from "@/shared/api";
import type { Historico } from "./types";

export const LIMITE_HISTORICO = 20;

export function buscarHistorico(sinal?: AbortSignal): Promise<Historico> {
  return requisitar<Historico>(`/relatorios?limite=${LIMITE_HISTORICO}`, { sinal });
}
