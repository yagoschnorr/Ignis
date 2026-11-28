import { formatarInteiro, formatarRelativo } from "@/shared/utils";
import type { ZonaDoPedido } from "../types";
import { etiquetaDaZona } from "../zonas";
import estilos from "./CartaoZona.module.css";

interface Props {
  az: string;
  cor: "a" | "b";
  concluidos: number;
  ultimo: ZonaDoPedido | undefined;
  /** Segundos desde o último concluído (relógio do servidor). */
  idadeUltimoS: number | null;
  semResposta: boolean;
  /** false depois do fim do pedido: o alerta de "tarefas voltam para a fila" não vale mais. */
  alertaAtivo?: boolean;
  segundosSemResposta: number | null;
}

/**
 * Cartão de zona (handoff 2.8). A contagem de "tarefas em andamento" do design
 * não aparece: ela viria da tabela trabalhadores, que a entrada não lê (C-1, D-4B3.4).
 */
export function CartaoZona({
  az,
  cor,
  concluidos,
  ultimo,
  idadeUltimoS,
  semResposta,
  alertaAtivo = true,
  segundosSemResposta,
}: Props) {
  return (
    <article
      className={`${estilos.cartao} ${semResposta ? estilos.erro : ""}`}
      aria-label={`Zona ${az}`}
    >
      <div className={estilos.cabecalho}>
        <span className={`${estilos.etiqueta} ${estilos[cor]}`}>{etiquetaDaZona(az)}</span>
        <span className={estilos.nome}>{az}</span>
        <span
          className={`${estilos.estado} ${semResposta ? estilos.estadoErro : estilos.estadoOk}`}
        >
          <span className={estilos.ponto} aria-hidden="true" />
          {semResposta ? "Sem resposta" : "Ativa"}
        </span>
      </div>

      <div className={estilos.contagem}>
        <span className={`${estilos.numero} tnum`}>{formatarInteiro(concluidos)}</span>
        <span className={estilos.legenda}>municípios concluídos</span>
      </div>

      {semResposta && alertaAtivo ? (
        <p className={estilos.alerta} role="alert">
          <strong>Sem resposta há {Math.floor(segundosSemResposta ?? 0)} s.</strong> As tarefas dela
          voltam para a fila em até 30 s.
        </p>
      ) : (
        <p className={estilos.ultimo}>
          <span>Último concluído</span>
          {ultimo ? (
            <span>
              <strong>{ultimo.nome}</strong>
              {idadeUltimoS !== null ? (
                <span className="tnum"> · {formatarRelativo(idadeUltimoS)}</span>
              ) : null}
            </span>
          ) : (
            <span>—</span>
          )}
        </p>
      )}
    </article>
  );
}
