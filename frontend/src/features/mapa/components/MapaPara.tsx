/**
 * Mapa do Pará (RF-4B2.5, handoff seção 4): fundo claro ou satélite, coroplético
 * da contagem, limites municipais, contorno do estado e pontos dos focos.
 *
 * O componente só DESENHA o que os trabalhadores produziram (municipios_contagem
 * e focos do pedido): nenhuma contagem é feita no navegador.
 *
 * Camadas (panes do Leaflet), de cima para baixo: focos (450), seleção (440),
 * limites (430), coroplético (420) e os tiles de fundo. Controles, legenda e
 * crédito são elementos React por cima do mapa, fora do Leaflet (handoff 4.3).
 */
import L, { type GeoJSON as CamadaGeoJSON, type Layer, type LeafletMouseEvent } from "leaflet";
import "leaflet/dist/leaflet.css";
import type { Feature, Geometry } from "geojson";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GeoJSON, MapContainer, Pane, Popup, ScaleControl, TileLayer } from "react-leaflet";
import { CreditoDados } from "@/shared/ui";
import { formatarInteiro, lerToken } from "@/shared/utils";
import { tokenDaClasse } from "../classes";
import { useCamadas } from "../hooks/useCamadas";
import { useMalhaEstatica } from "../hooks/useMalhaEstatica";
import type { DadosDoMapa, PropriedadesMunicipio, SituacaoPainel } from "../types";
import { CamadaFocos } from "./CamadaFocos";
import { ControlesMapa } from "./ControlesMapa";
import { LegendaMapa } from "./LegendaMapa";
import estilos from "./MapaPara.module.css";
import { PopupMunicipio, type MunicipioSelecionado } from "./PopupMunicipio";

// Retângulo que envolve o Pará (sul, oeste) – (norte, leste).
const LIMITES_PARA = L.latLngBounds([-9.85, -58.9], [2.65, -46.05]);
// Até onde dá para arrastar o mapa: o Pará com folga, para o mapa não "fugir".
const LIMITE_DE_NAVEGACAO = LIMITES_PARA.pad(0.4);

// Folga do enquadramento para o estado caber na área livre (handoff, seção 3).
const FOLGAS: Record<
  SituacaoPainel,
  { topoEsquerda: [number, number]; baixoDireita: [number, number] }
> = {
  fechado: { topoEsquerda: [80, 72], baixoDireita: [72, 24] },
  aberto: { topoEsquerda: [496, 72], baixoDireita: [72, 112] },
  largo: { topoEsquerda: [816, 72], baixoDireita: [72, 24] },
};

// Fundos de mapa (D-4B2.3), com a atribuição exigida por cada fonte.
const FUNDOS = {
  // Cinza-claro sem rótulos, como nas telas. O CARTO Positron sugerido no handoff
  // passou a exigir chave de API (D-4B2.3).
  claro: {
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
    atribuicao:
      'Tiles &copy; Esri &mdash; Esri, HERE, Garmin, &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 16,
  },
  satelite: {
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    atribuicao:
      "Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community",
    maxZoom: 19,
  },
} as const;

const AVISO_SATELITE = "O satélite não carregou. Voltamos ao mapa claro.";

// id do <pattern> da hachura (CSS .mun-pendente em MapaPara.module.css).
const ID_HACHURA = "ignis-hachura";

// Folga entre o popup e o que está por cima do mapa (handoff 2.13: 12 px).
const FOLGA_POPUP = 12;

interface Props {
  /** Relatório concluído (coroplético e pontos). null: só a malha estática. */
  dados: DadosDoMapa | null;
  carregando?: boolean;
  /** Período do relatório, para a legenda. */
  periodo?: { inicio: string; fim: string } | null;
  painel?: SituacaoPainel;
  /** "Focos por município" (padrão) ou "Último relatório" quando o mapa é contexto. */
  tituloLegenda?: string;
  /** "Ver detalhes" no popup. O app/ liga ao detalhe do município (4B.4). */
  onVerDetalhes?: (codIbge: string) => void;
  /**
   * Pedido em andamento (4B.3): municípios já concluídos com o total de cada um.
   * Eles aparecem pintados pela classe; os outros, hachurados ("Ainda não processado").
   */
  andamento?: Record<string, { total_focos: number }> | null;
  /**
   * Município em destaque (tela 6): contorno duplo e enquadrado. Mudar o
   * `pedidoDeEnquadrar` (ex.: um contador) enquadra de novo ("Enquadrar no mapa").
   */
  destaque?: string | null;
  pedidoDeEnquadrar?: number;
}

type Selecionado = MunicipioSelecionado & { posicaoNoMapa: L.LatLng };
type FeicaoMunicipio = Feature<Geometry, PropriedadesMunicipio>;

export function MapaPara({
  dados,
  carregando = false,
  periodo = null,
  painel = "fechado",
  tituloLegenda = "Focos por município",
  onVerDetalhes,
  andamento = null,
  destaque = null,
  pedidoDeEnquadrar = 0,
}: Props) {
  const [mapa, setMapa] = useState<L.Map | null>(null);
  const [camadas, mudarCamadas] = useCamadas();
  const [menuAberto, setMenuAberto] = useState(false);
  const [selecionado, setSelecionado] = useState<Selecionado | null>(null);
  const [avisoSatelite, setAvisoSatelite] = useState<string | null>(null);
  const camadaMunicipios = useRef<CamadaGeoJSON | null>(null);
  const errosSatelite = useRef<number[]>([]);

  const malha = useMalhaEstatica();
  const municipios = dados?.municipios ?? malha?.municipios ?? null;
  const comContagem = dados !== null;
  const emAndamento = !comContagem && andamento !== null;
  const satelite = camadas.fundo === "satelite";

  // Posição de cada município no ranking (empate fica na mesma posição).
  const posicoes = useMemo(() => {
    const totais = (dados?.municipios.features ?? []).map((f) => f.properties.total_focos ?? 0);
    const mapaPosicoes = new Map<string, number>();
    for (const feicao of dados?.municipios.features ?? []) {
      const total = feicao.properties.total_focos ?? 0;
      mapaPosicoes.set(
        feicao.properties.cod_ibge,
        1 + totais.filter((outro) => outro > total).length,
      );
    }
    return mapaPosicoes;
  }, [dados]);

  const enquadrar = useCallback(
    (animar: boolean) => {
      const folga = FOLGAS[painel];
      mapa?.fitBounds(LIMITES_PARA, {
        paddingTopLeft: folga.topoEsquerda,
        paddingBottomRight: folga.baixoDireita,
        animate: animar,
      });
    },
    [mapa, painel],
  );

  // Ao abrir ou fechar o painel, o mapa desliza para o Pará caber na área livre.
  useEffect(() => {
    enquadrar(true);
  }, [enquadrar]);

  // Esc fecha o popup e, depois, o menu de camadas, antes de o app/ recolher o painel
  // (handoff 7.2). A fase de captura faz este tratador rodar primeiro.
  useEffect(() => {
    if (!selecionado && !menuAberto) return;
    function aoTeclar(evento: KeyboardEvent) {
      if (evento.key !== "Escape") return;
      evento.preventDefault();
      if (selecionado) {
        setSelecionado(null);
        mapa?.getContainer().focus();
      } else {
        setMenuAberto(false);
      }
    }
    document.addEventListener("keydown", aoTeclar, true);
    return () => document.removeEventListener("keydown", aoTeclar, true);
  }, [selecionado, menuAberto, mapa]);

  // Satélite com 5 tiles falhando em 5 s: volta ao fundo claro e avisa (handoff 4.5).
  const aoFalharTile = useCallback(() => {
    const agora = Date.now();
    errosSatelite.current = [
      ...errosSatelite.current.filter((instante) => agora - instante < 5000),
      agora,
    ];
    if (errosSatelite.current.length >= 5) {
      errosSatelite.current = [];
      mudarCamadas({ fundo: "claro" });
      setAvisoSatelite(AVISO_SATELITE);
    }
  }, [mudarCamadas]);

  // Total de cada município: do relatório concluído ou, durante o pedido, do andamento.
  const totalDe = useCallback(
    (feicao?: FeicaoMunicipio): number | undefined => {
      if (!feicao) return undefined;
      if (comContagem) return feicao.properties.total_focos;
      return andamento?.[feicao.properties.cod_ibge]?.total_focos;
    },
    [comContagem, andamento],
  );

  // Estilo de cada município (handoff 4.3). As cores vêm dos tokens.
  const estilo = useCallback(
    (feicao?: FeicaoMunicipio) => {
      const total = totalDe(feicao);
      const limites = {
        color: lerToken(satelite ? "--map-limite-sat" : "--map-limite"),
        opacity: satelite ? 0.7 : 1,
        weight: camadas.limites ? 1 : 0,
      };
      // Pedido em andamento e município ainda sem resultado: hachura (classe CSS mun-pendente).
      if (emAndamento && total === undefined) {
        return {
          ...limites,
          fillColor: lerToken("--map-pendente"),
          fillOpacity: 1,
          className: "mun-pendente",
        };
      }
      const pintar = (comContagem || emAndamento) && camadas.coropletico && total !== undefined;
      return {
        ...limites,
        fillColor:
          total !== undefined ? lerToken(tokenDaClasse(total)) : lerToken("--map-sem-focos"),
        fillOpacity: !pintar ? 0 : satelite ? (total === 0 ? 0 : 0.9) : 1,
      };
    },
    [totalDe, emAndamento, comContagem, camadas.coropletico, camadas.limites, satelite],
  );

  const aoCriarMunicipio = useCallback(
    (feicao: FeicaoMunicipio, camada: Layer) => {
      const { cod_ibge: codIbge, nome } = feicao.properties;
      const total = totalDe(feicao);
      const texto =
        total !== undefined
          ? `${nome} · ${formatarInteiro(total)} focos`
          : emAndamento
            ? `${nome} · Não processado`
            : nome;
      camada.bindTooltip(texto, { sticky: true, direction: "top", className: estilos.dica });
      camada.on({
        mouseover: () => {
          (camada as L.Path).setStyle({ color: lerToken("--brand-500"), weight: 2, opacity: 1 });
          (camada as L.Path).bringToFront();
        },
        mouseout: () => camadaMunicipios.current?.resetStyle(camada),
        click: (evento: LeafletMouseEvent) => {
          setMenuAberto(false);
          setSelecionado({
            codIbge,
            nome,
            total,
            posicao: posicoes.get(codIbge),
            posicaoNoMapa: evento.latlng,
          });
        },
      });
    },
    [totalDe, emAndamento, posicoes],
  );

  const codigoEmDestaque = selecionado?.codIbge ?? destaque;
  const feicaoSelecionada = codigoEmDestaque
    ? municipios?.features.find((f) => f.properties.cod_ibge === codigoEmDestaque)
    : undefined;
  const formaLegenda = painel === "fechado" ? "vertical" : "horizontal";

  // Tela 6: enquadra o município em destaque na área livre do mapa, ao abrir o
  // detalhe e a cada "Enquadrar no mapa".
  const feicaoEmDestaque = destaque
    ? municipios?.features.find((f) => f.properties.cod_ibge === destaque)
    : undefined;
  useEffect(() => {
    if (!mapa || !feicaoEmDestaque) return;
    const folga = FOLGAS[painel];
    mapa.fitBounds(L.geoJSON(feicaoEmDestaque).getBounds(), {
      paddingTopLeft: folga.topoEsquerda,
      paddingBottomRight: folga.baixoDireita,
      maxZoom: 9,
      animate: true,
    });
  }, [mapa, feicaoEmDestaque, painel, pedidoDeEnquadrar]);
  // Recria a camada de municípios quando o dado ou o estilo mudam (o GeoJSON do react-leaflet não reestiliza sozinho).
  const chaveMunicipios = `${dados ? "relatorio" : "malha"}-${municipios?.features.length ?? 0}-${andamento ? Object.keys(andamento).length : "x"}-${camadas.fundo}-${camadas.limites}-${camadas.coropletico}`;

  // Hachura dos pendentes (handoff 4.3): o Leaflet não preenche com padrão por
  // conta própria, então o <pattern> é posto uma vez no <svg> do pane coroplético.
  useEffect(() => {
    if (!mapa || !emAndamento) return;
    const svg = mapa.getPane("coropletico")?.querySelector("svg");
    if (!svg || svg.querySelector(`#${ID_HACHURA}`)) return;
    const ns = "http://www.w3.org/2000/svg";
    const defs = document.createElementNS(ns, "defs");
    const padrao = document.createElementNS(ns, "pattern");
    padrao.setAttribute("id", ID_HACHURA);
    padrao.setAttribute("width", "6");
    padrao.setAttribute("height", "6");
    padrao.setAttribute("patternUnits", "userSpaceOnUse");
    padrao.setAttribute("patternTransform", "rotate(45)");
    const fundo = document.createElementNS(ns, "rect");
    fundo.setAttribute("width", "6");
    fundo.setAttribute("height", "6");
    fundo.setAttribute("fill", lerToken("--map-pendente"));
    const listra = document.createElementNS(ns, "rect");
    listra.setAttribute("width", "1.4");
    listra.setAttribute("height", "6");
    listra.setAttribute("fill", lerToken("--map-limite"));
    padrao.append(fundo, listra);
    defs.append(padrao);
    svg.prepend(defs);
  }, [mapa, emAndamento, chaveMunicipios]);

  return (
    <div
      className={`${estilos.mapa} ${painel !== "fechado" ? estilos.comPainel : ""} ${satelite ? estilos.satelite : ""}`}
    >
      <MapContainer
        ref={setMapa}
        className={estilos.leaflet}
        bounds={LIMITES_PARA}
        boundsOptions={{
          paddingTopLeft: FOLGAS[painel].topoEsquerda,
          paddingBottomRight: FOLGAS[painel].baixoDireita,
        }}
        maxBounds={LIMITE_DE_NAVEGACAO}
        maxBoundsViscosity={0.8}
        minZoom={5}
        // Zoom fracionado: o Pará preenche a área livre sem sobrar faixa (o enquadramento não fica preso a inteiros).
        zoomSnap={0.25}
        zoomDelta={0.5}
        maxZoom={FUNDOS[camadas.fundo].maxZoom}
        zoomControl={false}
        keyboard
      >
        <TileLayer
          key={camadas.fundo}
          url={FUNDOS[camadas.fundo].url}
          attribution={FUNDOS[camadas.fundo].atribuicao}
          maxZoom={FUNDOS[camadas.fundo].maxZoom}
          eventHandlers={satelite ? { tileerror: aoFalharTile } : {}}
        />
        <Pane name="coropletico" style={{ zIndex: 420 }} />
        <Pane name="limites" style={{ zIndex: 430 }} />
        <Pane name="selecao" style={{ zIndex: 440 }} />
        <Pane name="focos" style={{ zIndex: 450 }} />

        {municipios ? (
          <GeoJSON
            key={chaveMunicipios}
            ref={camadaMunicipios}
            data={municipios}
            pane="coropletico"
            style={estilo as L.StyleFunction}
            onEachFeature={aoCriarMunicipio as (feicao: Feature, camada: Layer) => void}
          />
        ) : null}

        {malha ? (
          <GeoJSON
            key={`contorno-${camadas.fundo}`}
            data={malha.contorno}
            pane="limites"
            interactive={false}
            style={{
              color: lerToken(satelite ? "--map-limite-sat" : "--map-estado"),
              weight: 2,
              fill: false,
            }}
          />
        ) : null}

        {feicaoSelecionada ? (
          <>
            <GeoJSON
              key={`selecao-fundo-${feicaoSelecionada.properties.cod_ibge}`}
              data={feicaoSelecionada}
              pane="selecao"
              interactive={false}
              style={{ color: lerToken("--accent-cyan"), weight: 5, fill: false }}
            />
            <GeoJSON
              key={`selecao-${feicaoSelecionada.properties.cod_ibge}`}
              data={feicaoSelecionada}
              pane="selecao"
              interactive={false}
              style={{ color: lerToken("--brand-900"), weight: 1.5, fill: false }}
            />
          </>
        ) : null}

        {dados && camadas.pontos ? <CamadaFocos focos={dados.focos} /> : null}

        {selecionado ? (
          <Popup
            position={selecionado.posicaoNoMapa}
            closeButton={false}
            className={estilos.popup}
            offset={[0, -12]}
            // O mapa ocupa a tela inteira, mas a barra superior, o trilho (ou o painel),
            // os controles e a legenda ficam por cima dele. Sem esta folga, o Leaflet
            // acharia que um popup atrás da barra está visível e não deslocaria o mapa.
            autoPan
            autoPanPaddingTopLeft={[
              FOLGAS[painel].topoEsquerda[0] + FOLGA_POPUP,
              FOLGAS[painel].topoEsquerda[1] + FOLGA_POPUP,
            ]}
            autoPanPaddingBottomRight={[
              FOLGAS[painel].baixoDireita[0] + FOLGA_POPUP,
              FOLGAS[painel].baixoDireita[1] + FOLGA_POPUP,
            ]}
            eventHandlers={{ remove: () => setSelecionado(null) }}
          >
            <PopupMunicipio
              municipio={selecionado}
              onFechar={() => setSelecionado(null)}
              onVerDetalhes={onVerDetalhes}
            />
          </Popup>
        ) : null}

        <ScaleControl position="bottomright" imperial={false} />
      </MapContainer>

      <ControlesMapa
        mapa={mapa}
        camadas={camadas}
        onMudarCamadas={(mudanca) => {
          if (mudanca.fundo) setAvisoSatelite(null);
          mudarCamadas(mudanca);
        }}
        onEnquadrar={() => enquadrar(true)}
        avisoSatelite={avisoSatelite}
        menuAberto={menuAberto}
        onAlternarMenu={setMenuAberto}
      />

      {painel !== "largo" ? (
        <LegendaMapa
          key={`${formaLegenda}-${comContagem}-${emAndamento}`}
          forma={formaLegenda}
          titulo={tituloLegenda}
          periodo={periodo}
          carregando={carregando}
          recolhidaNoInicio={
            formaLegenda === "vertical" && !comContagem && !emAndamento && !carregando
          }
          comPendentes={emAndamento}
        />
      ) : null}

      {/* Crédito sempre visível (RG-4B.4). Com o painel aberto, ele fica dentro da legenda horizontal. */}
      {painel !== "aberto" ? (
        <CreditoDados
          escuro={satelite}
          className={`${estilos.credito} ${painel === "largo" ? estilos.creditoLargo : ""}`}
        />
      ) : null}
    </div>
  );
}
