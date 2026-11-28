// @vitest-environment node
//
// RF-4B5.3: contraste de pelo menos 4,5:1 (WCAG 2.x, texto normal) em cada par
// de tokens que o front usa para texto. As cores saem do próprio tokens.css e
// do componentes.css, então mudar um token sem querer reprova este teste.
// --ink-400 fica de fora de propósito: é só para desabilitado e placeholder (handoff 7.1).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = ["tokens.css", "componentes.css"]
  .map((nome) => readFileSync(new URL(`../src/shared/styles/${nome}`, import.meta.url), "utf-8"))
  .join("\n");

function cor(token: string): string {
  const valor = css.match(new RegExp(`${token}:\\s*(#[0-9a-fA-F]{6})`))?.[1];
  if (!valor) throw new Error(`token ${token} sem cor hexadecimal`);
  return valor;
}

/** Luminância relativa (WCAG 2.x). */
function luminancia(hex: string): number {
  const canais = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = canais.map((c) =>
    c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
  ) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contraste(texto: string, fundo: string): number {
  const [a, b] = [luminancia(cor(texto)), luminancia(cor(fundo))].sort((x, y) => y - x) as [
    number,
    number,
  ];
  return (a + 0.05) / (b + 0.05);
}

// [texto, fundo, onde aparece]
const PARES: [string, string, string][] = [
  ["--ink-900", "--surface-0", "texto do corpo"],
  ["--ink-700", "--surface-0", "texto secundário"],
  ["--ink-500", "--surface-0", "apoio, cabeçalho de tabela"],
  ["--ink-700", "--surface-50", "cartões cinza (O que acontece ao gerar, último concluído)"],
  ["--brand-500", "--surface-0", "links, eyebrow, botão secondary"],
  ["--surface-0", "--brand-500", "botão primary, cartão destaque, item ativo do trilho"],
  ["--brand-600", "--brand-100", "chip ativo"],
  ["--brand-700", "--brand-100", "faixa informativa do histórico"],
  ["--status-recebido", "--status-recebido-bg", "selo Recebido"],
  ["--status-processando", "--status-processando-bg", "selo Processando"],
  ["--status-consolidando", "--status-consolidando-bg", "selo Consolidando"],
  ["--status-concluido", "--status-concluido-bg", "selo Concluído"],
  ["--status-falhou", "--status-falhou-bg", "selo Falhou, avisos de erro"],
  ["--status-concluido", "--surface-0", "Ativa (cartão de zona)"],
  ["--status-falhou", "--surface-0", "erro de campo, Sem resposta"],
  ["--aviso", "--aviso-bg", "Pausado, Dados fictícios, atualizado há N min"],
  ["--night-text", "--night-1000", "rótulos do trilho"],
  ["--night-text", "--night-900", "contexto da barra superior"],
  ["--surface-0", "--night-900", "marca e textos fortes da barra"],
  ["--surface-0", "--night-800", "botão dark"],
  ["--barra-erro-texto", "--night-900", "Sem conexão com o servidor"],
  ["--selo-escuro-concluido", "--selo-escuro-concluido-bg", "selo Concluído na barra"],
  ["--accent-cyan", "--brand-900", "selo Processando na barra"],
  ["--surface-0", "--brand-900", "dica do trilho e do mapa"],
  ["--surface-0", "--zona-a", "etiqueta 1a"],
  ["--surface-0", "--zona-b-texto", "etiqueta 1b (com --zona-b puro daria 3,36:1)"],
  ["--ink-900", "--map-c4", "selo da classe 4"],
  ["--surface-0", "--map-c5", "selo da classe 5"],
  ["--surface-0", "--map-c6", "selo da classe 6"],
];

describe("contraste dos tokens usados em texto (RF-4B5.3)", () => {
  it.each(PARES)("%s sobre %s (%s) ≥ 4,5:1", (texto, fundo) => {
    expect(contraste(texto, fundo)).toBeGreaterThanOrEqual(4.5);
  });

  it("o foco de teclado aparece nos dois fundos (≥ 3:1, componente)", () => {
    expect(contraste("--foco-teclado", "--surface-0")).toBeGreaterThanOrEqual(3);
    expect(contraste("--accent-cyan", "--night-1000")).toBeGreaterThanOrEqual(3);
  });

  it("--zona-b puro NÃO serve para texto: por isso a etiqueta 1b usa --zona-b-texto", () => {
    expect(contraste("--surface-0", "--zona-b")).toBeLessThan(4.5);
  });
});
