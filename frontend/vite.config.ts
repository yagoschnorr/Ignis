// Configuração do Vite (servidor de desenvolvimento, build) e do Vitest (testes).
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// Endereço da API local (make api, porta 8000).
const API = "http://localhost:8000";

export default defineConfig({
  plugins: [react()],
  resolve: {
    // "@/" aponta para src/: é por ele que uma feature importa outra (só pelo index.ts).
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  server: {
    port: 5173,
    // Em desenvolvimento, as chamadas da API saem do Vite para a FastAPI. Assim o
    // navegador vê uma origem só, como na AWS, onde a própria API serve o front (C-6.9).
    proxy: {
      "/relatorios": API,
      "/mapa-publico": API,
      "/saude": API,
    },
  },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}", "tests/**/*.test.ts"],
    restoreMocks: true,
  },
});
