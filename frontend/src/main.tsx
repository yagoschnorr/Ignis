// Ponto de entrada do front-end: carrega os estilos globais uma vez e monta o App.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "@/app/App";
import "@/shared/styles/tokens.css";
import "@/shared/styles/componentes.css";
import "@/shared/styles/global.css";

const raiz = document.getElementById("raiz");
if (!raiz) throw new Error("Elemento #raiz não encontrado em index.html");

createRoot(raiz).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
