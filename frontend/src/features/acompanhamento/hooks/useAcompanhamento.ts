import { useEffect, useState } from "react";
import { ErroApi } from "@/shared/api";
import { buscarPedido } from "../api";
import type { Pedido } from "../types";

/** Uma consulta a cada 2 s (RF-4B3.3). */
export const INTERVALO_CONSULTA_MS = 2000;
const STATUS_FINAIS = ["CONCLUIDO", "FALHOU"];

export interface SituacaoAcompanhamento {
  /** Última situação lida (null antes da primeira resposta). */
  pedido: Pedido | null;
  /** Erro da última consulta. O pedido na tela continua sendo o anterior. */
  erro: ErroApi | null;
}

interface Carga extends SituacaoAcompanhamento {
  pedidoId: string;
}

/**
 * Consulta GET /relatorios/{id} a cada 2 s (RF-4B3.3, tela 3).
 *
 * Para quando:
 * - o pedido chega a CONCLUIDO ou FALHOU (não muda mais, C-2);
 * - a aba fica oculta (visibilitychange): ninguém está vendo, então não gasta
 *   chamadas. Ao voltar para a aba, consulta na hora e retoma.
 *
 * Usa setTimeout depois de cada resposta (e não setInterval): uma consulta
 * lenta nunca se sobrepõe à próxima.
 */
export function useAcompanhamento(pedidoId: string | null): SituacaoAcompanhamento {
  const [carga, setCarga] = useState<Carga | null>(null);

  useEffect(() => {
    if (!pedidoId) return;
    const id = pedidoId;
    const controle = new AbortController();
    let encerrado = false;
    let final = false;
    let consultando = false;
    let relogio: ReturnType<typeof setTimeout> | undefined;

    async function consultar() {
      relogio = undefined;
      if (encerrado || final || consultando || document.hidden) return;
      consultando = true;
      try {
        const pedido = await buscarPedido(id, controle.signal);
        if (encerrado) return;
        final = STATUS_FINAIS.includes(pedido.status);
        setCarga({ pedidoId: id, pedido, erro: null });
      } catch (erro) {
        if (encerrado) return;
        const falha =
          erro instanceof ErroApi ? erro : new ErroApi(0, "resposta_invalida", String(erro), 1);
        // 404: o pedido não existe; repetir não muda nada.
        if (falha.status === 404) final = true;
        setCarga((atual) => ({
          pedidoId: id,
          pedido: atual?.pedidoId === id ? atual.pedido : null,
          erro: falha,
        }));
      } finally {
        consultando = false;
      }
      if (!final && !encerrado && !document.hidden)
        relogio = setTimeout(consultar, INTERVALO_CONSULTA_MS);
    }

    function aoMudarVisibilidade() {
      // Voltou para a aba: consulta na hora, se não houver consulta agendada.
      if (!document.hidden && relogio === undefined) void consultar();
    }

    document.addEventListener("visibilitychange", aoMudarVisibilidade);
    void consultar();
    return () => {
      encerrado = true;
      controle.abort();
      clearTimeout(relogio);
      document.removeEventListener("visibilitychange", aoMudarVisibilidade);
    };
  }, [pedidoId]);

  if (!pedidoId || !carga || carga.pedidoId !== pedidoId) return { pedido: null, erro: null };
  return { pedido: carga.pedido, erro: carga.erro };
}
