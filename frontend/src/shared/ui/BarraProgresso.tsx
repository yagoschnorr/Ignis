import type { ReactNode } from "react";
import { formatarInteiro, formatarPorcentagem } from "../utils/formatacao";
import estilos from "./BarraProgresso.module.css";

export type EstadoProgresso = "carregando" | "processando" | "pausado" | "concluido" | "erro";

export interface SegmentoZona {
  /** Texto da chave abaixo da barra, ex.: "us-east-1a". */
  rotulo: string;
  valor: number;
  /** Cor da zona: "a" = --zona-a, "b" = --zona-b (a cor nunca aparece sem o rótulo). */
  cor: "a" | "b";
}

interface Props {
  /** null enquanto o pedido está em RECEBIDO: mostra "—" e a barra indeterminada. */
  concluidos: number | null;
  total?: number;
  /** Um segmento por zona. Sem segmentos, a barra usa um só (--brand-500). */
  segmentos?: SegmentoZona[];
  estado?: EstadoProgresso;
  /** Nota abaixo da chave ("Faltam 57 municípios.", "O pedido parou em 87 de 144."). */
  nota?: ReactNode;
}

/** Barra "x de 144" (handoff 2.7). */
export function BarraProgresso({
  concluidos,
  total = 144,
  segmentos,
  estado = "processando",
  nota,
}: Props) {
  const indeterminada = estado === "carregando" || concluidos === null;
  const n = concluidos ?? 0;
  const partes =
    segmentos && segmentos.length > 0
      ? segmentos
      : [{ rotulo: "", valor: n, cor: "unica" as const }];

  return (
    <div className={`${estilos.progresso} ${estilos[estado]}`}>
      <div className={estilos.cabecalho}>
        <span>
          <span className={`${estilos.contagem} tnum`}>
            {indeterminada ? "—" : formatarInteiro(n)}
          </span>{" "}
          <span className={estilos.de}>de {formatarInteiro(total)} municípios</span>
        </span>
        {!indeterminada ? (
          <span className={`${estilos.porcentagem} tnum`}>{formatarPorcentagem(n / total)}</span>
        ) : null}
      </div>

      <div
        className={estilos.trilho}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={indeterminada ? undefined : n}
        aria-valuetext={indeterminada ? "Aguardando o início" : `${n} de ${total} municípios`}
      >
        {indeterminada ? (
          <span className={estilos.indeterminada} />
        ) : (
          partes.map((parte, indice) => (
            <span
              key={`${parte.rotulo}-${indice}`}
              className={`${estilos.segmento} ${estilos[`zona_${parte.cor}`]}`}
              style={{ width: `${(parte.valor / total) * 100}%` }}
            />
          ))
        )}
      </div>

      {segmentos && segmentos.length > 0 ? (
        <ul className={estilos.chave}>
          {segmentos.map((segmento) => (
            <li key={segmento.rotulo}>
              <span
                className={`${estilos.amostra} ${estilos[`zona_${segmento.cor}`]}`}
                aria-hidden="true"
              />
              {segmento.rotulo} · <span className="tnum">{formatarInteiro(segmento.valor)}</span>
            </li>
          ))}
        </ul>
      ) : null}

      {nota ? <p className={estilos.nota}>{nota}</p> : null}
    </div>
  );
}
