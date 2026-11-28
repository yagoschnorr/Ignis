import type { Map as MapaLeaflet } from "leaflet";
import { Layers, Minus, Plus, Scan } from "lucide-react";
import { useEffect, useState } from "react";
import type { Camadas } from "../types";
import estilos from "./ControlesMapa.module.css";
import { MenuCamadas } from "./MenuCamadas";

interface Props {
  mapa: MapaLeaflet | null;
  camadas: Camadas;
  onMudarCamadas: (mudanca: Partial<Camadas>) => void;
  onEnquadrar: () => void;
  /** Aviso do satélite que falhou (handoff 2.12). */
  avisoSatelite: string | null;
  menuAberto: boolean;
  onAlternarMenu: (aberto: boolean) => void;
}

/** Zoom, camadas e "Enquadrar o Pará" (handoff 2.12). Os controles nativos do Leaflet ficam desligados. */
export function ControlesMapa({
  mapa,
  camadas,
  onMudarCamadas,
  onEnquadrar,
  avisoSatelite,
  menuAberto,
  onAlternarMenu,
}: Props) {
  const [zoom, setZoom] = useState<number | null>(null);

  useEffect(() => {
    if (!mapa) return;
    const aoMudar = () => setZoom(mapa.getZoom());
    mapa.on("zoomend", aoMudar);
    aoMudar();
    return () => {
      mapa.off("zoomend", aoMudar);
    };
  }, [mapa]);

  const noMaximo = mapa !== null && zoom !== null && zoom >= mapa.getMaxZoom();
  const noMinimo = mapa !== null && zoom !== null && zoom <= mapa.getMinZoom();

  return (
    <>
      <div className={estilos.controles}>
        <div className={estilos.grupo}>
          <button
            type="button"
            className={estilos.botao}
            aria-label="Aproximar"
            disabled={!mapa || noMaximo}
            onClick={() => mapa?.zoomIn()}
          >
            <Plus aria-hidden="true" />
          </button>
          <button
            type="button"
            className={estilos.botao}
            aria-label="Afastar"
            disabled={!mapa || noMinimo}
            onClick={() => mapa?.zoomOut()}
          >
            <Minus aria-hidden="true" />
          </button>
        </div>
        <div className={estilos.grupo}>
          <button
            type="button"
            className={`${estilos.botao} ${menuAberto ? estilos.ativo : ""}`}
            aria-label="Camadas"
            aria-expanded={menuAberto}
            onClick={() => onAlternarMenu(!menuAberto)}
          >
            <Layers aria-hidden="true" />
          </button>
          <button
            type="button"
            className={estilos.botao}
            aria-label="Enquadrar o Pará"
            disabled={!mapa}
            onClick={onEnquadrar}
          >
            <Scan aria-hidden="true" />
          </button>
        </div>
      </div>
      {menuAberto ? (
        <MenuCamadas camadas={camadas} onMudar={onMudarCamadas} aviso={avisoSatelite} />
      ) : null}
    </>
  );
}
