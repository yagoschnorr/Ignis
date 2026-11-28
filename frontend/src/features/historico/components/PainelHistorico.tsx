import { Info, RefreshCw } from "lucide-react";
import { Aviso, Botao, Esqueleto, PainelLateral, SeloStatus } from "@/shared/ui";
import {
  formatarDataHora,
  formatarDuracao,
  formatarIdCurto,
  formatarPeriodo,
  teclarNaLinha,
} from "@/shared/utils";
import { useHistorico } from "../hooks/useHistorico";
import estilos from "./PainelHistorico.module.css";

interface Props {
  /** Pedido aberto agora: a linha dele fica selecionada. */
  pedidoSelecionado: string | null;
  aberto: boolean;
  onRecolher: () => void;
  onReabrir: () => void;
  /** Clique na linha: o app/ abre o pedido (resultado se CONCLUIDO, acompanhamento se não). */
  onAbrirPedido: (pedidoId: string) => void;
  onGerarRelatorio: () => void;
}

/** Histórico de pedidos (tela 7). Leitura eventual: um pedido novo pode demorar a aparecer. */
export function PainelHistorico({
  pedidoSelecionado,
  aberto,
  onRecolher,
  onReabrir,
  onAbrirPedido,
  onGerarRelatorio,
}: Props) {
  const historico = useHistorico();
  const { estado, itens } = historico;

  return (
    <PainelLateral
      eyebrow="HISTÓRICO"
      titulo="Pedidos"
      largo
      aberto={aberto}
      onRecolher={onRecolher}
      onReabrir={onReabrir}
      rotuloRecolhido="Histórico"
    >
      {/* Faixa informativa (handoff 2.17): a lista vem de uma leitura eventual (C-9). */}
      <div className={estilos.faixa}>
        <Info aria-hidden="true" />
        <span>A lista pode levar alguns segundos para atualizar depois de um pedido novo.</span>
        <Botao
          variante="ghost"
          tamanho="sm"
          icone={<RefreshCw aria-hidden="true" />}
          carregando={historico.atualizando}
          textoCarregando="Atualizando…"
          onClick={historico.atualizar}
        >
          Atualizar
        </Botao>
      </div>

      {historico.erro ? (
        <Aviso
          variante="inline"
          titulo="Servidor indisponível"
          texto="Não conseguimos carregar a lista de pedidos agora. Nenhum pedido foi perdido."
          onTentarDeNovo={historico.atualizar}
          tentando={historico.atualizando}
        />
      ) : null}

      {estado === "pronto" && itens.length === 0 ? (
        <div className={estilos.vazio}>
          <p>Nenhum pedido ainda.</p>
          <Botao onClick={onGerarRelatorio}>Gerar relatório</Botao>
        </div>
      ) : null}

      {estado === "carregando" || itens.length > 0 ? (
        <table className={estilos.tabela}>
          <thead>
            <tr>
              <th>Id</th>
              <th>Período</th>
              <th>Status</th>
              <th>Criado em</th>
              <th className={estilos.direita}>Duração</th>
            </tr>
          </thead>
          <tbody>
            {estado === "carregando"
              ? Array.from({ length: 8 }, (_, indice) => (
                  <tr key={indice}>
                    <td colSpan={5}>
                      <Esqueleto altura="var(--selo-h)" />
                    </td>
                  </tr>
                ))
              : itens.map((item) => {
                  const selecionado = item.pedido_id === pedidoSelecionado;
                  return (
                    <tr
                      key={item.pedido_id}
                      tabIndex={0}
                      className={`${estilos.linha} ${selecionado ? estilos.selecionada : ""}`}
                      aria-selected={selecionado || undefined}
                      onClick={() => onAbrirPedido(item.pedido_id)}
                      onKeyDown={(evento) =>
                        teclarNaLinha(evento, () => onAbrirPedido(item.pedido_id))
                      }
                    >
                      <td className={estilos.id} title={item.pedido_id}>
                        {formatarIdCurto(item.pedido_id)}
                      </td>
                      <td className="tnum">{formatarPeriodo(item.data_inicio, item.data_fim)}</td>
                      <td>
                        <SeloStatus tipo={item.status} />
                      </td>
                      <td className="tnum">{formatarDataHora(item.criado_em)}</td>
                      <td className={`${estilos.direita} tnum`}>
                        {item.duracao_s === null ? "—" : formatarDuracao(item.duracao_s)}
                      </td>
                    </tr>
                  );
                })}
          </tbody>
        </table>
      ) : null}

      {estado === "pronto" && itens.length > 0 ? (
        <p className={estilos.nota}>
          Mostrando os {itens.length} pedidos mais recentes · horário de Belém.
        </p>
      ) : null}
    </PainelLateral>
  );
}
