import { useCallback, useEffect, useRef, useState } from "react";
import { ErroApi } from "@/shared/api";
import { baixarFocos, baixarMunicipios, buscarMapaPublico } from "../api";
import type { DadosDoMapa, EstadoCarga, MapaPublico } from "../types";

/** A cada 60 s o mapa público é lido de novo (handoff 5.3; mesmo prazo do cache da API). */
export const INTERVALO_ATUALIZACAO_MS = 60_000;

export interface SituacaoMapaPublico {
  estado: EstadoCarga;
  publico: MapaPublico | null;
  dados: DadosDoMapa | null;
  /** Erro da última leitura. Com estado "pronto", o mapa na tela é o anterior. */
  erro: ErroApi | null;
  atualizando: boolean;
}

const INICIAL: SituacaoMapaPublico = {
  estado: "carregando",
  publico: null,
  dados: null,
  erro: null,
  atualizando: false,
};

function comoErroApi(erro: unknown): ErroApi {
  if (erro instanceof ErroApi) return erro;
  return new ErroApi(0, "resposta_invalida", String(erro), 1);
}

/**
 * Mapa público da tela 1 (RF-4B2.7): o último relatório concluído (C-6.7).
 *
 * - "vazio": a API respondeu 404 sem_mapa_publico (nenhum pedido concluído ainda);
 * - os GeoJSON só são baixados de novo quando o pedido publicado muda;
 * - se uma atualização falha, o mapa anterior continua na tela, com o erro.
 */
export function useMapaPublico(): SituacaoMapaPublico & { atualizar: () => void } {
  const [situacao, setSituacao] = useState<SituacaoMapaPublico>(INICIAL);
  const [versao, setVersao] = useState(0);
  // Último pedido baixado: evita baixar os GeoJSON de novo a cada minuto.
  const ultimo = useRef<{ pedidoId: string; dados: DadosDoMapa | null } | null>(null);

  const atualizar = useCallback(() => {
    setSituacao((atual) => ({ ...atual, atualizando: true }));
    setVersao((v) => v + 1);
  }, []);

  useEffect(() => {
    const controle = new AbortController();
    const sinal = controle.signal;

    async function carregar() {
      try {
        const publico = await buscarMapaPublico(sinal);
        let dados = ultimo.current?.pedidoId === publico.pedido_id ? ultimo.current.dados : null;
        if (!dados && publico.municipios_geojson_url && publico.focos_geojson_url) {
          const [municipios, focos] = await Promise.all([
            baixarMunicipios(publico.municipios_geojson_url, sinal),
            baixarFocos(publico.focos_geojson_url, sinal),
          ]);
          dados = { municipios, focos };
        }
        ultimo.current = { pedidoId: publico.pedido_id, dados };
        setSituacao({ estado: "pronto", publico, dados, erro: null, atualizando: false });
      } catch (erro) {
        if (sinal.aborted) return;
        const falha = comoErroApi(erro);
        if (falha.codigo === "sem_mapa_publico") {
          ultimo.current = null;
          setSituacao({ ...INICIAL, estado: "vazio" });
          return;
        }
        setSituacao((atual) => ({
          ...atual,
          estado: atual.publico ? "pronto" : "erro",
          erro: falha,
          atualizando: false,
        }));
      }
    }

    void carregar();
    return () => controle.abort();
  }, [versao]);

  useEffect(() => {
    const relogio = setInterval(atualizar, INTERVALO_ATUALIZACAO_MS);
    return () => clearInterval(relogio);
  }, [atualizar]);

  return { ...situacao, atualizar };
}
