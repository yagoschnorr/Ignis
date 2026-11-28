/**
 * Validação local do período, antes do POST (handoff 5.3 e RF-4B3.2). A API
 * valida de novo (422 periodo_invalido); aqui é só para avisar antes.
 */
import type { ErrosDoPeriodo } from "./types";

/**
 * Anos carregados na Fase 1 (C-7, ANOS_DISPONIVEIS = 2003 a 2025, D-1.2).
 * Se a equipe carregar outros anos, mude aqui e na variável da API.
 */
export const PRIMEIRO_ANO = 2003;
export const ULTIMO_ANO = 2025;

/** Atalho "2024 inteiro" (handoff 2.4): só datas, sem hora (D-4B3.1). */
export const ATALHO_2024 = { inicio: "2024-01-01", fim: "2024-12-31" } as const;

// Textos do handoff (seção 6, "Erros de formulário"). "Use o formato dd/mm/aaaa"
// sem o "hh:mm", porque o campo é só de data.
export const MENSAGENS = {
  inicioVazio: "Preencha a data de início.",
  fimVazio: "Preencha a data de fim.",
  fimAntes: "A data de fim precisa ser depois da data de início.",
  futuro: "A data de fim não pode passar de hoje.",
  invalida: "Use o formato dd/mm/aaaa.",
  foraDosAnos: `Escolha datas entre ${PRIMEIRO_ANO} e ${ULTIMO_ANO}, os anos com dados carregados.`,
  botao: "O botão volta quando o período estiver certo.",
} as const;

function dataValida(texto: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) return false;
  const [ano, mes, dia] = texto.split("-").map(Number);
  const data = new Date(Date.UTC(ano ?? 0, (mes ?? 1) - 1, dia ?? 1));
  // 2024-02-30 vira 01/03 no Date: a data não existe.
  return (
    data.getUTCFullYear() === ano &&
    data.getUTCMonth() === (mes ?? 1) - 1 &&
    data.getUTCDate() === dia
  );
}

function foraDosAnos(texto: string): boolean {
  const ano = Number(texto.slice(0, 4));
  return ano < PRIMEIRO_ANO || ano > ULTIMO_ANO;
}

/**
 * Erros de cada campo. `hoje` é a data de hoje em Belém (AAAA-MM-DD).
 * Datas inclusivas nas duas pontas (C-6.1): início igual ao fim é um dia só, e vale.
 */
export function validarPeriodo(inicio: string, fim: string, hoje: string): ErrosDoPeriodo {
  const erros: ErrosDoPeriodo = {};

  if (!inicio) erros.inicio = MENSAGENS.inicioVazio;
  else if (!dataValida(inicio)) erros.inicio = MENSAGENS.invalida;
  else if (foraDosAnos(inicio)) erros.inicio = MENSAGENS.foraDosAnos;

  if (!fim) erros.fim = MENSAGENS.fimVazio;
  else if (!dataValida(fim)) erros.fim = MENSAGENS.invalida;
  else if (fim > hoje) erros.fim = MENSAGENS.futuro;
  else if (foraDosAnos(fim)) erros.fim = MENSAGENS.foraDosAnos;
  else if (!erros.inicio && fim < inicio) erros.fim = MENSAGENS.fimAntes;

  return erros;
}

/** "Corrija 1 campo para gerar o relatório." / "Corrija 2 campos…" (handoff 6). */
export function resumoDosErros(quantidade: number): string {
  return `Corrija ${quantidade} ${quantidade === 1 ? "campo" : "campos"} para gerar o relatório.`;
}
