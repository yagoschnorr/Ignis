import { useEffect, useState } from "react";
import { ErroApi } from "@/shared/api";
import { baixarFocos, baixarMunicipios, buscarMapaDoPedido } from "../api";
import type { DadosDoMapa, EstadoCarga } from "../types";

export interface SituacaoMapaDoPedido {
  estado: EstadoCarga;
  dados: DadosDoMapa | null;
  erro: ErroApi | null;
}

interface Carga extends SituacaoMapaDoPedido {
  pedidoId: string;
}

/**
 * Mapa de um pedido concluído (C-6.5): os dois GeoJSON por link pré-assinado.
 * Sem pedido (null), devolve "vazio". Pedido que não está CONCLUIDO dá erro
 * com codigo "pedido_nao_concluido" (409).
 */
export function useMapaDoPedido(pedidoId: string | null): SituacaoMapaDoPedido {
  const [carga, setCarga] = useState<Carga | null>(null);

  useEffect(() => {
    if (!pedidoId) return;
    const controle = new AbortController();

    async function carregar(id: string) {
      try {
        const mapa = await buscarMapaDoPedido(id, controle.signal);
        const [municipios, focos] = await Promise.all([
          baixarMunicipios(mapa.municipios_geojson_url, controle.signal),
          baixarFocos(mapa.focos_geojson_url, controle.signal),
        ]);
        setCarga({ pedidoId: id, estado: "pronto", dados: { municipios, focos }, erro: null });
      } catch (erro) {
        if (controle.signal.aborted) return;
        const falha =
          erro instanceof ErroApi ? erro : new ErroApi(0, "resposta_invalida", String(erro), 1);
        setCarga({ pedidoId: id, estado: "erro", dados: null, erro: falha });
      }
    }

    void carregar(pedidoId);
    return () => controle.abort();
  }, [pedidoId]);

  if (!pedidoId) return { estado: "vazio", dados: null, erro: null };
  // Pedido novo e a carga ainda é do anterior: está carregando.
  if (!carga || carga.pedidoId !== pedidoId)
    return { estado: "carregando", dados: null, erro: null };
  return { estado: carga.estado, dados: carga.dados, erro: carga.erro };
}
