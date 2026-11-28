import { Check, Info, Pause, X } from "lucide-react";
import type { StatusPedido } from "../api";
import { Esqueleto } from "./Esqueleto";
import { Girador } from "./Girador";
import estilos from "./SeloStatus.module.css";

/** Status da API (C-2) e as duas variantes extras do handoff. */
export type TipoSelo = StatusPedido | "PAUSADO" | "DADOS_FICTICIOS";

const TEXTO: Record<TipoSelo, string> = {
  RECEBIDO: "Recebido",
  PROCESSANDO: "Processando",
  CONSOLIDANDO: "Consolidando",
  CONCLUIDO: "Concluído",
  FALHOU: "Falhou",
  PAUSADO: "Pausado",
  DADOS_FICTICIOS: "Dados fictícios",
};

function Marcador({ tipo }: { tipo: TipoSelo }) {
  switch (tipo) {
    case "RECEBIDO":
      return <span className={estilos.ponto} />;
    case "PROCESSANDO":
      return <span className={`${estilos.ponto} ${estilos.pulsando}`} />;
    case "CONSOLIDANDO":
      return <Girador pequeno />;
    case "CONCLUIDO":
      return <Check aria-hidden="true" />;
    case "FALHOU":
      return <X aria-hidden="true" />;
    case "PAUSADO":
      return <Pause aria-hidden="true" />;
    case "DADOS_FICTICIOS":
      return <Info aria-hidden="true" />;
  }
}

interface Props {
  tipo: TipoSelo;
  /** Versão para a barra superior escura (handoff 2.1). */
  escuro?: boolean;
  /** Fundo transparente com borda na cor do texto. */
  contorno?: boolean;
  carregando?: boolean;
  /** Use quando o selo muda ao vivo: leitores de tela anunciam a mudança. */
  aoVivo?: boolean;
}

/** Selo de status do pedido (handoff 2.6): pílula com marcador e texto em caixa alta. */
export function SeloStatus({
  tipo,
  escuro = false,
  contorno = false,
  carregando = false,
  aoVivo = false,
}: Props) {
  if (carregando) {
    return (
      <Esqueleto
        largura="calc(var(--space-16) + var(--space-12))"
        altura="var(--selo-h)"
        forma="pilula"
        escuro={escuro}
      />
    );
  }
  const classes = [
    estilos.selo,
    estilos[tipo],
    escuro ? estilos.escuro : "",
    contorno ? estilos.contorno : "",
  ].join(" ");
  return (
    <span className={classes} role={aoVivo ? "status" : undefined}>
      <Marcador tipo={tipo} />
      {TEXTO[tipo]}
    </span>
  );
}
