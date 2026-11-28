import { Info } from "lucide-react";
import {
  Aviso,
  BarraProgresso,
  PainelLateral,
  SeloStatus,
  type EstadoProgresso,
  type SegmentoZona,
} from "@/shared/ui";
import { formatarDuracao, formatarHora, formatarPeriodo, segundosEntre } from "@/shared/utils";
import type { SituacaoAcompanhamento } from "../hooks/useAcompanhamento";
import type { Pedido } from "../types";
import {
  concluidosPorZona,
  corDaZona,
  etiquetaDaZona,
  segundosSemNoticia,
  zonaRealocando,
  zonaSemResposta,
  zonasDoPedido,
} from "../zonas";
import { CartaoZona } from "./CartaoZona";
import estilos from "./PainelAcompanhamento.module.css";

interface Props {
  pedidoId: string;
  situacao: SituacaoAcompanhamento;
  aberto: boolean;
  onRecolher: () => void;
  onReabrir: () => void;
}

/** "2024 inteiro" quando o período é um ano completo; senão, as duas datas. */
export function tituloDoPeriodo(inicio: string, fim: string): string {
  const ano = inicio.slice(0, 4);
  if (inicio === `${ano}-01-01` && fim === `${ano}-12-31`) return `${ano} inteiro`;
  return formatarPeriodo(inicio, fim);
}

/** Id curto do pedido, como nas telas ("#8c21"). */
export function idCurto(pedidoId: string): string {
  return `#${pedidoId.slice(0, 4)}`;
}

/** Zonas sem resposta (RF-4B3.4), inclusive as que pararam antes do fim do pedido. */
export function zonasSemResposta(pedido: Pedido): string[] {
  return zonasDoPedido(pedido).filter((az) => zonaSemResposta(pedido, az));
}

/**
 * Zonas que pausam o pedido agora: paradas há mais de 15 s e com as tarefas
 * ainda voltando para a fila (até 45 s, D-4B3.4). É o que liga o selo Pausado,
 * a barra listrada, o aviso flutuante e o ponto vermelho do trilho. Depois
 * disso a outra zona já assumiu: o pedido volta ao normal e a zona parada só
 * aparece como "Sem resposta" no próprio cartão.
 */
export function zonasPausandoOPedido(pedido: Pedido): string[] {
  return zonasDoPedido(pedido).filter((az) => zonaRealocando(pedido, az));
}

function estadoDaBarra(pedido: Pedido, pausado: boolean): EstadoProgresso {
  if (pedido.status === "RECEBIDO") return "carregando";
  if (pedido.status === "CONCLUIDO") return "concluido";
  if (pedido.status === "FALHOU") return "erro";
  return pausado ? "pausado" : "processando";
}

function notaDaBarra(pedido: Pedido, semResposta: string[]): string | null {
  const { concluidos, total } = pedido.progresso;
  switch (pedido.status) {
    case "PROCESSANDO":
      if (semResposta[0]) return `Pausado: realocando as tarefas da ${semResposta[0]}.`;
      return `Faltam ${total - concluidos} municípios.`;
    case "CONSOLIDANDO":
      return "Juntando os 144 resultados…";
    case "CONCLUIDO":
      return pedido.duracao_s !== null
        ? `Todos os municípios processados em ${formatarDuracao(pedido.duracao_s)}.`
        : null;
    case "FALHOU":
      return `O pedido parou em ${concluidos} de ${total}.`;
    default:
      return null;
  }
}

/** Painel do pedido em andamento (telas 3 e 4, handoff 2.7 e 2.8). */
export function PainelAcompanhamento({ pedidoId, situacao, aberto, onRecolher, onReabrir }: Props) {
  const { pedido, erro } = situacao;

  if (!pedido) {
    return (
      <PainelLateral
        eyebrow="PEDIDO EM ANDAMENTO"
        titulo={idCurto(pedidoId)}
        aberto={aberto}
        onRecolher={onRecolher}
        onReabrir={onReabrir}
        rotuloRecolhido="Pedido"
        carregando={!erro}
      >
        {erro ? (
          erro.status === 404 ? (
            <Aviso
              variante="inline"
              titulo="Pedido não encontrado"
              texto="Confira o número do pedido ou abra o histórico."
            />
          ) : (
            <Aviso
              variante="inline"
              titulo="Servidor indisponível"
              texto="Não conseguimos falar com o Ignis agora. Nenhum pedido foi perdido: a consulta continua sozinha."
            />
          )
        ) : null}
      </PainelLateral>
    );
  }

  const semResposta = zonasSemResposta(pedido);
  const pausando = zonasPausandoOPedido(pedido);
  const pausado = pausando.length > 0;
  const zonas = zonasDoPedido(pedido);
  const porZona = concluidosPorZona(pedido);
  const segmentos: SegmentoZona[] = zonas.map((az, indice) => ({
    rotulo: az,
    valor: porZona[az] ?? 0,
    cor: corDaZona(indice),
  }));
  const rodandoHa = pedido.concluido_em
    ? null
    : segundosEntre(pedido.criado_em, pedido.servidor_agora);
  const concluidos =
    pedido.status === "CONSOLIDANDO" ? pedido.progresso.total : pedido.progresso.concluidos;

  return (
    <>
      <PainelLateral
        eyebrow={pedido.status === "CONCLUIDO" ? "RELATÓRIO CONCLUÍDO" : "PEDIDO EM ANDAMENTO"}
        titulo={tituloDoPeriodo(pedido.data_inicio, pedido.data_fim)}
        aberto={aberto}
        onRecolher={onRecolher}
        onReabrir={onReabrir}
        rotuloRecolhido="Pedido"
        extra={
          <>
            {/* Região ao vivo: o leitor de tela anuncia a mudança de status (handoff 7.2). */}
            <SeloStatus tipo={pedido.status} aoVivo />
            {pausado ? <SeloStatus tipo="PAUSADO" /> : null}
            <span className={estilos.id} title={pedido.pedido_id}>
              {idCurto(pedido.pedido_id)}
            </span>
          </>
        }
      >
        <p className={`${estilos.linha} tnum`}>
          Criado às {formatarHora(pedido.criado_em)}
          {rodandoHa !== null ? ` · rodando há ${formatarDuracao(rodandoHa)}` : ""}
        </p>

        <BarraProgresso
          concluidos={pedido.status === "RECEBIDO" ? null : concluidos}
          total={pedido.progresso.total}
          segmentos={pedido.status === "CONSOLIDANDO" ? undefined : segmentos}
          estado={estadoDaBarra(pedido, pausado)}
          nota={
            notaDaBarra(pedido, pausando) ? (
              <span className={estilos.nota}>
                <Info aria-hidden="true" />
                {notaDaBarra(pedido, pausando)}
              </span>
            ) : null
          }
        />

        {pedido.status === "FALHOU" && pedido.erro ? (
          <Aviso
            variante="inline"
            titulo="O pedido falhou"
            texto={pedido.erro.detalhe || "A consolidação não terminou."}
          />
        ) : null}

        {erro ? (
          <p className={estilos.erroConsulta} role="status">
            Não atualizou: o servidor não respondeu. A consulta continua sozinha.
          </p>
        ) : null}

        <div className={estilos.zonas}>
          {zonas.map((az, indice) => (
            <CartaoZona
              key={az}
              az={az}
              cor={corDaZona(indice)}
              concluidos={porZona[az] ?? 0}
              ultimo={pedido.zonas[az]}
              idadeUltimoS={
                pedido.zonas[az] ? segundosEntre(pedido.zonas[az].em, pedido.servidor_agora) : null
              }
              semResposta={semResposta.includes(az)}
              // O alerta "as tarefas voltam para a fila" só vale enquanto elas estão voltando
              // (até 45 s). Depois, e depois do fim do pedido, o cartão só diz "Sem resposta".
              alertaAtivo={pausando.includes(az)}
              segundosSemResposta={segundosSemNoticia(pedido, az)}
            />
          ))}
        </div>
      </PainelLateral>

      {pausando[0] ? (
        <div className={estilos.avisoZona}>
          <Aviso
            titulo={`A zona ${pausando[0]} parou de responder`}
            texto={`As tarefas dela voltam para a fila em até 30 s${
              zonas.find((az) => az !== semResposta[0])
                ? ` e a ${zonas.find((az) => az !== semResposta[0])} assume`
                : ""
            }. Nenhum município é perdido.`}
            codigo={`zona ${etiquetaDaZona(pausando[0])}`}
          />
        </div>
      ) : null}
    </>
  );
}
