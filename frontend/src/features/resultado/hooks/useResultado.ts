import { useCallback, useEffect, useRef, useState } from "react";
import { ErroApi } from "@/shared/api";
import { buscarResultado } from "../api";
import type { Resultado } from "../types";

/** Renova os links se faltar menos que isto para vencerem (eles valem 15 min, C-6.3). */
const MARGEM_LINKS_MS = 30_000;

export interface SituacaoResultado {
  estado: "vazio" | "carregando" | "pronto" | "erro";
  resultado: Resultado | null;
  erro: ErroApi | null;
}

interface Carga {
  pedidoId: string;
  resultado: Resultado | null;
  erro: ErroApi | null;
}

/**
 * Resultado de um pedido CONCLUIDO (C-6.3): métricas, municípios e links.
 *
 * Os links pré-assinados vencem em 15 min (o S3 responderia 403). Antes de
 * baixar, `linksValidos()` confere o vencimento e, se precisar, chama a API de
 * novo para ter links novos (RF-4B4.1).
 */
export function useResultado(pedidoId: string | null) {
  const [carga, setCarga] = useState<Carga | null>(null);
  const [versao, setVersao] = useState(0);
  const atual = useRef<Resultado | null>(null);

  useEffect(() => {
    if (!pedidoId) return;
    const id = pedidoId;
    const controle = new AbortController();
    buscarResultado(id, controle.signal)
      .then((resultado) => {
        atual.current = resultado;
        setCarga({ pedidoId: id, resultado, erro: null });
      })
      .catch((erro: unknown) => {
        if (controle.signal.aborted) return;
        const falha =
          erro instanceof ErroApi ? erro : new ErroApi(0, "resposta_invalida", String(erro), 1);
        setCarga({ pedidoId: id, resultado: null, erro: falha });
      });
    return () => controle.abort();
  }, [pedidoId, versao]);

  /** Tenta de novo depois de um erro (o estado volta para "carregando"). */
  const recarregar = useCallback(() => {
    setCarga(null);
    setVersao((v) => v + 1);
  }, []);

  /** Resultado com links que ainda valem: renova antes se estiverem para vencer. */
  const linksValidos = useCallback(async (): Promise<Resultado | null> => {
    const resultado = atual.current;
    if (!pedidoId) return null;
    if (resultado && Date.parse(resultado.links_expiram_em) - Date.now() > MARGEM_LINKS_MS)
      return resultado;
    const novo = await buscarResultado(pedidoId);
    atual.current = novo;
    setCarga({ pedidoId, resultado: novo, erro: null });
    return novo;
  }, [pedidoId]);

  let situacao: SituacaoResultado;
  if (!pedidoId) situacao = { estado: "vazio", resultado: null, erro: null };
  else if (!carga || carga.pedidoId !== pedidoId)
    situacao = { estado: "carregando", resultado: null, erro: null };
  else if (carga.erro) situacao = { estado: "erro", resultado: null, erro: carga.erro };
  else situacao = { estado: "pronto", resultado: carga.resultado, erro: null };

  return { ...situacao, recarregar, linksValidos };
}

export type ResultadoDoHook = ReturnType<typeof useResultado>;
