import { ChevronLeft, Download, Scan } from "lucide-react";
import { useState } from "react";
import { classe, descricaoDaClasse, tokenDaClasse } from "@/features/mapa";
import { Aviso, Botao, Esqueleto, PainelLateral } from "@/shared/ui";
import { formatarInteiro, formatarPeriodo } from "@/shared/utils";
import type { DetalheDoMunicipio } from "../types";
import { GraficoMensal } from "./GraficoMensal";
import estilos from "./PainelMunicipio.module.css";

interface Props {
  /** null enquanto carrega ou se o município não foi encontrado no resultado. */
  detalhe: DetalheDoMunicipio | null;
  posicao: number | null;
  periodo: { inicio: string; fim: string } | null;
  carregando: boolean;
  /** O resultado do pedido não carregou: "Tentar de novo" chama de novo a API. */
  erro: boolean;
  aberto: boolean;
  onRecolher: () => void;
  onReabrir: () => void;
  onVoltar: () => void;
  onEnquadrar: () => void;
  onBaixarPng: () => void;
  onTentarDeNovo: () => void;
}

/** "focos em 2024" para um ano inteiro; senão, "focos em 01/01/2024 – 30/06/2024". */
function textoDoPeriodo(periodo: { inicio: string; fim: string } | null): string {
  if (!periodo) return "focos";
  const ano = periodo.inicio.slice(0, 4);
  if (periodo.inicio === `${ano}-01-01` && periodo.fim === `${ano}-12-31`) return `focos em ${ano}`;
  return `focos em ${formatarPeriodo(periodo.inicio, periodo.fim)}`;
}

/** Detalhe do município (tela 6). Os dados vêm do resultado do pedido (C-6.3). */
export function PainelMunicipio({
  detalhe,
  posicao,
  periodo,
  carregando,
  erro,
  aberto,
  onRecolher,
  onReabrir,
  onVoltar,
  onEnquadrar,
  onBaixarPng,
  onTentarDeNovo,
}: Props) {
  const [tamanhoPng, setTamanhoPng] = useState<string | null>(null);
  const [falhaPng, setFalhaPng] = useState(false);

  const total = detalhe?.total_focos ?? 0;
  const indiceClasse = classe(total);
  // Classes 5 e 6 são escuras: texto branco; as outras, texto escuro (handoff 4.2).
  const textoClaro = indiceClasse >= 4;

  return (
    <PainelLateral
      eyebrow="MUNICÍPIO"
      titulo={detalhe?.nome ?? "…"}
      aberto={aberto}
      onRecolher={onRecolher}
      onReabrir={onReabrir}
      rotuloRecolhido="Município"
      carregando={carregando}
      extra={detalhe ? <span className={estilos.codigo}>IBGE {detalhe.cod_ibge}</span> : null}
      rodape={
        detalhe ? (
          <div className={estilos.rodape}>
            <Botao
              variante="secondary"
              icone={<Download aria-hidden="true" />}
              onClick={onBaixarPng}
            >
              Baixar PNG
            </Botao>
            <Botao variante="ghost" icone={<Scan aria-hidden="true" />} onClick={onEnquadrar}>
              Enquadrar no mapa
            </Botao>
          </div>
        ) : undefined
      }
    >
      <button type="button" className={estilos.voltar} onClick={onVoltar}>
        <ChevronLeft aria-hidden="true" />
        Voltar ao ranking
      </button>

      {erro || (!carregando && !detalhe) ? (
        <Aviso
          variante="inline"
          titulo="Não foi possível carregar os dados deste município."
          texto="O relatório não foi perdido: tente de novo."
          onTentarDeNovo={onTentarDeNovo}
        />
      ) : null}

      {detalhe ? (
        <>
          <div className={estilos.total}>
            <div>
              <span className={`${estilos.numero} tnum`}>{formatarInteiro(total)}</span>
              <p className={estilos.contexto}>
                {textoDoPeriodo(periodo)}
                {posicao ? ` · ${posicao}º no ranking` : ""}
              </p>
            </div>
            {indiceClasse >= 0 ? (
              <span
                className={`${estilos.seloClasse} ${textoClaro ? estilos.textoClaro : ""}`}
                style={{ background: `var(${tokenDaClasse(total)})` }}
              >
                {descricaoDaClasse(total)}
              </span>
            ) : null}
          </div>

          <section className={estilos.secao} aria-labelledby="titulo-mes">
            <h3 id="titulo-mes" className={estilos.tituloSecao}>
              Focos por mês
            </h3>
            {total === 0 ? (
              <p className={estilos.vazio}>Nenhum foco no período</p>
            ) : (
              <GraficoMensal focosPorMes={detalhe.focos_por_mes} nomeDoMunicipio={detalhe.nome} />
            )}
          </section>

          <section className={estilos.secao} aria-labelledby="titulo-png">
            <div className={estilos.cabecalhoPng}>
              <h3 id="titulo-png" className={estilos.tituloSecao}>
                Mapa gerado pelo servidor
              </h3>
              {tamanhoPng ? <span className={estilos.legendaPng}>PNG · {tamanhoPng}</span> : null}
            </div>
            {falhaPng ? (
              <div className={estilos.falhaPng}>
                <p>Não foi possível gerar a miniatura.</p>
                <Botao
                  variante="danger"
                  tamanho="sm"
                  onClick={() => {
                    setFalhaPng(false);
                    onTentarDeNovo(); // links novos: o antigo pode ter vencido (15 min)
                  }}
                >
                  Tentar de novo
                </Botao>
              </div>
            ) : (
              <div className={estilos.moldura}>
                {!tamanhoPng ? <Esqueleto altura="100%" /> : null}
                <img
                  src={detalhe.mapa_url}
                  alt={`Mapa de ${detalhe.nome} com os focos de ${
                    periodo ? formatarPeriodo(periodo.inicio, periodo.fim) : "o período"
                  }, gerado pelo servidor`}
                  className={estilos.png}
                  onLoad={(evento) =>
                    setTamanhoPng(
                      `${evento.currentTarget.naturalWidth} × ${evento.currentTarget.naturalHeight}`,
                    )
                  }
                  onError={() => setFalhaPng(true)}
                />
              </div>
            )}
          </section>
        </>
      ) : null}
    </PainelLateral>
  );
}
