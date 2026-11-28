import estilos from "./Esqueleto.module.css";

interface Props {
  /** Largura e altura em valores CSS feitos de tokens, ex.: "var(--space-16)". */
  largura?: string;
  altura?: string;
  forma?: "retangulo" | "pilula";
  /** Variante para fundo escuro (barra superior). */
  escuro?: boolean;
}

/** Esqueleto do estado "carregando": o mesmo desenho do conteúdo, sem dados (seção 2). */
export function Esqueleto({
  largura = "100%",
  altura = "var(--space-4)",
  forma = "retangulo",
  escuro = false,
}: Props) {
  const classes = [estilos.esqueleto, estilos[forma], escuro ? estilos.escuro : ""].join(" ");
  return <span className={classes} style={{ width: largura, height: altura }} aria-hidden="true" />;
}
