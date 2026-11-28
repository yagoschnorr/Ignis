import L from "leaflet";
import { useEffect } from "react";
import { useMap } from "react-leaflet";
import { lerToken } from "@/shared/utils";
import type { Focos } from "../types";

/** Raio do ponto por zoom (handoff 4.4): 2,5 até o zoom 6, 3 nos zooms 7–8, 4 a partir do 9. */
function raioNoZoom(zoom: number): number {
  if (zoom <= 6) return 2.5;
  if (zoom <= 8) return 3;
  return 4;
}

/**
 * Pontos dos focos desenhados num canvas (handoff 4.4). Um ano tem dezenas de
 * milhares de focos: como elementos SVG, o navegador travaria. Os pontos não são
 * clicáveis, para o clique cair no município de baixo.
 */
export function CamadaFocos({ focos }: { focos: Focos }) {
  const mapa = useMap();

  useEffect(() => {
    const renderizador = L.canvas({ pane: "focos" });
    const estilo = {
      renderer: renderizador,
      pane: "focos",
      interactive: false,
      radius: raioNoZoom(mapa.getZoom()),
      fillColor: lerToken("--foco-ponto"),
      fillOpacity: 1,
      color: lerToken("--foco-contorno"),
      weight: 1,
    };
    const pontos = focos.features.map((foco) => {
      const [lon, lat] = foco.geometry.coordinates;
      return L.circleMarker([lat ?? 0, lon ?? 0], estilo);
    });
    const grupo = L.layerGroup(pontos).addTo(mapa);

    const aoMudarZoom = () => {
      const raio = raioNoZoom(mapa.getZoom());
      pontos.forEach((ponto) => ponto.setRadius(raio));
    };
    mapa.on("zoomend", aoMudarZoom);
    return () => {
      mapa.off("zoomend", aoMudarZoom);
      grupo.remove();
    };
  }, [mapa, focos]);

  return null;
}
