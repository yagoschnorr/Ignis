/**
 * Layout do Ignis: barra superior, trilho de ícones, painel lateral recolhível
 * e o mapa do Pará por baixo de tudo.
 *
 * app/ é o ÚNICO lugar que liga uma feature à outra (RG-4B.1):
 * - novo-relatorio cria o pedido -> app/ abre o acompanhamento (#/pedidos/<id>);
 * - acompanhamento lê o pedido -> app/ passa os municípios concluídos ao mapa;
 * - pedido CONCLUIDO -> resultado (tela 5) e o mapa do pedido;
 * - ranking, tabela e popup do mapa ("Ver detalhes") -> municipio (tela 6);
 * - historico -> abre o pedido clicado.
 */
import { Activity, Clock, Info, Map as IconeMapa, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import {
  PainelAcompanhamento,
  useAcompanhamento,
  zonasPausandoOPedido,
  type Pedido,
} from "@/features/acompanhamento";
import { PainelHistorico } from "@/features/historico";
import {
  CartaoMapaPublico,
  MapaPara,
  useMapaDoPedido,
  useMapaPublico,
  type SituacaoPainel,
} from "@/features/mapa";
import { PainelMunicipio } from "@/features/municipio";
import { criarPedidoComChaveNova, PainelNovoRelatorio } from "@/features/novo-relatorio";
import { PainelResultado, posicaoNoRanking, useResultado } from "@/features/resultado";
import {
  Aviso,
  AvisoAtualizacao,
  CreditoDados,
  idDoItemDoTrilho,
  PainelLateral,
  SeloStatus,
  TrilhoIcones,
  type ItemTrilho,
} from "@/shared/ui";
import { formatarDuracao, formatarIdCurto, formatarPeriodo, useRelogio } from "@/shared/utils";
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

const CHAVE_ULTIMO_PEDIDO = "ignis.ultimoPedido";
const RODANDO = ["RECEBIDO", "PROCESSANDO", "CONSOLIDANDO"];
const TERMINADO = ["CONCLUIDO", "FALHOU"];

function lerUltimoPedido(): string | null {
  try {
    return localStorage.getItem(CHAVE_ULTIMO_PEDIDO);
  } catch {
    return null; // localStorage bloqueado: o trilho só não lembra o último pedido
  }
}

/** Item do trilho de cada tela. O detalhe do município fica com "Mapa" ativo (tela 6). */
function idDoTrilho(rota: Rota): IdTrilho {
  if (rota.tela === "inicio" || rota.tela === "municipio") return "mapa";
  return rota.tela;
}

/** Texto do pedido na barra superior (handoff 6, "Barra superior"). */
function textoDoPedido(pedido: Pedido, pausado: boolean) {
  const { concluidos, total } = pedido.progresso;
  const id = formatarIdCurto(pedido.pedido_id);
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
  const [refazendo, setRefazendo] = useState(false);
  const [enquadrar, setEnquadrar] = useState(0);
  const [tentandoConexao, setTentandoConexao] = useState(false);
  const agora = useRelogio();

  // Pedido aberto pela URL (link colado, recarregar a página) também vira o "último pedido".
  // Ajuste de estado durante o render, o padrão do React para estado derivado de outro.
  const pedidoDaRota = rota.tela === "pedido" || rota.tela === "municipio" ? rota.pedidoId : null;
  if (pedidoDaRota && pedidoDaRota !== ultimoPedido) setUltimoPedido(pedidoDaRota);

  // O pedido acompanhado: o da rota ou, fora dela, o último aberto (para o trilho e a barra).
  const pedidoId = pedidoDaRota ?? ultimoPedido;
  const acompanhamento = useAcompanhamento(pedidoId);
  const pedido = acompanhamento.pedido;
  const concluido = pedido?.status === "CONCLUIDO";
  const mapaPublico = useMapaPublico();
  const mapaDoPedido = useMapaDoPedido(pedidoDaRota && concluido ? pedidoDaRota : null);
  const resultado = useResultado(pedidoDaRota && concluido ? pedidoDaRota : null);

  // Guarda o último pedido no navegador, para o trilho lembrar depois de recarregar.
  useEffect(() => {
    if (!pedidoDaRota) return;
    try {
      localStorage.setItem(CHAVE_ULTIMO_PEDIDO, pedidoDaRota);
    } catch {
      // sem localStorage: segue sem lembrar
    }
  }, [pedidoDaRota]);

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

  function abrirMunicipio(idDoPedido: string, codIbge: string) {
    setRecolhido(false);
    navegar({ tela: "municipio", pedidoId: idDoPedido, codIbge });
  }

  // "Tentar de novo" de um pedido que FALHOU: pedido novo, mesmo período, chave nova (tela 5).
  async function refazerPedido() {
    if (!pedido || refazendo) return;
    setRefazendo(true);
    try {
      const novo = await criarPedidoComChaveNova({
        data_inicio: pedido.data_inicio,
        data_fim: pedido.data_fim,
      });
      abrirPedido(novo.pedido_id);
    } catch {
      // O aviso de conexão da barra superior mostra o problema; o usuário tenta de novo.
    } finally {
      setRefazendo(false);
    }
  }

  const painelAtivo = rota.tela !== "inicio";
  // Esc (handoff 7.2): no detalhe do município, volta ao ranking; nos outros
  // painéis, recolhe e devolve o foco ao item do trilho. Se o mapa já usou o Esc
  // (popup ou menu de camadas), ele chega aqui com defaultPrevented.
  useEffect(() => {
    if (!painelAtivo || recolhido) return;
    const item = idDoItemDoTrilho(idDoTrilho(rota));
    function aoTeclar(evento: KeyboardEvent) {
      if (evento.key !== "Escape" || evento.defaultPrevented) return;
      if (rota.tela === "municipio") {
        navegar({ tela: "pedido", pedidoId: rota.pedidoId });
        return;
      }
      setRecolhido(true);
      document.getElementById(item)?.focus();
    }
    document.addEventListener("keydown", aoTeclar);
    return () => document.removeEventListener("keydown", aoTeclar);
  }, [painelAtivo, recolhido, rota, navegar]);

  function recolher() {
    setRecolhido(true);
    document.getElementById(idDoItemDoTrilho(idDoTrilho(rota)))?.focus();
  }
  const reabrir = () => setRecolhido(false);

  const largo = rota.tela === "historico";
  const situacaoPainel: SituacaoPainel =
    !painelAtivo || recolhido ? "fechado" : largo ? "largo" : "aberto";

  // ---- Pedido: estado para a barra, o trilho e o mapa ----
  const pausando = pedido ? zonasPausandoOPedido(pedido) : [];
  const pedidoRodando = pedido !== null && RODANDO.includes(pedido.status);
  const pedidoComProblema = pedido !== null && (pedido.status === "FALHOU" || pausando.length > 0);
  const itens: ItemTrilho<IdTrilho>[] = ITENS_BASE.map((item) =>
    item.id === "pedido"
      ? {
          ...item,
          indicador: pedidoComProblema ? "falha" : pedidoRodando ? "andamento" : undefined,
        }
      : item,
  );

  // ---- Servidor fora (tela 8b): a barra superior mostra "Sem conexão" ----
  const semConexao =
    Boolean(mapaPublico.erro?.indisponivel) ||
    (pedidoDaRota !== null && Boolean(acompanhamento.erro?.indisponivel)) ||
    Boolean(resultado.erro?.indisponivel);
  function tentarConexaoDeNovo() {
    setTentandoConexao(true);
    mapaPublico.atualizar();
    if (resultado.erro) resultado.recarregar();
    // O acompanhamento continua consultando sozinho a cada 2 s.
    setTimeout(() => setTentandoConexao(false), 1500);
  }

  // ---- O que o mapa mostra ----
  const naTelaDoPedido = pedidoDaRota !== null && pedido !== null;
  const { publico } = mapaPublico;
  let dadosDoMapa = mapaPublico.dados;
  let periodo = publico ? { inicio: publico.data_inicio, fim: publico.data_fim } : null;
  let andamento: Pedido["municipios"] | null = null;
  if (naTelaDoPedido && pedido) {
    periodo = { inicio: pedido.data_inicio, fim: pedido.data_fim };
    if (concluido) {
      dadosDoMapa = mapaDoPedido.dados;
    } else {
      dadosDoMapa = null;
      andamento = pedido.municipios; // concluídos pela classe, os outros hachurados
    }
  }
  // Pedido do popup "Ver detalhes": o da tela, ou o publicado no mapa público.
  const pedidoDoMapa = naTelaDoPedido && concluido ? pedidoDaRota : (publico?.pedido_id ?? null);

  // ---- Barra superior ----
  let estadoDaBarra = null;
  if (naTelaDoPedido && pedido) {
    estadoDaBarra = (
      <>
        <SeloStatus tipo={pedido.status} escuro />
        <span className="tnum">{textoDoPedido(pedido, pausando.length > 0)}</span>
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

  // ---- Detalhe do município (tela 6) ----
  const detalhe =
    rota.tela === "municipio"
      ? (resultado.resultado?.municipios.find((m) => m.cod_ibge === rota.codIbge) ?? null)
      : null;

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
        semConexao={semConexao}
        tentandoDeNovo={tentandoConexao}
        onTentarDeNovo={tentarConexaoDeNovo}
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

      {/* Pedido: acompanhamento enquanto roda (telas 3 e 4); resultado quando termina (tela 5). */}
      {rota.tela === "pedido" && !(pedido && TERMINADO.includes(pedido.status)) ? (
        <PainelAcompanhamento
          pedidoId={rota.pedidoId}
          situacao={acompanhamento}
          aberto={!recolhido}
          onRecolher={recolher}
          onReabrir={reabrir}
        />
      ) : null}

      {rota.tela === "pedido" && pedido && TERMINADO.includes(pedido.status) ? (
        <PainelResultado
          pedido={pedido}
          situacao={resultado}
          aberto={!recolhido}
          onRecolher={recolher}
          onReabrir={reabrir}
          onAbrirMunicipio={(cod) => abrirMunicipio(rota.pedidoId, cod)}
          onTentarDeNovo={() => void refazerPedido()}
          tentandoDeNovo={refazendo}
        />
      ) : null}

      {rota.tela === "municipio" ? (
        <PainelMunicipio
          detalhe={detalhe}
          posicao={
            resultado.resultado
              ? posicaoNoRanking(resultado.resultado.municipios, rota.codIbge)
              : null
          }
          periodo={pedido ? { inicio: pedido.data_inicio, fim: pedido.data_fim } : null}
          carregando={
            resultado.estado === "carregando" || (pedido === null && !acompanhamento.erro)
          }
          erro={resultado.estado === "erro" || (pedido !== null && pedido.status !== "CONCLUIDO")}
          aberto={!recolhido}
          onRecolher={recolher}
          onReabrir={reabrir}
          onVoltar={() => navegar({ tela: "pedido", pedidoId: rota.pedidoId })}
          onEnquadrar={() => setEnquadrar((n) => n + 1)}
          onBaixarPng={() => {
            // Links vencidos (15 min) são renovados antes de baixar (RF-4B4.1).
            void resultado.linksValidos().then((valido) => {
              const url = valido?.municipios.find((m) => m.cod_ibge === rota.codIbge)?.mapa_url;
              if (url) window.location.assign(url);
            });
          }}
          onTentarDeNovo={resultado.recarregar}
        />
      ) : null}

      {rota.tela === "historico" ? (
        <PainelHistorico
          pedidoSelecionado={ultimoPedido}
          aberto={!recolhido}
          onRecolher={recolher}
          onReabrir={reabrir}
          onAbrirPedido={abrirPedido}
          onGerarRelatorio={() => abrir("novo")}
        />
      ) : null}

      {rota.tela === "sobre" ? (
        <PainelLateral
          eyebrow="SOBRE"
          titulo="Sobre o Ignis"
          aberto={!recolhido}
          onRecolher={recolher}
          onReabrir={reabrir}
          rotuloRecolhido="Sobre"
        >
          {/* Texto da abertura do handoff. */}
          <p>
            Recebe um período, processa em paralelo na AWS (us-east-1a e us-east-1b) os 144
            municípios do Pará e devolve a contagem de focos de queimada e o mapa de cada um.
          </p>
          <CreditoDados />
        </PainelLateral>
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
              ? concluido && mapaDoPedido.estado === "carregando"
              : mapaPublico.estado === "carregando"
          }
          periodo={periodo}
          painel={situacaoPainel}
          tituloLegenda={
            semConexao
              ? "Último mapa carregado"
              : rota.tela === "novo"
                ? "Último relatório"
                : "Focos por município"
          }
          andamento={andamento}
          destaque={rota.tela === "municipio" ? rota.codIbge : null}
          pedidoDeEnquadrar={enquadrar}
          onVerDetalhes={pedidoDoMapa ? (cod) => abrirMunicipio(pedidoDoMapa, cod) : undefined}
        />
        {/* Véu sobre o mapa com o servidor fora: o mapa na tela é o último que carregou (tela 8b). */}
        {semConexao ? <div className={estilos.veu} aria-hidden="true" /> : null}
      </main>

      {telaInicio ? (
        <CartaoMapaPublico
          estado={mapaPublico.estado}
          publico={publico}
          onGerarPrimeiro={() => abrir("novo")}
          onVerRanking={abrirPedido}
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

      {/* Servidor fora no mapa público: aviso flutuante da tela 8b. */}
      {telaInicio && mapaPublico.erro?.indisponivel ? (
        <div className={estilos.avisoErro}>
          <Aviso
            titulo={
              mapaPublico.erro.tentativas >= 4
                ? "Servidor indisponível"
                : "O servidor demorou para responder"
            }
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
