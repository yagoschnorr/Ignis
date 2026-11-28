import { Clock } from "lucide-react";
import estilos from "./AvisoAtualizacao.module.css";
import { Girador } from "./Girador";

interface Props {
  /** Idade do dado em segundos (agora − quando foi lido). null enquanto não carregou. */
  idadeSegundos: number | null;
  atualizando?: boolean;
  /** A última tentativa de atualizar falhou: o dado na tela é o anterior. */
  falhou?: boolean;
  onAtualizar?: () => void;
  className?: string;
}

/** Faixa da idade, com o mesmo texto da tabela do handoff 2.14. */
function textoDaIdade(segundos: number): { faixa: "agora" | "recente" | "velho"; quando: string } {
  const minutos = Math.floor(segundos / 60);
  if (minutos <= 1) return { faixa: "agora", quando: "agora" };
  if (minutos < 3) return { faixa: "recente", quando: `há ${minutos} min` };
  if (minutos < 60) return { faixa: "velho", quando: `há ${minutos} min` };
  return { faixa: "velho", quando: `há ${Math.floor(minutos / 60)} h` };
}

/**
 * Aviso "Atualizado há N min" (handoff 2.14): mostra ao usuário que o mapa
 * público pode estar desatualizado (cache da API, C-9).
 */
export function AvisoAtualizacao({
  idadeSegundos,
  atualizando = false,
  falhou = false,
  onAtualizar,
  className = "",
}: Props) {
  if (idadeSegundos === null && !atualizando) return null;

  if (atualizando) {
    return (
      <div className={`${estilos.aviso} ${className}`} role="status">
        <Girador />
        Atualizando…
      </div>
    );
  }

  const { faixa, quando } = textoDaIdade(idadeSegundos ?? 0);
  if (falhou) {
    return (
      <div className={`${estilos.aviso} ${estilos.falhou} ${className}`} role="status">
        Não atualizou <strong>{quando === "agora" ? "agora" : quando}</strong>
        {onAtualizar ? (
          <button type="button" className={estilos.link} onClick={onAtualizar}>
            Tentar de novo
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <div className={`${estilos.aviso} ${estilos[faixa]} ${className}`} role="status">
      {faixa === "agora" ? (
        <span className={estilos.ponto} aria-hidden="true" />
      ) : (
        <Clock aria-hidden="true" />
      )}
      Atualizado <strong className="tnum">{quando}</strong>
      {faixa === "velho" && onAtualizar ? (
        <button type="button" className={estilos.link} onClick={onAtualizar}>
          Atualizar
        </button>
      ) : null}
    </div>
  );
}
