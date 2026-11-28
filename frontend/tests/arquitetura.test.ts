// @vitest-environment node
//
// Prova do CA-4B1.1: o ESLint barra as importações que quebram a arquitetura
// feature-based (RG-4B.1). Cada caso passa um import pelo ESLint de verdade,
// com o caminho do arquivo onde ele estaria.
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const eslint = new ESLint({ cwd: new URL("..", import.meta.url).pathname });

async function errosDeImport(arquivo: string, importacao: string): Promise<string[]> {
  const codigo = `import { x } from "${importacao}";\nexport const y = x;\n`;
  const [resultado] = await eslint.lintText(codigo, { filePath: arquivo });
  return (resultado?.messages ?? [])
    .filter((mensagem) => mensagem.ruleId === "no-restricted-imports")
    .map((mensagem) => mensagem.message);
}

describe("arquitetura feature-based (no-restricted-imports)", () => {
  it.each([
    // [arquivo onde está o import, import, por quê é proibido]
    ["src/shared/ui/Botao.tsx", "@/features/mapa", "shared/ não importa de features/"],
    [
      "src/shared/ui/Botao.tsx",
      "../../features/mapa",
      "shared/ não importa de features/ (relativo)",
    ],
    ["src/shared/api/cliente.ts", "@/app/App", "shared/ não importa de app/"],
    [
      "src/features/historico/components/Tabela.tsx",
      "@/features/mapa/components/MapaPara",
      "arquivo interno de outra feature",
    ],
    [
      "src/features/historico/hooks/useHistorico.ts",
      "@/features/mapa/hooks/useMapaPublico",
      "arquivo interno de outra feature",
    ],
    [
      "src/features/historico/components/Tabela.tsx",
      "../../mapa/components/MapaPara",
      "relativo saindo da feature",
    ],
    ["src/features/historico/api.ts", "../mapa", "relativo saindo da feature"],
    ["src/features/historico/index.ts", "@/app/App", "feature não importa de app/"],
  ])("%s → %s: barrado (%s)", async (arquivo, importacao) => {
    expect(await errosDeImport(arquivo, importacao)).toHaveLength(1);
  });

  it.each([
    ["src/features/historico/components/Tabela.tsx", "@/features/mapa"],
    ["src/features/historico/components/Tabela.tsx", "../hooks/useHistorico"],
    ["src/features/historico/components/Tabela.tsx", "../types"],
    ["src/features/historico/api.ts", "./types"],
    ["src/features/historico/api.ts", "@/shared/api"],
    ["src/shared/ui/Botao.tsx", "../utils/formatacao"],
    ["src/app/App.tsx", "@/features/mapa"],
  ])("%s → %s: permitido", async (arquivo, importacao) => {
    expect(await errosDeImport(arquivo, importacao)).toEqual([]);
  });
});
