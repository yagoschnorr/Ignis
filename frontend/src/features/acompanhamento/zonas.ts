/**
 * Regras das zonas de disponibilidade durante o pedido (RF-4B3.3 e RF-4B3.4).
 * Funções puras: recebem o pedido de C-6.2 e não chamam a API.
 */
import { segundosEntre } from "@/shared/utils";
import type { Pedido } from "./types";

/**
 * Uma zona fica "sem resposta" quando passa mais que isto sem concluir município,
 * com o pedido em PROCESSANDO (RF-4B3.4). As tarefas dela voltam para a fila em
 * até 30 s (visibility timeout, C-4), e a outra zona assume.
 */
export const LIMITE_SEM_RESPOSTA_S = 15;

/**
 * Visibility timeout da fila de tarefas (C-4): as tarefas que a zona parada
 * estava fazendo voltam para a fila em até 30 s depois da última renovação.
 * Passados 15 s + 30 s = 45 s sem notícia, elas já voltaram e a outra zona
 * assumiu: o pedido deixa de estar "pausado" (handoff, tela 4).
 */
export const TEMPO_REALOCACAO_S = 30;

/** Zonas que aparecem no pedido, em ordem ("us-east-1a" antes de "us-east-1b"). */
export function zonasDoPedido(pedido: Pedido): string[] {
  const zonas = new Set(Object.keys(pedido.zonas));
  for (const municipio of Object.values(pedido.municipios)) zonas.add(municipio.az);
  return [...zonas].sort();
}

/** Quantos municípios cada zona concluiu. */
export function concluidosPorZona(pedido: Pedido): Record<string, number> {
  const contagem: Record<string, number> = {};
  for (const municipio of Object.values(pedido.municipios)) {
    contagem[municipio.az] = (contagem[municipio.az] ?? 0) + 1;
  }
  return contagem;
}

/** Segundos desde a última notícia da zona (o último município, ou o início do processamento). */
export function segundosSemNoticia(pedido: Pedido, az: string): number | null {
  const ultimo = pedido.zonas[az]?.em;
  const referencias = [ultimo, pedido.processando_em].filter((x): x is string => Boolean(x));
  if (referencias.length === 0) return null;
  const maisRecente = referencias.reduce((a, b) => (a > b ? a : b));
  return segundosEntre(maisRecente, pedido.servidor_agora);
}

/**
 * A zona ficou sem resposta? (RF-4B3.4)
 *
 * - PROCESSANDO: servidor_agora − max(zonas[az].em, processando_em) > 15 s,
 *   pelo relógio do servidor.
 * - Depois do processamento (CONSOLIDANDO, CONCLUIDO, FALHOU): não há mais o que
 *   esperar, então a conta é contra o último município concluído no pedido
 *   inteiro. A zona que parou bem antes das outras continua "Sem resposta";
 *   sem isso, uma zona que caiu no meio voltaria a aparecer como "Ativa" no fim.
 * - RECEBIDO: ninguém começou ainda.
 */
export function zonaSemResposta(pedido: Pedido, az: string): boolean {
  if (pedido.status === "PROCESSANDO") {
    const segundos = segundosSemNoticia(pedido, az);
    return segundos !== null && segundos > LIMITE_SEM_RESPOSTA_S;
  }
  if (pedido.status === "RECEBIDO") return false;
  const ultimoDaZona = pedido.zonas[az]?.em;
  const ultimoDoPedido = Object.values(pedido.zonas)
    .map((zona) => zona.em)
    .reduce<string | null>((a, b) => (a === null || b > a ? b : a), null);
  if (!ultimoDaZona || !ultimoDoPedido) return false;
  return segundosEntre(ultimoDaZona, ultimoDoPedido) > LIMITE_SEM_RESPOSTA_S;
}

/**
 * A zona está parada E as tarefas dela ainda estão voltando para a fila:
 * entre 15 s e 45 s sem notícia, com o pedido em PROCESSANDO. É o período
 * "pausado" da tela 4 (selo, barra listrada, aviso flutuante).
 */
export function zonaRealocando(pedido: Pedido, az: string): boolean {
  if (!zonaSemResposta(pedido, az) || pedido.status !== "PROCESSANDO") return false;
  const segundos = segundosSemNoticia(pedido, az);
  return segundos !== null && segundos <= LIMITE_SEM_RESPOSTA_S + TEMPO_REALOCACAO_S;
}

/** "us-east-1a" -> "1a" (etiqueta do cartão). Outros nomes (ex.: "local") ficam inteiros. */
export function etiquetaDaZona(az: string): string {
  return az.match(/-(\d[a-z])$/)?.[1] ?? az;
}

/** Cor da zona pela posição: a primeira usa --zona-a, a segunda --zona-b. */
export function corDaZona(indice: number): "a" | "b" {
  return indice % 2 === 0 ? "a" : "b";
}
