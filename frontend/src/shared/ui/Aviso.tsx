import { TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import estilos from "./Aviso.module.css";
import { Botao } from "./Botao";

interface Props {
  titulo: string;
  /** O que aconteceu E o que não se perdeu (regra do handoff 2.15). */
  texto: ReactNode;
  variante?: "flutuante" | "inline";
  onTentarDeNovo?: () => void;
  /** Mostra "Tentando…" com spinner no botão. */
  tentando?: boolean;
  /** Código técnico pequeno à direita, ex.: "HTTP 503 · 3ª tentativa". */
  codigo?: string;
}

/** Aviso de erro (handoff 2.15). Nunca escreva "Erro desconhecido". */
export function Aviso({
  titulo,
  texto,
  variante = "flutuante",
  onTentarDeNovo,
  tentando = false,
  codigo,
}: Props) {
  return (
    <div className={`${estilos.aviso} ${estilos[variante]}`} role="alert">
      <span className={estilos.icone} aria-hidden="true">
        <TriangleAlert />
      </span>
      <div className={estilos.conteudo}>
        <p className={estilos.titulo}>{titulo}</p>
        <p className={estilos.texto}>{texto}</p>
        {onTentarDeNovo || codigo ? (
          <div className={estilos.acoes}>
            {onTentarDeNovo ? (
              <Botao
                variante="danger"
                tamanho="sm"
                carregando={tentando}
                textoCarregando="Tentando…"
                onClick={onTentarDeNovo}
              >
                Tentar de novo
              </Botao>
            ) : null}
            {codigo ? <span className={estilos.codigo}>{codigo}</span> : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
