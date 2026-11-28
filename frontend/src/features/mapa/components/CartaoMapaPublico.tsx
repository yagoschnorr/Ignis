import { Botao, Esqueleto } from "@/shared/ui";
import { formatarInteiro, formatarPeriodo } from "@/shared/utils";
import type { EstadoCarga, MapaPublico } from "../types";
import estilos from "./CartaoMapaPublico.module.css";

interface Props {
  estado: EstadoCarga;
  publico: MapaPublico | null;
  /** Estado vazio: "Gerar o primeiro relatório" abre o painel Novo relatório. */
  onGerarPrimeiro: () => void;
  /** "Ver ranking" abre o resultado do pedido publicado (ligado em app/ na 4B.4). */
  onVerRanking?: (pedidoId: string) => void;
}

/** Cartão de resumo do mapa público (tela 1, handoff 2.17). */
export function CartaoMapaPublico({ estado, publico, onGerarPrimeiro, onVerRanking }: Props) {
  if (estado === "vazio") {
    return (
      <section className={estilos.cartao} aria-label="Mapa público">
        <span className="eyebrow">MAPA PÚBLICO</span>
        <h1 className={estilos.titulo}>Focos de queimada no Pará</h1>
        <p className={estilos.texto}>Ainda não há relatório publicado.</p>
        <Botao onClick={onGerarPrimeiro}>Gerar o primeiro relatório</Botao>
      </section>
    );
  }

  const carregando = estado === "carregando" || !publico;
  return (
    <section
      className={estilos.cartao}
      aria-label="Mapa público"
      aria-busy={carregando || undefined}
    >
      <span className="eyebrow">MAPA PÚBLICO</span>
      <h1 className={estilos.titulo}>Focos de queimada no Pará</h1>
      {carregando ? (
        <Esqueleto altura="var(--type-body-line)" />
      ) : (
        <p className={estilos.texto}>
          <span className="tnum">{formatarPeriodo(publico.data_inicio, publico.data_fim)}</span> ·
          satélite de referência (Aqua tarde)
        </p>
      )}

      <div className={estilos.numeros}>
        <div>
          <span className={estilos.rotulo}>Total de focos</span>
          {carregando ? (
            <Esqueleto largura="var(--space-16)" altura="var(--type-num-xl-line)" />
          ) : (
            <span className={`${estilos.numero} tnum`}>
              {publico.total_focos === null ? "—" : formatarInteiro(publico.total_focos)}
            </span>
          )}
        </div>
        <div>
          <span className={estilos.rotulo}>Municípios com focos</span>
          {carregando ? (
            <Esqueleto largura="var(--space-16)" altura="var(--type-num-xl-line)" />
          ) : (
            <span className={`${estilos.numero} tnum`}>
              {publico.municipios_com_focos === null
                ? "—"
                : formatarInteiro(publico.municipios_com_focos)}
              <span className={estilos.de}> de 144</span>
            </span>
          )}
        </div>
      </div>

      {!carregando ? (
        <div className={estilos.rodape}>
          {/* Id curto do pedido, como nas telas ("#8b07"). */}
          <span className={estilos.id} title={publico.pedido_id}>
            Pedido #{publico.pedido_id.slice(0, 4)}
          </span>
          {onVerRanking ? (
            <Botao
              variante="secondary"
              tamanho="sm"
              onClick={() => onVerRanking(publico.pedido_id)}
            >
              Ver ranking
            </Botao>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
