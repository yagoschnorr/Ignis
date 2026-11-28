/**
 * Layout do Ignis: barra superior, trilho de ícones, painel lateral recolhível
 * e o mapa do Pará por baixo de tudo.
 *
 * app/ é o ÚNICO lugar que liga uma feature à outra (RG-4B.1):
 * - novo-relatorio cria o pedido -> app/ abre o acompanhamento (rota #/pedidos/<id>);
 * - acompanhamento lê o pedido -> app/ passa os municípios concluídos ao mapa;
 * - pedido CONCLUIDO -> app/ mostra o mapa do pedido (useMapaDoPedido).
 */
import { Activity, Clock, Info, Map as IconeMapa, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import {
  idCurto,
  PainelAcompanhamento,
  useAcompanhamento,
  zonasPausandoOPedido,
  type Pedido,
} from "@/features/acompanhamento";
import {
  CartaoMapaPublico,
  MapaPara,
  useMapaDoPedido,
  useMapaPublico,
  type SituacaoPainel,
} from "@/features/mapa";
import { PainelNovoRelatorio } from "@/features/novo-relatorio";
import {
  Aviso,
  AvisoAtualizacao,
  idDoItemDoTrilho,
  PainelLateral,
  SeloStatus,
  TrilhoIcones,
  type ItemTrilho,
} from "@/shared/ui";
import { formatarDuracao, formatarPeriodo, useRelogio } from "@/shared/utils";
import estilos from "./App.module.css";
import { BarraSuperior } from "./BarraSuperior";
import { codigoTecnico } from "./erros";
import { useRota, type Rota } from "./rotas";

type IdTrilho = "mapa" | "novo" | "pedido" | "historico" | "sobre";

const ITENS_BASE: Omit<ItemTrilho<IdTrilho>, "indicador">[] = [
  { id: "mapa", rotulo: "Mapa", dica: "Mapa público", icone: IconeMapa },
  { id: "novo", rotulo: "Novo", dica: "Novo relatório", icone: Plus },
  { id: "pedido", rotulo: "Pedido", dica: "Pedido em andamento", icone: Activity },
  { id: "historico", rotulo: "Histórico", dica: "Histórico de pedidos", icone: Clock },
];
const SOBRE: ItemTrilho<IdTrilho> = {
  id: "sobre",
  rotulo: "Sobre",
  dica: "Sobre o Ignis",
  icone: Info,
};

// Painéis que ainda não têm feature (Histórico e Sobre entram na 4B.4).
const PAINEIS_VAZIOS = {
  historico: { eyebrow: "HISTÓRICO", titulo: "Pedidos", rotulo: "Histórico", largo: true },
  sobre: { eyebrow: "SOBRE", titulo: "Sobre o Ignis", rotulo: "Sobre", largo: false },
} as const;

const CHAVE_ULTIMO_PEDIDO = "ignis.ultimoPedido";
const RODANDO = ["RECEBIDO", "PROCESSANDO", "CONSOLIDANDO"];

function lerUltimoPedido(): string | null {
  try {
    return localStorage.getItem(CHAVE_ULTIMO_PEDIDO);
  } catch {
    return null; // localStorage bloqueado: o trilho só não lembra o último pedido
  }
}

function idDoTrilho(rota: Rota): IdTrilho {
  return rota.tela === "inicio" ? "mapa" : rota.tela;
}

/** Texto do pedido na barra superior (handoff 6, "Barra superior"). */
function textoDoPedido(pedido: Pedido, pausado: boolean) {
  const { concluidos, total } = pedido.progresso;
  const id = idCurto(pedido.pedido_id);
  if (pedido.status === "CONCLUIDO") {
    const duracao = pedido.duracao_s !== null ? ` em ${formatarDuracao(pedido.duracao_s)}` : "";
    return `Pedido ${id} · ${total} de ${total}${duracao}`;
  }
  if (pausado) return `Pedido ${id} · pausado em ${concluidos} de ${total}`;
  return `Pedido ${id} · ${concluidos} de ${total}`;
}

export function App() {
  const [rota, navegar] = useRota();
  const [recolhido, setRecolhido] = useState(false);
  const [ultimoPedido, setUltimoPedido] = useState<string | null>(lerUltimoPedido);
  const agora = useRelogio();

  // Pedido aberto pela URL (link colado, recarregar a página) também vira o "último pedido".
  // Ajuste de estado durante o render, o padrão do React para estado derivado de outro.
  if (rota.tela === "pedido" && rota.pedidoId !== ultimoPedido) setUltimoPedido(rota.pedidoId);

  // O pedido acompanhado: o da rota ou, fora dela, o último aberto (para o trilho e a barra).
  const pedidoId = rota.tela === "pedido" ? rota.pedidoId : ultimoPedido;
  const acompanhamento = useAcompanhamento(pedidoId);
  const pedido = acompanhamento.pedido;
  const mapaPublico = useMapaPublico();
  const mapaDoPedido = useMapaDoPedido(
    rota.tela === "pedido" && pedido?.status === "CONCLUIDO" ? rota.pedidoId : null,
  );

  // Guarda o último pedido no navegador, para o trilho lembrar depois de recarregar.
  useEffect(() => {
    if (rota.tela !== "pedido") return;
    try {
      localStorage.setItem(CHAVE_ULTIMO_PEDIDO, rota.pedidoId);
    } catch {
      // sem localStorage: segue sem lembrar
    }
  }, [rota]);

  function abrir(id: IdTrilho) {
    const atual = idDoTrilho(rota);
    if (id === atual && id !== "mapa") {
      setRecolhido((valor) => !valor); // clicar no item já ativo recolhe (ou reabre) o painel
      return;
    }
    setRecolhido(false);
    if (id === "mapa") navegar({ tela: "inicio" });
    else if (id === "pedido") {
      if (pedidoId) navegar({ tela: "pedido", pedidoId });
      else navegar({ tela: "novo" }); // ainda não há pedido: o caminho é criar um
    } else navegar({ tela: id });
  }

  function abrirPedido(id: string) {
    setUltimoPedido(id);
    setRecolhido(false);
    navegar({ tela: "pedido", pedidoId: id });
  }

  const painelAtivo = rota.tela !== "inicio";
  // Esc recolhe o painel e devolve o foco ao item do trilho (handoff 2.3 e 7.2).
  // Se o mapa já usou o Esc (popup ou menu de camadas), ele chega aqui com defaultPrevented.
  useEffect(() => {
    if (!painelAtivo || recolhido) return;
    const item = idDoItemDoTrilho(idDoTrilho(rota));
    function aoTeclar(evento: KeyboardEvent) {
      if (evento.key !== "Escape" || evento.defaultPrevented) return;
      setRecolhido(true);
      document.getElementById(item)?.focus();
    }
    document.addEventListener("keydown", aoTeclar);
    return () => document.removeEventListener("keydown", aoTeclar);
  }, [painelAtivo, recolhido, rota]);

  function recolher() {
    setRecolhido(true);
    document.getElementById(idDoItemDoTrilho(idDoTrilho(rota)))?.focus();
  }
  const reabrir = () => setRecolhido(false);

  const largo = rota.tela === "historico";
  const situacaoPainel: SituacaoPainel =
    !painelAtivo || recolhido ? "fechado" : largo ? "largo" : "aberto";

  // ---- Pedido: estado para a barra, o trilho e o mapa ----
  // Só pausa (selo, ponto vermelho, "pausado em") enquanto o pedido está em PROCESSANDO.
  const semResposta = pedido ? zonasPausandoOPedido(pedido) : [];
  const pedidoRodando = pedido !== null && RODANDO.includes(pedido.status);
  const pedidoComProblema =
    pedido !== null && (pedido.status === "FALHOU" || semResposta.length > 0);
  const itens: ItemTrilho<IdTrilho>[] = ITENS_BASE.map((item) =>
    item.id === "pedido"
      ? {
          ...item,
          indicador: pedidoComProblema ? "falha" : pedidoRodando ? "andamento" : undefined,
        }
      : item,
  );

  // ---- O que o mapa mostra ----
  const naTelaDoPedido = rota.tela === "pedido" && pedido !== null;
  const { publico } = mapaPublico;
  let dadosDoMapa = mapaPublico.dados;
  let periodo = publico ? { inicio: publico.data_inicio, fim: publico.data_fim } : null;
  let andamento: Pedido["municipios"] | null = null;
  if (naTelaDoPedido && pedido) {
    periodo = { inicio: pedido.data_inicio, fim: pedido.data_fim };
    if (pedido.status === "CONCLUIDO") {
      dadosDoMapa = mapaDoPedido.dados;
    } else {
      dadosDoMapa = null;
      andamento = pedido.municipios; // concluídos pela classe, os outros hachurados
    }
  }

  // ---- Barra superior ----
  let estadoDaBarra = null;
  if (naTelaDoPedido && pedido) {
    estadoDaBarra = (
      <>
        <SeloStatus tipo={pedido.status} escuro />
        <span className="tnum">{textoDoPedido(pedido, semResposta.length > 0)}</span>
      </>
    );
  } else if (publico) {
    estadoDaBarra = (
      <>
        <SeloStatus tipo="CONCLUIDO" escuro />
        <span>
          Último relatório:{" "}
          <strong className="tnum">{formatarPeriodo(publico.data_inicio, publico.data_fim)}</strong>
        </span>
      </>
    );
  }
  // Durante o pedido e no Novo relatório, a ação da barra é "Histórico" (telas 2 e 3).
  const acaoDaBarra =
    rota.tela === "novo" || (naTelaDoPedido && pedidoRodando) ? "historico" : "novo-relatorio";

  const telaInicio = rota.tela === "inicio";
  const idadeSegundos = publico
    ? Math.max(0, (agora - new Date(publico.gerado_em).getTime()) / 1000)
    : null;

  return (
    <div className={estilos.tela}>
      <a className="pular-para-conteudo" href="#conteudo">
        Pular para o conteúdo
      </a>

      <BarraSuperior
        acao={acaoDaBarra}
        onNovoRelatorio={() => abrir("novo")}
        onHistorico={() => abrir("historico")}
        estado={estadoDaBarra}
      />
      <TrilhoIcones itens={itens} itemDoPe={SOBRE} ativo={idDoTrilho(rota)} onSelecionar={abrir} />

      {rota.tela === "novo" ? (
        <PainelNovoRelatorio
          aberto={!recolhido}
          onRecolher={recolher}
          onReabrir={reabrir}
          onCriado={abrirPedido}
        />
      ) : null}

      {rota.tela === "pedido" ? (
        <PainelAcompanhamento
          pedidoId={rota.pedidoId}
          situacao={acompanhamento}
          aberto={!recolhido}
          onRecolher={recolher}
          onReabrir={reabrir}
        />
      ) : null}

      {rota.tela === "historico" || rota.tela === "sobre" ? (
        <PainelLateral
          {...PAINEIS_VAZIOS[rota.tela]}
          aberto={!recolhido}
          onRecolher={recolher}
          onReabrir={reabrir}
          rotuloRecolhido={PAINEIS_VAZIOS[rota.tela].rotulo}
        />
      ) : null}

      {/* Mapa: tela inteira, por baixo de tudo. */}
      <main
        id="conteudo"
        tabIndex={-1}
        className={estilos.mapa}
        role="region"
        aria-label="Mapa de focos de queimada por município do Pará"
      >
        <MapaPara
          dados={dadosDoMapa}
          carregando={
            naTelaDoPedido
              ? pedido?.status === "CONCLUIDO" && mapaDoPedido.estado === "carregando"
              : mapaPublico.estado === "carregando"
          }
          periodo={periodo}
          painel={situacaoPainel}
          tituloLegenda={rota.tela === "novo" ? "Último relatório" : "Focos por município"}
          andamento={andamento}
        />
      </main>

      {telaInicio ? (
        <CartaoMapaPublico
          estado={mapaPublico.estado}
          publico={publico}
          onGerarPrimeiro={() => abrir("novo")}
        />
      ) : null}

      {telaInicio && publico ? (
        <AvisoAtualizacao
          className={estilos.avisoAtualizacao}
          idadeSegundos={idadeSegundos}
          atualizando={mapaPublico.atualizando}
          falhou={mapaPublico.erro !== null}
          onAtualizar={mapaPublico.atualizar}
        />
      ) : null}

      {/* Primeira carga do mapa público falhou: tela 8b (o detalhe completo entra na 4B.4). */}
      {telaInicio && mapaPublico.estado === "erro" && mapaPublico.erro ? (
        <div className={estilos.avisoErro}>
          <Aviso
            titulo="Servidor indisponível"
            texto="Não conseguimos falar com o Ignis agora. O mapa abaixo é o último que carregou; nenhum pedido foi perdido."
            onTentarDeNovo={mapaPublico.atualizar}
            tentando={mapaPublico.atualizando}
            codigo={codigoTecnico(mapaPublico.erro)}
          />
        </div>
      ) : null}
    </div>
  );
}
