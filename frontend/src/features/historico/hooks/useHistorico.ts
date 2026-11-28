import { useCallback, useEffect, useState } from "react";
import { ErroApi } from "@/shared/api";
import { buscarHistorico } from "../api";
import type { ItemDoHistorico } from "../types";

export interface SituacaoHistorico {
  estado: "carregando" | "pronto" | "erro";
  itens: ItemDoHistorico[];
  erro: ErroApi | null;
  atualizando: boolean;
}

/** Lista de pedidos (C-6.6). Lê ao abrir o painel e quando o usuário clica em "Atualizar". */
export function useHistorico() {
  const [situacao, setSituacao] = useState<SituacaoHistorico>({
    estado: "carregando",
    itens: [],
    erro: null,
    atualizando: false,
  });
  const [versao, setVersao] = useState(0);

  useEffect(() => {
    const controle = new AbortController();
    buscarHistorico(controle.signal)
      .then((historico) =>
        setSituacao({ estado: "pronto", itens: historico.itens, erro: null, atualizando: false }),
      )
      .catch((erro: unknown) => {
        if (controle.signal.aborted) return;
        const falha =
          erro instanceof ErroApi ? erro : new ErroApi(0, "resposta_invalida", String(erro), 1);
        // Já havia uma lista: ela continua na tela, com o erro.
        setSituacao((atual) => ({
          ...atual,
          estado: atual.itens.length ? "pronto" : "erro",
          erro: falha,
          atualizando: false,
        }));
      });
    return () => controle.abort();
  }, [versao]);

  const atualizar = useCallback(() => {
    setSituacao((atual) => ({ ...atual, atualizando: true, erro: null }));
    setVersao((v) => v + 1);
  }, []);

  return { ...situacao, atualizar };
}
