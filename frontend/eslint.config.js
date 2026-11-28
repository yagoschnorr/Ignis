// ESLint do front-end. Além das regras de TypeScript e React, ele garante a
// arquitetura feature-based (RG-4B.1, docs/frontend.md):
//
//   1. shared/ não importa de features/ nem de app/;
//   2. uma feature importa outra SÓ pelo index.ts ("@/features/<nome>"),
//      nunca um arquivo interno dela;
//   3. uma feature não importa de app/ (só app/ liga uma feature à outra);
//   4. import relativo ("../") não sai da própria feature.
//
// As regras usam no-restricted-imports com expressões regulares sobre o texto
// do import. O teste tests/arquitetura.test.ts confere cada uma delas.
import js from "@eslint/js";
import prettier from "eslint-config-prettier";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

const MENSAGEM_SHARED = "shared/ não pode depender de features/ nem de app/ (RG-4B.1).";
const MENSAGEM_INTERNO =
  'Importe outra feature só pelo index.ts: "@/features/<nome>" (RG-4B.1). Dentro da própria feature, use import relativo.';
const MENSAGEM_APP = "Uma feature não importa de app/: só app/ liga uma feature à outra (RG-4B.1).";
const MENSAGEM_RELATIVO =
  'Import relativo não pode sair da feature. Para usar outra feature, importe "@/features/<nome>" (RG-4B.1).';

// Regras comuns a todos os arquivos de uma feature.
const regrasDeFeature = [
  { regex: "^@/features/[^/]+/.+", message: MENSAGEM_INTERNO },
  { regex: "^@/app(/|$)", message: MENSAGEM_APP },
];

// Uma pasta a mais de profundidade dentro da feature = um "../" a mais permitido.
function sairDaFeature(niveis) {
  return { regex: `^(\\.\\./){${niveis}}`, message: MENSAGEM_RELATIVO };
}

export default tseslint.config(
  { ignores: ["dist", "node_modules"] },
  {
    files: ["**/*.{ts,tsx,js}"],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: {
      ecmaVersion: 2022,
      globals: { ...globals.browser, ...globals.node },
    },
    plugins: { "react-hooks": reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "@typescript-eslint/no-explicit-any": "error", // RG-4B.5: sem any explícito
    },
  },
  {
    files: ["src/shared/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            // "@/features/...", "@/app/..." ou relativo que passe por features/ ou app/.
            { regex: "(^@/|/)(features|app)(/|$)", message: MENSAGEM_SHARED },
          ],
        },
      ],
    },
  },
  {
    // Arquivos na raiz da feature: index.ts, api.ts, types.ts.
    files: ["src/features/*/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [...regrasDeFeature, sairDaFeature(1)] }],
    },
  },
  {
    // components/, hooks/.
    files: ["src/features/*/*/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [...regrasDeFeature, sairDaFeature(2)] }],
    },
  },
  {
    // Subpasta dentro de components/ ou hooks/ (evite; se precisar, a regra acompanha).
    files: ["src/features/*/*/*/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [...regrasDeFeature, sairDaFeature(3)] }],
    },
  },
  prettier, // desliga as regras de formatação: quem formata é o Prettier
);
