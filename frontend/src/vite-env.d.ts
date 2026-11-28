/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "true" mostra o selo "Dados fictícios" na barra superior (handoff, seção 3). */
  readonly VITE_DADOS_FICTICIOS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
