import { Download, Map as IconeMapa } from "lucide-react";
import { useMemo, useState } from "react";
import type { StatusPedido } from "@/shared/api";
import { Aviso, Botao, CartaoMetrica, PainelLateral, SeloStatus } from "@/shared/ui";
import {
  formatarDuracao,
  formatarIdCurto,
  formatarPeriodo,
  formatarTituloDoPeriodo,
} from "@/shared/utils";
import type { ResultadoDoHook } from "../hooks/useResultado";
import { montarRanking } from "../ranking";
import type { Resultado } from "../types";
import estilos from "./PainelResultado.module.css";
import { TabelaMunicipios } from "./TabelaMunicipios";
import { TabelaRanking } from "./TabelaRanking";

/** O que o painel precisa do pedido (vem do acompanhamento, ligado em app/). */
export interface PedidoDoResultado {
  pedido_id: string;
  status: StatusPedido;
  data_inicio: string;
  data_fim: string;
  duracao_s: number | null;
  erro: { detalhe: string } | null;
}

interface Props {
  pedido: PedidoDoResultado;
  situacao: ResultadoDoHook;
  aberto: boolean;
  onRecolher: () => void;
  onReabrir: () => void;
  /** Linha do ranking ou da tabela: o app/ abre o detalhe do município. */
  onAbrirMunicipio: (codIbge: string) => void;
  /** Pedido FALHOU: "Tentar de novo" cria um pedido novo com o mesmo período (nova chave). */
  onTentarDeNovo: () => void;
  tentandoDeNovo?: boolean;
}

type Arquivo = "csv" | "mapa_para";

/** Relatório concluído (tela 5) e falha do pedido (tela 5 em erro). */
export function PainelResultado({
  pedido,
  situacao,
  aberto,
  onRecolher,
  onReabrir,
  onAbrirMunicipio,
  onTentarDeNovo,
  tentandoDeNovo = false,
}: Props) {
  const [verTodos, setVerTodos] = useState(false);
  const [baixando, setBaixando] = useState<Arquivo | null>(null);
  const [erroDownload, setErroDownload] = useState(false);
  const { resultado } = situacao;
  const falhou = pedido.status === "FALHOU";
  const carregando = !falhou && situacao.estado === "carregando";
  const ranking = useMemo(
    () => (resultado ? montarRanking(resultado.municipios) : []),
    [resultado],
  );

  async function baixar(arquivo: Arquivo) {
    setBaixando(arquivo);
    setErroDownload(false);
    try {
      // Links vencidos (15 min) são renovados antes, em vez de dar 403 no S3 (RF-4B4.1).
      const valido: Resultado | null = await situacao.linksValidos();
      if (valido) window.location.assign(valido.links[arquivo]);
    } catch {
      setErroDownload(true);
    } finally {
      setBaixando(null);
    }
  }

  const indisponivel = "Não disponível: o pedido falhou.";
  return (
    <PainelLateral
      eyebrow={falhou ? "PEDIDO" : "RELATÓRIO CONCLUÍDO"}
      titulo={formatarTituloDoPeriodo(pedido.data_inicio, pedido.data_fim)}
      aberto={aberto}
      onRecolher={onRecolher}
      onReabrir={onReabrir}
      rotuloRecolhido="Pedido"
      extra={
        <>
          <SeloStatus tipo={pedido.status} aoVivo />
          <span className={estilos.id} title={pedido.pedido_id}>
            {formatarIdCurto(pedido.pedido_id)}
          </span>
        </>
      }
      rodape={
        falhou ? undefined : (
          <div className={estilos.rodape}>
            <Botao
              icone={<Download aria-hidden="true" />}
              carregando={baixando === "csv"}
              textoCarregando="Baixando…"
              disabled={!resultado}
              onClick={() => void baixar("csv")}
            >
              Baixar CSV
            </Botao>
            <Botao
              variante="secondary"
              icone={<IconeMapa aria-hidden="true" />}
              carregando={baixando === "mapa_para"}
              textoCarregando="Baixando…"
              disabled={!resultado}
              onClick={() => void baixar("mapa_para")}
            >
              Mapa do Pará
            </Botao>
          </div>
        )
      }
    >
      <p className={`${estilos.linha} tnum`}>
        {formatarPeriodo(pedido.data_inicio, pedido.data_fim)} · Aqua tarde
      </p>

      {falhou ? (
        <Aviso
          variante="inline"
          titulo="O pedido falhou"
          texto="A consolidação não terminou. Os 144 municípios serão refeitos."
          onTentarDeNovo={onTentarDeNovo}
          tentando={tentandoDeNovo}
        />
      ) : null}

      {situacao.estado === "erro" && !falhou ? (
        <Aviso
          variante="inline"
          titulo="Algo deu errado no servidor"
          texto="O resultado não carregou. O relatório não foi perdido: tente de novo."
          onTentarDeNovo={situacao.recarregar}
        />
      ) : null}

      {erroDownload ? (
        <Aviso
          variante="inline"
          titulo="Servidor indisponível"
          texto="Não conseguimos gerar o link do arquivo agora. Tente de novo em alguns segundos."
        />
      ) : null}

      <div className={estilos.metricas}>
        <CartaoMetrica
          tamanho="compacto"
          destaque
          rotulo="Focos"
          valor={falhou ? null : (resultado?.total_focos ?? null)}
          contexto="no Pará"
          carregando={carregando}
          erro={falhou ? indisponivel : undefined}
        />
        <CartaoMetrica
          tamanho="compacto"
          rotulo="Municípios"
          valor={falhou ? null : (resultado?.municipios_com_focos ?? null)}
          contexto="de 144 com focos"
          carregando={carregando}
          erro={falhou ? indisponivel : undefined}
        />
        <CartaoMetrica
          tamanho="compacto"
          rotulo="Tempo"
          valor={null}
          valorFormatado={!falhou && resultado ? formatarDuracao(resultado.duracao_s) : undefined}
          contexto="do pedido"
          carregando={carregando}
          erro={falhou ? indisponivel : undefined}
        />
      </div>

      {!falhou ? (
        <section className={estilos.secao} aria-labelledby="titulo-ranking">
          <div className={estilos.tituloSecao}>
            <h3 id="titulo-ranking">Os 10 municípios com mais focos</h3>
            <span>clique para ver</span>
          </div>
          <TabelaRanking
            linhas={ranking.slice(0, 10)}
            maximo={ranking[0]?.total_focos ?? 0}
            carregando={carregando}
            onAbrir={onAbrirMunicipio}
          />
          {resultado ? (
            <Botao
              variante="ghost"
              tamanho="sm"
              aria-expanded={verTodos}
              onClick={() => setVerTodos((v) => !v)}
            >
              {verTodos ? "Ver só os 10 primeiros" : "Ver todos os 144 municípios"}
            </Botao>
          ) : null}
          {verTodos && resultado ? (
            <TabelaMunicipios linhas={ranking} onAbrir={onAbrirMunicipio} />
          ) : null}
        </section>
      ) : null}
    </PainelLateral>
  );
}
