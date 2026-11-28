import { X } from "lucide-react";
import { Botao, TEXTO_CREDITO } from "@/shared/ui";
import { formatarInteiro } from "@/shared/utils";
import { descricaoDaClasse, tokenDaClasse } from "../classes";
import estilos from "./PopupMunicipio.module.css";

export interface MunicipioSelecionado {
  codIbge: string;
  nome: string;
  /** undefined = o mapa ainda não tem contagem (malha estática). */
  total?: number;
  /** Posição no ranking (empate fica na mesma posição). */
  posicao?: number;
}

interface Props {
  municipio: MunicipioSelecionado;
  onFechar: () => void;
  onVerDetalhes?: (codIbge: string) => void;
}

/** Popup de município (handoff 2.13). O gráfico mensal entra com o detalhe (4B.4). */
export function PopupMunicipio({ municipio, onFechar, onVerDetalhes }: Props) {
  const { codIbge, nome, total, posicao } = municipio;
  const classe = total === undefined ? null : descricaoDaClasse(total);
  return (
    <div className={estilos.popup}>
      <div className={estilos.cabecalho}>
        <div>
          <h3 className={estilos.nome}>{nome}</h3>
          <span className={estilos.codigo}>IBGE {codIbge}</span>
        </div>
        <button type="button" className={estilos.fechar} onClick={onFechar} aria-label="Fechar">
          <X aria-hidden="true" />
        </button>
      </div>

      {total !== undefined ? (
        <>
          <p className={estilos.total}>
            <span className="tnum">{formatarInteiro(total)}</span> focos
          </p>
          {classe ? (
            <p className={estilos.classe}>
              <span
                className={estilos.amostra}
                style={{ background: `var(${tokenDaClasse(total)})` }}
                aria-hidden="true"
              />
              {classe}
              {posicao ? ` · ${posicao}º no ranking` : ""}
            </p>
          ) : (
            <p className={estilos.classe}>Nenhum foco no período</p>
          )}
        </>
      ) : null}

      <div className={estilos.rodape}>
        <span className={estilos.credito}>{TEXTO_CREDITO}</span>
        {onVerDetalhes ? (
          <Botao variante="secondary" tamanho="sm" onClick={() => onVerDetalhes(codIbge)}>
            Ver detalhes
          </Botao>
        ) : null}
      </div>
    </div>
  );
}
