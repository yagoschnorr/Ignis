import { ChevronLeft } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { Esqueleto } from "./Esqueleto";
import estilos from "./PainelLateral.module.css";

interface Props {
  /** Rótulo acima do título, em caixa alta ("NOVO RELATÓRIO"). */
  eyebrow: string;
  titulo: string;
  /** Linha extra do cabeçalho (selo, código do pedido). */
  extra?: ReactNode;
  children?: ReactNode;
  /** Rodapé com a ação principal. */
  rodape?: ReactNode;
  /** 720 de largura (Histórico) em vez de 400. */
  largo?: boolean;
  /** false = recolhido: só a aba colada ao trilho. */
  aberto: boolean;
  onRecolher: () => void;
  onReabrir: () => void;
  /** Nome do painel na aba recolhida (texto vertical). */
  rotuloRecolhido: string;
  carregando?: boolean;
}

/**
 * Painel lateral (handoff 2.3). Ao abrir, o foco vai para o título (7.2), para o
 * leitor de tela anunciar a tela nova. O Esc é tratado em app/, que também
 * devolve o foco ao item do trilho.
 */
export function PainelLateral({
  eyebrow,
  titulo,
  extra,
  children,
  rodape,
  largo = false,
  aberto,
  onRecolher,
  onReabrir,
  rotuloRecolhido,
  carregando = false,
}: Props) {
  const tituloRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (aberto) tituloRef.current?.focus();
  }, [aberto, titulo]);

  if (!aberto) {
    return (
      <button
        type="button"
        className={estilos.aba}
        onClick={onReabrir}
        aria-label={`Abrir o painel ${rotuloRecolhido}`}
      >
        <span className={estilos.abaTexto}>{rotuloRecolhido}</span>
      </button>
    );
  }

  return (
    <section
      className={`${estilos.painel} ${largo ? estilos.largo : ""}`}
      aria-labelledby="painel-titulo"
    >
      <div className={estilos.cabecalho}>
        <div className={estilos.titulos}>
          <span className="eyebrow">{eyebrow}</span>
          <h2 id="painel-titulo" className={estilos.titulo} tabIndex={-1} ref={tituloRef}>
            {titulo}
          </h2>
          {extra ? <div className={estilos.extra}>{extra}</div> : null}
        </div>
        <button
          type="button"
          className={estilos.recolher}
          onClick={onRecolher}
          aria-label="Recolher o painel"
        >
          <ChevronLeft aria-hidden="true" />
        </button>
      </div>

      <div className={estilos.corpo} aria-busy={carregando || undefined}>
        {carregando ? (
          <>
            <Esqueleto altura="var(--type-num-lg-line)" />
            <Esqueleto altura="var(--progresso-trilho-h)" forma="pilula" />
            <Esqueleto altura="var(--space-16)" />
          </>
        ) : (
          children
        )}
      </div>

      {rodape ? <div className={estilos.rodape}>{rodape}</div> : null}
    </section>
  );
}
