import estilos from "./CreditoDados.module.css";

/** Texto exato do crédito (RG-4B.4): sem variações e sem logos. */
export const TEXTO_CREDITO = "Dados: Programa Queimadas/INPE";

/** Crédito fixo dos dados (handoff 2.16). `escuro` = sobre o mapa de satélite. */
export function CreditoDados({
  escuro = false,
  className = "",
}: {
  escuro?: boolean;
  className?: string;
}) {
  return (
    <span className={`${estilos.credito} ${escuro ? estilos.escuro : ""} ${className}`}>
      {TEXTO_CREDITO}
    </span>
  );
}
