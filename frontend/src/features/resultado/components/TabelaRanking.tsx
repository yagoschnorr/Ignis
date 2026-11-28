import type { KeyboardEvent } from "react";
import { tokenDaClasse } from "@/features/mapa";
import { Esqueleto } from "@/shared/ui";
import { formatarInteiro } from "@/shared/utils";
import type { LinhaDoRanking } from "../ranking";
import estilos from "./Tabelas.module.css";

interface Props {
  linhas: LinhaDoRanking[];
  /** Total do 1º colocado: a barra de cada linha é proporcional a ele. */
  maximo: number;
  carregando?: boolean;
  selecionado?: string | null;
  onAbrir: (codIbge: string) => void;
}

/**
 * Tabela de ranking (handoff 2.10). A linha inteira é clicável; pelo teclado,
 * ↑ e ↓ andam entre as linhas e Enter abre o município.
 */
export function TabelaRanking({
  linhas,
  maximo,
  carregando = false,
  selecionado = null,
  onAbrir,
}: Props) {
  function aoTeclar(evento: KeyboardEvent<HTMLTableRowElement>, codIbge: string) {
    const linha = evento.currentTarget;
    if (evento.key === "Enter") onAbrir(codIbge);
    else if (evento.key === "ArrowDown") (linha.nextElementSibling as HTMLElement | null)?.focus();
    else if (evento.key === "ArrowUp")
      (linha.previousElementSibling as HTMLElement | null)?.focus();
    else return;
    evento.preventDefault();
  }

  return (
    <table className={estilos.tabela}>
      <thead>
        <tr>
          <th className={estilos.posicao}>#</th>
          <th>Município</th>
          <th>
            <span className="sr-only">Proporção</span>
          </th>
          <th className={estilos.numero}>Focos</th>
        </tr>
      </thead>
      <tbody>
        {carregando
          ? Array.from({ length: 10 }, (_, indice) => (
              <tr key={indice}>
                <td colSpan={4}>
                  <Esqueleto altura="var(--type-body-sm-line)" />
                </td>
              </tr>
            ))
          : linhas.map((linha) => (
              <tr
                key={linha.cod_ibge}
                tabIndex={0}
                className={`${estilos.clicavel} ${linha.cod_ibge === selecionado ? estilos.selecionada : ""}`}
                aria-selected={linha.cod_ibge === selecionado || undefined}
                onClick={() => onAbrir(linha.cod_ibge)}
                onKeyDown={(evento) => aoTeclar(evento, linha.cod_ibge)}
              >
                <td className={`${estilos.posicao} tnum`}>{linha.posicao}</td>
                <td>
                  <span className={estilos.nome}>
                    <span
                      className={estilos.amostra}
                      style={{ background: `var(${tokenDaClasse(linha.total_focos)})` }}
                      aria-hidden="true"
                    />
                    {linha.nome}
                  </span>
                </td>
                <td className={estilos.colunaBarra}>
                  <span
                    className={estilos.barra}
                    style={{ width: `${maximo > 0 ? (linha.total_focos / maximo) * 100 : 0}%` }}
                    aria-hidden="true"
                  />
                </td>
                <td className={`${estilos.numero} tnum`}>{formatarInteiro(linha.total_focos)}</td>
              </tr>
            ))}
      </tbody>
    </table>
  );
}
