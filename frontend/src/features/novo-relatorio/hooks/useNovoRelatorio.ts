import { useRef, useState } from "react";
import { ErroApi } from "@/shared/api";
import { hojeEmBelem, novaChaveIdempotencia } from "@/shared/utils";
import { criarPedido } from "../api";
import type { ErrosDoPeriodo, NovoPedido } from "../types";
import { ATALHO_2024, validarPeriodo } from "../validacao";

export const ID_INICIO = "novo-inicio";
export const ID_FIM = "novo-fim";

/**
 * Estado e envio do formulário "Novo relatório" (tela 2).
 *
 * Idempotency-Key (RF-4B3.2):
 * - gerada com novaChaveIdempotencia() UMA vez por envio; requisitar() repete a
 *   mesma chave nas tentativas automáticas;
 * - se o envio falhou (servidor fora) e o usuário clica de novo SEM mudar o
 *   período, a chave é a mesma: se o pedido chegou a ser criado, a API devolve
 *   o mesmo pedido em vez de criar outro;
 * - um novo clique enquanto o envio está em andamento é ignorado.
 */
export function useNovoRelatorio(onCriado: (pedidoId: string) => void) {
  const [inicio, setInicio] = useState("");
  const [fim, setFim] = useState("");
  const [tocados, setTocados] = useState({ inicio: false, fim: false });
  const [tentouEnviar, setTentouEnviar] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erroServidor, setErroServidor] = useState<ErroApi | null>(null);
  const [erroDaApi, setErroDaApi] = useState<string | null>(null);
  // Ref, e não estado: o segundo clique pode chegar antes de o React redesenhar.
  const emAndamento = useRef(false);
  const ultimaTentativa = useRef<{ corpo: string; chave: string } | null>(null);

  const erros: ErrosDoPeriodo = validarPeriodo(inicio, fim, hojeEmBelem());
  // Erro só aparece depois de sair do campo ou de tentar enviar (tela 8a).
  const errosVisiveis: ErrosDoPeriodo = {
    inicio: tocados.inicio || tentouEnviar ? erros.inicio : undefined,
    // 422 da API usa a mesma apresentação, no campo de fim (handoff 3, tela 8a).
    fim: (tocados.fim || tentouEnviar ? erros.fim : undefined) ?? erroDaApi ?? undefined,
  };
  const quantidadeDeErros = [errosVisiveis.inicio, errosVisiveis.fim].filter(Boolean).length;
  const atalhoAtivo = inicio === ATALHO_2024.inicio && fim === ATALHO_2024.fim;

  function mudarInicio(valor: string) {
    setInicio(valor);
    setErroDaApi(null);
  }
  function mudarFim(valor: string) {
    setFim(valor);
    setErroDaApi(null);
  }
  function aplicarAtalho() {
    setInicio(ATALHO_2024.inicio);
    setFim(ATALHO_2024.fim);
    setErroDaApi(null);
  }
  function tocar(campo: "inicio" | "fim") {
    setTocados((atual) => ({ ...atual, [campo]: true }));
  }

  async function enviar() {
    if (emAndamento.current) return; // clique duplo: o primeiro envio continua sozinho
    setTentouEnviar(true);
    if (erros.inicio || erros.fim) {
      // O foco vai para o primeiro campo inválido (handoff 7.2).
      document.getElementById(erros.inicio ? ID_INICIO : ID_FIM)?.focus();
      return;
    }
    emAndamento.current = true;
    setEnviando(true);
    setErroServidor(null);

    // Tudo dentro do try: qualquer erro cai no catch e o finally libera o botão.
    // Antes, um erro ao gerar a chave escapava daqui e o botão ficava para sempre
    // em "Enviando pedido...".
    try {
      const corpo: NovoPedido = { data_inicio: inicio, data_fim: fim, satelite: "referencia" };
      const texto = JSON.stringify(corpo);
      if (ultimaTentativa.current?.corpo !== texto) {
        ultimaTentativa.current = { corpo: texto, chave: novaChaveIdempotencia() };
      }
      const pedido = await criarPedido(corpo, ultimaTentativa.current.chave);
      ultimaTentativa.current = null; // o próximo relatório usa uma chave nova
      onCriado(pedido.pedido_id);
    } catch (erro) {
      const falha =
        erro instanceof ErroApi ? erro : new ErroApi(0, "resposta_invalida", String(erro), 1);
      if (falha.status === 422) {
        setErroDaApi(falha.detalhe); // período recusado pela API: mesma tela 8a
      } else {
        setErroServidor(falha); // os dados preenchidos continuam no formulário
      }
    } finally {
      emAndamento.current = false;
      setEnviando(false);
    }
  }

  return {
    inicio,
    fim,
    errosVisiveis,
    quantidadeDeErros,
    atalhoAtivo,
    enviando,
    erroServidor,
    mudarInicio,
    mudarFim,
    aplicarAtalho,
    tocar,
    enviar,
  };
}
