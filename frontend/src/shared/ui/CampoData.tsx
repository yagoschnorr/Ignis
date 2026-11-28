import { Calendar, TriangleAlert } from "lucide-react";
import estilos from "./CampoData.module.css";

interface Props {
  id: string;
  rotulo: string;
  /** Data no formato do contrato (AAAA-MM-DD, horário de Belém) ou "" se vazio. */
  valor: string;
  onChange: (valor: string) => void;
  onBlur?: () => void;
  /** Mensagem de erro do handoff (seção 6); deixa o campo em vermelho. */
  erro?: string;
  ajuda?: string;
  desabilitado?: boolean;
  min?: string;
  max?: string;
}

/**
 * Campo de data (handoff 2.4). Usa o seletor de data do navegador, que mostra
 * dd/mm/aaaa no Brasil e devolve AAAA-MM-DD, o formato de C-6.1.
 * O handoff desenha "dd/mm/aaaa hh:mm", mas a API recebe só a data (dias
 * inteiros, D-1.3); a decisão sobre a hora fica para a 4B.3 (D-4B1.5).
 */
export function CampoData({
  id,
  rotulo,
  valor,
  onChange,
  onBlur,
  erro,
  ajuda,
  desabilitado,
  min,
  max,
}: Props) {
  const idErro = `${id}-erro`;
  const idAjuda = `${id}-ajuda`;
  const descricao =
    [erro ? idErro : "", ajuda ? idAjuda : ""].filter(Boolean).join(" ") || undefined;
  return (
    <div className={estilos.campo}>
      <label htmlFor={id} className={estilos.rotulo}>
        {rotulo}
      </label>
      <div className={`${estilos.caixa} ${erro ? estilos.comErro : ""}`}>
        <Calendar aria-hidden="true" className={estilos.icone} />
        <input
          id={id}
          type="date"
          className={`${estilos.entrada} tnum`}
          value={valor}
          min={min}
          max={max}
          disabled={desabilitado}
          aria-invalid={erro ? true : undefined}
          aria-describedby={descricao}
          onChange={(evento) => onChange(evento.target.value)}
          onBlur={onBlur}
        />
      </div>
      {erro ? (
        <p id={idErro} className={estilos.erro}>
          <TriangleAlert aria-hidden="true" />
          {erro}
        </p>
      ) : null}
      {ajuda ? (
        <p id={idAjuda} className={estilos.ajuda}>
          {ajuda}
        </p>
      ) : null}
    </div>
  );
}
