import { useMemo, useState } from "react";
import { classe, FAIXAS } from "@/features/mapa";
import { formatarInteiro } from "@/shared/utils";
import type { LinhaDoRanking } from "../ranking";
import estilos from "./Tabelas.module.css";

type Coluna = "nome" | "cod_ibge" | "total_focos";

interface Props {
  linhas: LinhaDoRanking[];
  onAbrir: (codIbge: string) => void;
}

function textoDaClasse(total: number): string {
  const indice = classe(total);
  return indice === -1 ? "Sem focos" : `${indice + 1} · ${FAIXAS[indice]}`;
}

/**
 * Os 144 municípios em tabela: a alternativa acessível ao mapa (handoff 7.3,
 * RF-4B4.5). Busca por nome e ordenação por coluna.
 */
export function TabelaMunicipios({ linhas, onAbrir }: Props) {
  const [busca, setBusca] = useState("");
  const [ordem, setOrdem] = useState<{ coluna: Coluna; crescente: boolean }>({
    coluna: "total_focos",
    crescente: false,
  });

  const visiveis = useMemo(() => {
    // Busca sem acento e sem diferença de maiúsculas: "sao felix" acha "São Félix".
    const normalizar = (texto: string) =>
      texto
        .normalize("NFD")
        .replace(/\p{Diacritic}/gu, "")
        .toLowerCase();
    const termo = normalizar(busca.trim());
    const filtradas = linhas.filter((linha) => normalizar(linha.nome).includes(termo));
    return filtradas.sort((a, b) => {
      const comparacao =
        ordem.coluna === "total_focos"
          ? a.total_focos - b.total_focos
          : a[ordem.coluna].localeCompare(b[ordem.coluna], "pt-BR");
      return ordem.crescente ? comparacao : -comparacao;
    });
  }, [linhas, busca, ordem]);

  function ordenarPor(coluna: Coluna) {
    setOrdem((atual) => ({
      coluna,
      crescente: atual.coluna === coluna ? !atual.crescente : coluna !== "total_focos",
    }));
  }

  const ordenacao = (coluna: Coluna) =>
    ordem.coluna === coluna ? (ordem.crescente ? "ascending" : "descending") : undefined;

  return (
    <div className={estilos.todos}>
      <label className={estilos.busca}>
        <span className={estilos.rotuloBusca}>Buscar município</span>
        <input type="search" value={busca} onChange={(evento) => setBusca(evento.target.value)} />
      </label>
      <table className={estilos.tabela}>
        <thead>
          <tr>
            <th aria-sort={ordenacao("nome")}>
              <button type="button" className={estilos.ordenar} onClick={() => ordenarPor("nome")}>
                Município
              </button>
            </th>
            <th aria-sort={ordenacao("cod_ibge")}>
              <button
                type="button"
                className={estilos.ordenar}
                onClick={() => ordenarPor("cod_ibge")}
              >
                Código IBGE
              </button>
            </th>
            <th className={estilos.numero} aria-sort={ordenacao("total_focos")}>
              <button
                type="button"
                className={estilos.ordenar}
                onClick={() => ordenarPor("total_focos")}
              >
                Focos
              </button>
            </th>
            <th>Classe</th>
          </tr>
        </thead>
        <tbody>
          {visiveis.map((linha) => (
            <tr
              key={linha.cod_ibge}
              tabIndex={0}
              className={estilos.clicavel}
              onClick={() => onAbrir(linha.cod_ibge)}
              onKeyDown={(evento) => {
                if (evento.key === "Enter") onAbrir(linha.cod_ibge);
              }}
            >
              <td>{linha.nome}</td>
              <td className={estilos.codigo}>{linha.cod_ibge}</td>
              <td className={`${estilos.numero} tnum`}>{formatarInteiro(linha.total_focos)}</td>
              <td className={estilos.classe}>{textoDaClasse(linha.total_focos)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
