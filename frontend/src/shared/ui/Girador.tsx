import estilos from "./Girador.module.css";

/** Spinner do estado "carregando" (para com prefers-reduced-motion, em tokens.css). */
export function Girador({ pequeno = false }: { pequeno?: boolean }) {
  return (
    <span className={`${estilos.girador} ${pequeno ? estilos.pequeno : ""}`} aria-hidden="true" />
  );
}
