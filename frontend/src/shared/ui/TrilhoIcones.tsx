import type { LucideIcon } from "lucide-react";
import estilos from "./TrilhoIcones.module.css";

export interface ItemTrilho<Id extends string> {
  id: Id;
  /** Texto curto abaixo do ícone ("Mapa"). */
  rotulo: string;
  /** Dica no hover ("Mapa público"). */
  dica: string;
  icone: LucideIcon;
  /** Ponto no canto: pedido rodando (ciano) ou falha (vermelho). */
  indicador?: "andamento" | "falha";
}

interface Props<Id extends string> {
  itens: ItemTrilho<Id>[];
  /** Item fixo no pé do trilho ("Sobre"). */
  itemDoPe?: ItemTrilho<Id>;
  ativo: Id | null;
  onSelecionar: (id: Id) => void;
}

/** id do botão de cada item: app/ usa para devolver o foco depois do Esc. */
export function idDoItemDoTrilho(id: string): string {
  return `trilho-${id}`;
}

/** Trilho de ícones (handoff 2.2): a navegação principal, sempre visível. */
export function TrilhoIcones<Id extends string>({
  itens,
  itemDoPe,
  ativo,
  onSelecionar,
}: Props<Id>) {
  const botao = (item: ItemTrilho<Id>) => {
    const Icone = item.icone;
    const eAtivo = item.id === ativo;
    return (
      <li key={item.id}>
        <button
          type="button"
          id={idDoItemDoTrilho(item.id)}
          className={`${estilos.item} ${eAtivo ? estilos.ativo : ""}`}
          aria-current={eAtivo ? "page" : undefined}
          onClick={() => onSelecionar(item.id)}
        >
          <Icone aria-hidden="true" />
          <span className={estilos.rotulo}>{item.rotulo}</span>
          {item.indicador ? (
            <span
              className={`${estilos.indicador} ${estilos[item.indicador]}`}
              aria-hidden="true"
            />
          ) : null}
          <span className={estilos.dica} aria-hidden="true">
            {item.dica}
          </span>
        </button>
      </li>
    );
  };

  return (
    <nav className={estilos.trilho} aria-label="Navegação principal">
      <ul className={estilos.lista}>{itens.map(botao)}</ul>
      {itemDoPe ? <ul className={`${estilos.lista} ${estilos.pe}`}>{botao(itemDoPe)}</ul> : null}
    </nav>
  );
}
