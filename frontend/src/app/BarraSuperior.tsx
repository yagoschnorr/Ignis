import { Clock, Flame, Plus, RefreshCw, WifiOff } from "lucide-react";
import type { ReactNode } from "react";
import { Botao, SeloStatus } from "@/shared/ui";
import estilos from "./BarraSuperior.module.css";

interface Props {
  /** Com o painel "Novo relatório" aberto, a ação vira "Histórico" (tela 2). */
  acao: "novo-relatorio" | "historico";
  onNovoRelatorio: () => void;
  onHistorico: () => void;
  /** Estado do sistema à direita (selo + texto), ex.: "Último relatório: 01/07/2024 – 31/12/2024". */
  estado?: ReactNode;
  /** Servidor fora (tela 8b): a barra troca o estado por "Sem conexão com o servidor". */
  semConexao?: boolean;
  tentandoDeNovo?: boolean;
  onTentarDeNovo?: () => void;
}

// Selo "Dados fictícios": só com VITE_DADOS_FICTICIOS=true (protótipo com dados inventados).
const DADOS_FICTICIOS = import.meta.env.VITE_DADOS_FICTICIOS === "true";

/** Barra superior (handoff 2.1): marca, contexto, estado do sistema e a ação principal. */
export function BarraSuperior({
  acao,
  onNovoRelatorio,
  onHistorico,
  estado,
  semConexao = false,
  tentandoDeNovo = false,
  onTentarDeNovo,
}: Props) {
  return (
    <header className={estilos.barra}>
      <div className={estilos.marca}>
        <span className={estilos.simbolo} aria-hidden="true">
          <Flame />
        </span>
        <span className={estilos.nome}>Ignis</span>
      </div>
      <span className={estilos.divisor} aria-hidden="true" />
      <span className={estilos.contexto}>Focos de queimada · Pará</span>
      {DADOS_FICTICIOS ? <SeloStatus tipo="DADOS_FICTICIOS" /> : null}

      <div className={estilos.espaco} />
      {semConexao ? (
        <>
          <span className={estilos.semConexao} role="alert">
            <WifiOff aria-hidden="true" />
            Sem conexão com o servidor
          </span>
          <Botao
            tamanho="sm"
            variante="dark"
            icone={<RefreshCw aria-hidden="true" />}
            carregando={tentandoDeNovo}
            textoCarregando="Tentando…"
            onClick={onTentarDeNovo}
          >
            Tentar de novo
          </Botao>
        </>
      ) : (
        <>
          {estado ? <div className={estilos.estado}>{estado}</div> : null}
          {acao === "novo-relatorio" ? (
            <Botao tamanho="sm" icone={<Plus aria-hidden="true" />} onClick={onNovoRelatorio}>
              Novo relatório
            </Botao>
          ) : (
            <Botao
              tamanho="sm"
              variante="dark"
              icone={<Clock aria-hidden="true" />}
              onClick={onHistorico}
            >
              Histórico
            </Botao>
          )}
        </>
      )}
    </header>
  );
}
