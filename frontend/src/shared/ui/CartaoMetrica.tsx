import type { ReactNode } from "react";
import { formatarInteiro } from "../utils/formatacao";
import estilos from "./CartaoMetrica.module.css";
import { Esqueleto } from "./Esqueleto";

interface Props {
  rotulo: string;
  /** null = valor desconhecido: mostra "—", nunca 0 (handoff 2.9). */
  valor: number | null;
  /** Texto menor ao lado do número ("de 144"). */
  unidade?: string;
  /** Linha de contexto abaixo ("no Pará"). */
  contexto?: ReactNode;
  /** Texto pronto no lugar do número (ex.: duração "38 s"). */
  valorFormatado?: string;
  tamanho?: "grande" | "compacto";
  /** Fundo --brand-500 com textos brancos. Uma por tela. */
  destaque?: boolean;
  carregando?: boolean;
  /** Motivo de o valor não estar disponível (em --status-falhou). */
  erro?: string;
}

/** Cartão de métrica (handoff 2.9). */
export function CartaoMetrica({
  rotulo,
  valor,
  unidade,
  contexto,
  valorFormatado,
  tamanho = "grande",
  destaque = false,
  carregando = false,
  erro,
}: Props) {
  const classes = [estilos.cartao, estilos[tamanho], destaque ? estilos.destaque : ""].join(" ");
  const desconhecido = valor === null && valorFormatado === undefined;
  return (
    <div className={classes}>
      <span className={estilos.rotulo}>{rotulo}</span>
      {carregando ? (
        <Esqueleto largura="var(--space-16)" altura="var(--type-num-lg-line)" />
      ) : (
        <span className={`${estilos.numero} tnum`}>
          {desconhecido ? (
            <span className={estilos.indisponivel}>—</span>
          ) : (
            (valorFormatado ?? formatarInteiro(valor ?? 0))
          )}
          {unidade && !desconhecido ? <span className={estilos.unidade}> {unidade}</span> : null}
        </span>
      )}
      {erro ? (
        <span className={estilos.erro}>{erro}</span>
      ) : contexto ? (
        <span className={estilos.contexto}>{contexto}</span>
      ) : null}
    </div>
  );
}
