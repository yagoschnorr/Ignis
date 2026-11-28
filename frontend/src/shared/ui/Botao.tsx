import type { ButtonHTMLAttributes, ReactNode } from "react";
import estilos from "./Botao.module.css";
import { Girador } from "./Girador";

export type VarianteBotao = "primary" | "secondary" | "dark" | "ghost" | "danger";
export type TamanhoBotao = "lg" | "md" | "sm";

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variante?: VarianteBotao;
  tamanho?: TamanhoBotao;
  /** Ícone lucide à esquerda do texto. */
  icone?: ReactNode;
  /** Mostra o spinner e o texto no gerúndio ("Enviando pedido…"); o clique é ignorado. */
  carregando?: boolean;
  textoCarregando?: string;
  larguraTotal?: boolean;
}

/**
 * Botão do design system (handoff 2.5). Raio sempre em pílula.
 * primary: uma por painel · secondary: ações paralelas · dark: só na barra
 * superior · ghost: ação discreta · danger: "Tentar de novo".
 * Desabilitado: escreva o motivo perto do botão (regra do handoff).
 */
export function Botao({
  variante = "primary",
  tamanho = "md",
  icone,
  carregando = false,
  textoCarregando,
  larguraTotal = false,
  disabled,
  children,
  className,
  type = "button",
  ...resto
}: Props) {
  const classes = [
    estilos.botao,
    estilos[variante],
    estilos[tamanho],
    larguraTotal ? estilos.larguraTotal : "",
    className ?? "",
  ].join(" ");
  return (
    <button
      {...resto}
      type={type}
      className={classes}
      // Carregando: continua focável (aria-disabled), mas não aceita clique.
      disabled={disabled}
      aria-disabled={carregando || undefined}
      aria-busy={carregando || undefined}
      onClick={carregando ? (evento) => evento.preventDefault() : resto.onClick}
    >
      {carregando ? <Girador /> : icone}
      <span>{carregando && textoCarregando ? textoCarregando : children}</span>
    </button>
  );
}
