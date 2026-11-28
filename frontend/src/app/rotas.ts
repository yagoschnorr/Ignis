/**
 * Rotas do front por hash (D-4B3.2): /#/pedidos/<id>, /#/pedidos/<id>/municipios/<cod>,
 * /#/novo, /#/historico.
 *
 * Por que hash: as rotas do handoff (/relatorios/:id) são os mesmos caminhos da
 * API, e recarregar a página traria o JSON da API. Com o "#", o servidor sempre
 * entrega a mesma página (index.html) e o app lê a rota no navegador. Não precisa
 * de biblioteca de rotas nem de regra nova na API (C-6.9).
 */
import { useCallback, useEffect, useState } from "react";

export type Rota =
  | { tela: "inicio" }
  | { tela: "novo" }
  | { tela: "pedido"; pedidoId: string }
  | { tela: "municipio"; pedidoId: string; codIbge: string }
  | { tela: "historico" }
  | { tela: "sobre" };

export function lerRota(hash: string): Rota {
  const caminho = hash.replace(/^#/, "");
  const municipio = caminho.match(/^\/pedidos\/([0-9a-f-]{36})\/municipios\/(15\d{5})$/);
  if (municipio?.[1] && municipio[2])
    return { tela: "municipio", pedidoId: municipio[1], codIbge: municipio[2] };
  const pedido = caminho.match(/^\/pedidos\/([0-9a-f-]{36})$/);
  if (pedido?.[1]) return { tela: "pedido", pedidoId: pedido[1] };
  if (caminho === "/novo") return { tela: "novo" };
  if (caminho === "/historico") return { tela: "historico" };
  if (caminho === "/sobre") return { tela: "sobre" };
  return { tela: "inicio" };
}

export function hashDaRota(rota: Rota): string {
  switch (rota.tela) {
    case "pedido":
      return `#/pedidos/${rota.pedidoId}`;
    case "municipio":
      return `#/pedidos/${rota.pedidoId}/municipios/${rota.codIbge}`;
    case "inicio":
      return "#/";
    default:
      return `#/${rota.tela}`;
  }
}

/** A rota atual e uma função para ir a outra (o botão Voltar do navegador também funciona). */
export function useRota(): [Rota, (rota: Rota) => void] {
  const [rota, setRota] = useState<Rota>(() => lerRota(window.location.hash));

  useEffect(() => {
    const aoMudar = () => setRota(lerRota(window.location.hash));
    window.addEventListener("hashchange", aoMudar);
    return () => window.removeEventListener("hashchange", aoMudar);
  }, []);

  const navegar = useCallback((nova: Rota) => {
    const hash = hashDaRota(nova);
    if (window.location.hash !== hash) window.location.hash = hash;
    setRota(nova); // não espera o hashchange: a tela muda no mesmo clique
  }, []);

  return [rota, navegar];
}
