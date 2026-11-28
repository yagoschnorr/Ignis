import { ChevronDown, ChevronRight } from "lucide-react";
import { useState } from "react";
import { CreditoDados, Esqueleto } from "@/shared/ui";
import { formatarPeriodo } from "@/shared/utils";
import { FAIXAS, FAIXAS_CURTAS, TOKENS_CLASSES } from "../classes";
import estilos from "./LegendaMapa.module.css";

interface Props {
  /** vertical com o painel fechado; horizontal com o painel aberto (handoff 2.11). */
  forma: "vertical" | "horizontal";
  titulo: string;
  periodo: { inicio: string; fim: string } | null;
  carregando?: boolean;
  /** Sem relatório para mostrar: a legenda começa recolhida (tela 1, estado vazio). */
  recolhidaNoInicio?: boolean;
  /** Pedido em andamento: mostra "Ainda não processado" (handoff 2.11). */
  comPendentes?: boolean;
}

function Extras({ comPendentes, curto }: { comPendentes: boolean; curto: boolean }) {
  return (
    <ul className={estilos.extras}>
      {comPendentes ? (
        <li>
          <span className={`${estilos.amostra} ${estilos.pendente}`} aria-hidden="true" />
          {curto ? "Não processado" : "Ainda não processado"}
        </li>
      ) : null}
      <li>
        <span className={`${estilos.amostra} ${estilos.semFocos}`} aria-hidden="true" />
        Sem focos
      </li>
      <li>
        <span className={estilos.ponto} aria-hidden="true" />
        Foco detectado
      </li>
    </ul>
  );
}

/** Legenda do coroplético (handoff 2.11). */
export function LegendaMapa({
  forma,
  titulo,
  periodo,
  carregando = false,
  recolhidaNoInicio = false,
  comPendentes = false,
}: Props) {
  const [recolhida, setRecolhida] = useState(recolhidaNoInicio);

  if (recolhida) {
    return (
      <button
        type="button"
        className={`${estilos.pilula} ${forma === "vertical" ? estilos.pilulaVertical : estilos.pilulaHorizontal}`}
        onClick={() => setRecolhida(false)}
      >
        <span className={estilos.miniRampa} aria-hidden="true">
          {TOKENS_CLASSES.map((token) => (
            <span key={token} style={{ background: `var(${token})` }} />
          ))}
        </span>
        Legenda
        <ChevronRight aria-hidden="true" />
      </button>
    );
  }

  if (forma === "horizontal") {
    return (
      <section className={`${estilos.legenda} ${estilos.horizontal}`} aria-label={titulo}>
        <div className={estilos.colunaTitulo}>
          <h3 className={estilos.titulo}>{titulo}</h3>
          {periodo ? (
            <span className="tnum">{formatarPeriodo(periodo.inicio, periodo.fim)} · Belém</span>
          ) : null}
          <CreditoDados className={estilos.creditoNaLegenda} />
        </div>
        <ul className={estilos.rampa}>
          {TOKENS_CLASSES.map((token, indice) => (
            <li key={token}>
              {carregando ? (
                <Esqueleto largura="var(--legenda-rampa-w)" altura="var(--legenda-rampa-h)" />
              ) : (
                <span
                  className={estilos.amostraRampa}
                  style={{ background: `var(${token})` }}
                  aria-hidden="true"
                />
              )}
              <span className={estilos.rotuloRampa}>{FAIXAS_CURTAS[indice]}</span>
            </li>
          ))}
        </ul>
        <Extras comPendentes={comPendentes} curto />
      </section>
    );
  }

  return (
    <section className={`${estilos.legenda} ${estilos.vertical}`} aria-label={titulo}>
      <div className={estilos.cabecalho}>
        <h3 className={estilos.titulo}>{titulo}</h3>
        <button
          type="button"
          className={estilos.recolher}
          aria-label="Recolher a legenda"
          onClick={() => setRecolhida(true)}
        >
          <ChevronDown aria-hidden="true" />
        </button>
      </div>
      <ul className={estilos.classes}>
        {TOKENS_CLASSES.map((token, indice) => (
          <li key={token}>
            {carregando ? (
              <Esqueleto largura="var(--legenda-amostra-w)" altura="var(--legenda-amostra-h)" />
            ) : (
              <span
                className={estilos.amostra}
                style={{ background: `var(${token})` }}
                aria-hidden="true"
              />
            )}
            <span className="tnum">{FAIXAS[indice]}</span>
          </li>
        ))}
      </ul>
      <hr className={estilos.divisor} />
      <Extras comPendentes={comPendentes} curto={false} />
      {periodo ? (
        <p className={estilos.periodo}>
          Período: <strong className="tnum">{formatarPeriodo(periodo.inicio, periodo.fim)}</strong>{" "}
          · Horário de Belém
        </p>
      ) : null}
    </section>
  );
}
