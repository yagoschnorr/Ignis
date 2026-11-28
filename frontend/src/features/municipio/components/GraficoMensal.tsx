import { formatarInteiro } from "@/shared/utils";
import estilos from "./GraficoMensal.module.css";

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** "2024-03" -> "mar" (ou "mar/24" se o período tem mais de um ano). */
function rotuloDoMes(chave: string, comAno: boolean): string {
  const [ano, mes] = chave.split("-");
  const nome = MESES[Number(mes) - 1] ?? chave;
  return comAno ? `${nome}/${ano?.slice(2)}` : nome;
}

interface Props {
  /** { "2024-01": 4, ... } do resultado: o gráfico só desenha, não conta nada. */
  focosPorMes: Record<string, number>;
  nomeDoMunicipio: string;
}

// Medidas do desenho em unidades do viewBox do SVG (ele estica para a largura do painel).
const LARGURA = 352;
const ALTURA_BARRAS = 100;
const TOPO = 16; // espaço para o número acima da barra
const BASE = 18; // espaço para o mês abaixo

/**
 * Focos por mês (handoff 2.17), em SVG próprio, sem biblioteca de gráficos
 * (RF-4B4.2). O mês de pico fica em --brand-900 e os outros em --brand-500.
 * Para leitor de tela: role="img" com a descrição e uma tabela oculta.
 */
export function GraficoMensal({ focosPorMes, nomeDoMunicipio }: Props) {
  const meses = Object.keys(focosPorMes).sort();
  const valores = meses.map((mes) => focosPorMes[mes] ?? 0);
  const maximo = Math.max(...valores, 0);
  const pico = maximo > 0 ? valores.indexOf(maximo) : -1;
  const comAno = new Set(meses.map((mes) => mes.slice(0, 4))).size > 1;
  // Com mais de 12 meses, os números em cima das barras não cabem: ficam só na tabela oculta.
  const mostrarNumeros = meses.length <= 12;
  const passo = LARGURA / Math.max(meses.length, 1);
  const larguraBarra = passo * 0.72;

  const picoTexto =
    pico >= 0
      ? `pico em ${rotuloDoMes(meses[pico] ?? "", true)} com ${formatarInteiro(maximo)} focos`
      : "nenhum foco";

  return (
    <figure className={estilos.grafico}>
      <svg
        viewBox={`0 0 ${LARGURA} ${TOPO + ALTURA_BARRAS + BASE}`}
        role="img"
        aria-label={`Focos por mês em ${nomeDoMunicipio}: ${picoTexto}.`}
      >
        {valores.map((valor, indice) => {
          const altura = maximo > 0 ? (valor / maximo) * ALTURA_BARRAS : 0;
          const x = indice * passo + (passo - larguraBarra) / 2;
          const y = TOPO + ALTURA_BARRAS - altura;
          return (
            <g key={meses[indice]} data-mes={meses[indice]} data-valor={valor}>
              <rect
                x={x}
                y={y}
                width={larguraBarra}
                height={Math.max(altura, valor > 0 ? 1 : 0)}
                rx={1.5}
                className={indice === pico ? estilos.barraPico : estilos.barra}
              />
              {mostrarNumeros ? (
                <text
                  x={x + larguraBarra / 2}
                  y={y - 4}
                  className={estilos.valor}
                  textAnchor="middle"
                >
                  {formatarInteiro(valor)}
                </text>
              ) : null}
              {mostrarNumeros || Number((meses[indice] ?? "").slice(5)) === 1 ? (
                <text
                  x={x + larguraBarra / 2}
                  y={TOPO + ALTURA_BARRAS + 13}
                  className={estilos.mes}
                  textAnchor="middle"
                >
                  {rotuloDoMes(meses[indice] ?? "", comAno)}
                </text>
              ) : null}
            </g>
          );
        })}
        <line
          x1={0}
          x2={LARGURA}
          y1={TOPO + ALTURA_BARRAS}
          y2={TOPO + ALTURA_BARRAS}
          className={estilos.eixo}
        />
      </svg>
      {/* A tabela fica dentro de um div .sr-only: num <table>, o caption escaparia do recorte. */}
      <div className="sr-only">
        <table>
          <caption>Focos por mês em {nomeDoMunicipio}</caption>
          <tbody>
            {meses.map((mes, indice) => (
              <tr key={mes}>
                <th scope="row">{rotuloDoMes(mes, true)}</th>
                <td>{valores[indice]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
