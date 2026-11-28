// @vitest-environment node
//
// RG-4B.2: cores e medidas só por variáveis. Este teste procura valores
// literais (px, #cor, rgb/rgba/hsl) em todo CSS e TSX de src/, exceto nos dois
// arquivos que definem as variáveis: tokens.css (cópia do handoff) e
// componentes.css (medidas da seção 2 do handoff, D-4B1.2).
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = new URL("../src", import.meta.url).pathname;
const DEFINEM_VARIAVEIS = ["shared/styles/tokens.css", "shared/styles/componentes.css"];
const LITERAL = /#[0-9a-fA-F]{3,8}\b|\b\d*\.?\d+px\b|\b(rgba?|hsla?)\(/;

function arquivos(pasta: string): string[] {
  return readdirSync(pasta, { withFileTypes: true }).flatMap((item) => {
    const caminho = join(pasta, item.name);
    if (item.isDirectory()) return arquivos(caminho);
    return /\.(css|tsx)$/.test(item.name) ? [caminho] : [];
  });
}

describe("estilos só com tokens (RG-4B.2)", () => {
  it("nenhum px, #cor ou rgba() fora de tokens.css e componentes.css", () => {
    const violacoes: string[] = [];
    for (const arquivo of arquivos(SRC)) {
      const nome = relative(SRC, arquivo);
      if (DEFINEM_VARIAVEIS.includes(nome) || nome.endsWith(".test.tsx")) continue;
      readFileSync(arquivo, "utf-8")
        .split("\n")
        .forEach((linha, indice) => {
          // Comentários podem citar medidas do handoff ("left 80"), não valores com unidade.
          const semComentario = linha.replace(/\/\*.*?\*\/|\/\/.*$/g, "");
          if (LITERAL.test(semComentario)) violacoes.push(`${nome}:${indice + 1}: ${linha.trim()}`);
        });
    }
    expect(violacoes).toEqual([]);
  });

  it("tokens.css é cópia exata do bloco do handoff", () => {
    const handoff = readFileSync(
      new URL("../../docs/design/HANDOFF_FRONTEND.md", import.meta.url),
      "utf-8",
    );
    const bloco = handoff.split("```css\n")[1]?.split("```")[0];
    const tokens = readFileSync(join(SRC, "shared/styles/tokens.css"), "utf-8");
    expect(tokens).toBe(bloco);
  });
});
