import { Check, Lock } from "lucide-react";
import { Aviso, Botao, CampoData, PainelLateral } from "@/shared/ui";
import { hojeEmBelem } from "@/shared/utils";
import { ID_FIM, ID_INICIO, useNovoRelatorio } from "../hooks/useNovoRelatorio";
import { MENSAGENS, PRIMEIRO_ANO, resumoDosErros, ULTIMO_ANO } from "../validacao";
import estilos from "./PainelNovoRelatorio.module.css";

interface Props {
  aberto: boolean;
  onRecolher: () => void;
  onReabrir: () => void;
  /** Pedido aceito (202 ou 200): o app/ abre o acompanhamento. */
  onCriado: (pedidoId: string) => void;
}

function codigoTecnico(status: number, tentativas: number): string {
  return `${status ? `HTTP ${status}` : "Sem conexão"} · ${tentativas}ª tentativa`;
}

/** Painel "Novo relatório" (telas 2 e 8a, handoff 2.4). */
export function PainelNovoRelatorio({ aberto, onRecolher, onReabrir, onCriado }: Props) {
  const formulario = useNovoRelatorio(onCriado);
  const { errosVisiveis, quantidadeDeErros, enviando, erroServidor } = formulario;
  const limiteMaximo =
    hojeEmBelem() < `${ULTIMO_ANO}-12-31` ? hojeEmBelem() : `${ULTIMO_ANO}-12-31`;

  return (
    <PainelLateral
      eyebrow="NOVO RELATÓRIO"
      titulo="Escolha o período"
      aberto={aberto}
      onRecolher={onRecolher}
      onReabrir={onReabrir}
      rotuloRecolhido="Novo relatório"
      rodape={
        <div className={estilos.rodape}>
          <Botao
            tamanho="lg"
            larguraTotal
            carregando={enviando}
            textoCarregando="Enviando pedido…"
            disabled={quantidadeDeErros > 0}
            onClick={() => void formulario.enviar()}
          >
            Gerar relatório
          </Botao>
          {quantidadeDeErros > 0 ? <p className={estilos.motivo}>{MENSAGENS.botao}</p> : null}
        </div>
      }
    >
      {erroServidor ? (
        <Aviso
          variante="inline"
          titulo={
            erroServidor.indisponivel ? "Servidor indisponível" : "Algo deu errado no servidor"
          }
          texto="O pedido não foi enviado. O período que você escolheu continua aqui: tente de novo."
          codigo={codigoTecnico(erroServidor.status, erroServidor.tentativas)}
        />
      ) : null}

      {quantidadeDeErros > 0 ? (
        <div className={estilos.resumo} role="alert">
          <strong>{resumoDosErros(quantidadeDeErros)}</strong>
          <span>O período informado não é válido.</span>
        </div>
      ) : null}

      <form
        className={estilos.formulario}
        noValidate
        onSubmit={(evento) => {
          evento.preventDefault();
          void formulario.enviar();
        }}
      >
        <fieldset className={estilos.campos} disabled={enviando}>
          <CampoData
            id={ID_INICIO}
            rotulo="Data de início"
            valor={formulario.inicio}
            onChange={formulario.mudarInicio}
            onBlur={() => formulario.tocar("inicio")}
            erro={errosVisiveis.inicio}
            min={`${PRIMEIRO_ANO}-01-01`}
            max={limiteMaximo}
            desabilitado={enviando}
          />
          <CampoData
            id={ID_FIM}
            rotulo="Data de fim"
            valor={formulario.fim}
            onChange={formulario.mudarFim}
            onBlur={() => formulario.tocar("fim")}
            erro={errosVisiveis.fim}
            ajuda="Horário de Belém (UTC−3). O servidor converte para UTC."
            min={`${PRIMEIRO_ANO}-01-01`}
            max={limiteMaximo}
            desabilitado={enviando}
          />
        </fieldset>

        <div className={estilos.bloco}>
          <span className={estilos.rotulo}>Atalho</span>
          <button
            type="button"
            className={`${estilos.chip} ${formulario.atalhoAtivo ? estilos.chipAtivo : ""}`}
            aria-pressed={formulario.atalhoAtivo}
            disabled={enviando}
            onClick={formulario.aplicarAtalho}
          >
            {formulario.atalhoAtivo ? <Check aria-hidden="true" /> : null}
            2024 inteiro
          </button>
        </div>

        <div className={estilos.bloco}>
          <span className={estilos.rotulo} id="satelite-rotulo">
            Satélite
          </span>
          <div className={estilos.somenteLeitura} aria-labelledby="satelite-rotulo">
            <Lock aria-hidden="true" />
            <span>Referência (Aqua tarde)</span>
            <span className={estilos.sufixo}>fixo</span>
          </div>
        </div>
      </form>

      <div className={estilos.passos}>
        <strong>O que acontece ao gerar</strong>
        <ol>
          <li>1. O pedido entra na fila (Recebido).</li>
          <li>2. Os 144 municípios viram tarefas em paralelo nas zonas us-east-1a e us-east-1b.</li>
          <li>3. Os resultados são consolidados no mapa e no CSV.</li>
        </ol>
      </div>
    </PainelLateral>
  );
}
