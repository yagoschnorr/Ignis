/**
 * Layout do Ignis: barra superior, trilho de ícones, painel lateral recolhível
 * e o mapa do Pará por baixo de tudo.
 *
 * app/ é o ÚNICO lugar que liga uma feature à outra (RG-4B.1). Na 4B.2, ele
 * mostra o mapa público (tela 1); as telas de pedido, resultado e histórico
 * entram nas subfases 4B.3 e 4B.4.
 */
import { Activity, Clock, Info, Map as IconeMapa, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { CartaoMapaPublico, MapaPara, useMapaPublico, type SituacaoPainel } from "@/features/mapa";
import {
  Aviso,
  AvisoAtualizacao,
  idDoItemDoTrilho,
  PainelLateral,
  SeloStatus,
  TrilhoIcones,
  type ItemTrilho,
} from "@/shared/ui";
import { formatarPeriodo, useRelogio } from "@/shared/utils";
import estilos from "./App.module.css";
import { BarraSuperior } from "./BarraSuperior";
import { codigoTecnico } from "./erros";

type IdTrilho = "mapa" | "novo" | "pedido" | "historico" | "sobre";
type Painel = Exclude<IdTrilho, "mapa">;

// Textos do handoff (seção 6, "Navegação").
const ITENS: ItemTrilho<IdTrilho>[] = [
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

// Cabeçalho de cada painel. O conteúdo de cada um vem das features nas próximas subfases.
const PAINEIS: Record<
  Painel,
  { eyebrow: string; titulo: string; rotulo: string; largo?: boolean }
> = {
  novo: { eyebrow: "NOVO RELATÓRIO", titulo: "Escolha o período", rotulo: "Novo relatório" },
  pedido: { eyebrow: "PEDIDO EM ANDAMENTO", titulo: "Pedido em andamento", rotulo: "Pedido" },
  historico: { eyebrow: "HISTÓRICO", titulo: "Pedidos", rotulo: "Histórico", largo: true },
  sobre: { eyebrow: "SOBRE", titulo: "Sobre o Ignis", rotulo: "Sobre" },
};

export function App() {
  // null = tela 1 (mapa público, painel fechado).
  const [painel, setPainel] = useState<Painel | null>(null);
  const [recolhido, setRecolhido] = useState(false);
  const mapaPublico = useMapaPublico();
  const agora = useRelogio();

  function abrir(id: IdTrilho) {
    if (id === "mapa") {
      setPainel(null);
    } else if (id === painel) {
      setRecolhido((atual) => !atual); // clicar no item já ativo recolhe (ou reabre) o painel
    } else {
      setPainel(id);
      setRecolhido(false);
    }
  }

  // Esc recolhe o painel e devolve o foco ao item do trilho (handoff 2.3 e 7.2).
  // Se o mapa já usou o Esc (popup ou menu de camadas), ele chega aqui com defaultPrevented.
  useEffect(() => {
    if (!painel || recolhido) return;
    function aoTeclar(evento: KeyboardEvent) {
      if (evento.key !== "Escape" || evento.defaultPrevented || !painel) return;
      setRecolhido(true);
      document.getElementById(idDoItemDoTrilho(painel))?.focus();
    }
    document.addEventListener("keydown", aoTeclar);
    return () => document.removeEventListener("keydown", aoTeclar);
  }, [painel, recolhido]);

  const config = painel ? PAINEIS[painel] : null;
  const situacaoPainel: SituacaoPainel =
    !config || recolhido ? "fechado" : config.largo ? "largo" : "aberto";
  const { publico } = mapaPublico;
  const periodo = publico ? { inicio: publico.data_inicio, fim: publico.data_fim } : null;
  const telaInicio = situacaoPainel === "fechado" && painel === null;
  const idadeSegundos = publico
    ? Math.max(0, (agora - new Date(publico.gerado_em).getTime()) / 1000)
    : null;

  return (
    <div className={estilos.tela}>
      <a className="pular-para-conteudo" href="#conteudo">
        Pular para o conteúdo
      </a>

      <BarraSuperior
        acao={painel === "novo" ? "historico" : "novo-relatorio"}
        onNovoRelatorio={() => abrir("novo")}
        onHistorico={() => abrir("historico")}
        estado={
          publico ? (
            <>
              <SeloStatus tipo="CONCLUIDO" escuro />
              <span>
                Último relatório:{" "}
                <strong className="tnum">
                  {formatarPeriodo(publico.data_inicio, publico.data_fim)}
                </strong>
              </span>
            </>
          ) : null
        }
      />
      <TrilhoIcones itens={ITENS} itemDoPe={SOBRE} ativo={painel ?? "mapa"} onSelecionar={abrir} />

      {painel && config ? (
        <PainelLateral
          eyebrow={config.eyebrow}
          titulo={config.titulo}
          largo={config.largo}
          aberto={!recolhido}
          onRecolher={() => {
            setRecolhido(true);
            document.getElementById(idDoItemDoTrilho(painel))?.focus();
          }}
          onReabrir={() => setRecolhido(false)}
          rotuloRecolhido={config.rotulo}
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
          dados={mapaPublico.dados}
          carregando={mapaPublico.estado === "carregando"}
          periodo={periodo}
          painel={situacaoPainel}
          tituloLegenda={painel === "novo" ? "Último relatório" : "Focos por município"}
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

      {/* Primeira carga falhou e não há mapa anterior: tela 8b (o detalhe completo entra na 4B.4). */}
      {mapaPublico.estado === "erro" && mapaPublico.erro ? (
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
