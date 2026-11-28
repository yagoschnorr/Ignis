import { Check } from "lucide-react";
import type { Camadas } from "../types";
import estilos from "./MenuCamadas.module.css";

interface Props {
  camadas: Camadas;
  onMudar: (mudanca: Partial<Camadas>) => void;
  aviso: string | null;
}

const INTERRUPTORES = [
  { chave: "limites", rotulo: "Limites dos municípios", amostra: estilos.amostraLimites },
  { chave: "coropletico", rotulo: "Coroplético da contagem", amostra: estilos.amostraCoropletico },
  { chave: "pontos", rotulo: "Pontos dos focos", amostra: estilos.amostraPontos },
] as const;

/** Menu de camadas (handoff 2.12): mapa de fundo e três interruptores. */
export function MenuCamadas({ camadas, onMudar, aviso }: Props) {
  return (
    <div className={estilos.menu} role="dialog" aria-label="Camadas">
      <p className="eyebrow">MAPA DE FUNDO</p>
      <div className={estilos.fundos}>
        {(["claro", "satelite"] as const).map((fundo) => {
          const escolhido = camadas.fundo === fundo;
          return (
            <button
              key={fundo}
              type="button"
              className={`${estilos.fundo} ${escolhido ? estilos.escolhido : ""}`}
              aria-pressed={escolhido}
              onClick={() => onMudar({ fundo })}
            >
              <span className={`${estilos.miniatura} ${estilos[fundo]}`} aria-hidden="true" />
              <span className={estilos.nomeFundo}>
                {escolhido ? <Check aria-hidden="true" /> : null}
                {fundo === "claro" ? "Claro" : "Satélite"}
              </span>
            </button>
          );
        })}
      </div>
      {aviso ? (
        <p className={estilos.aviso} role="alert">
          {aviso}
        </p>
      ) : null}

      <p className="eyebrow">CAMADAS</p>
      <ul className={estilos.lista}>
        {INTERRUPTORES.map(({ chave, rotulo, amostra }) => (
          <li key={chave}>
            <button
              type="button"
              role="switch"
              aria-checked={camadas[chave]}
              className={estilos.interruptorLinha}
              onClick={() => onMudar({ [chave]: !camadas[chave] })}
            >
              <span className={`${estilos.amostra} ${amostra}`} aria-hidden="true" />
              <span className={estilos.rotulo}>{rotulo}</span>
              <span
                className={`${estilos.interruptor} ${camadas[chave] ? estilos.ligado : ""}`}
                aria-hidden="true"
              />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
