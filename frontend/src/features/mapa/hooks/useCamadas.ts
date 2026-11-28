import { useCallback, useState } from "react";
import type { Camadas } from "../types";

const CHAVE = "ignis.camadas";
export const CAMADAS_PADRAO: Camadas = {
  fundo: "claro",
  limites: true,
  coropletico: true,
  pontos: true,
};

function lerGuardadas(): Camadas {
  // localStorage pode estar bloqueado (modo privado): na dúvida, o padrão (handoff 4.6).
  try {
    const texto = localStorage.getItem(CHAVE);
    if (!texto) return CAMADAS_PADRAO;
    const guardadas = JSON.parse(texto) as Partial<Camadas>;
    return {
      fundo: guardadas.fundo === "satelite" ? "satelite" : "claro",
      limites: guardadas.limites !== false,
      coropletico: guardadas.coropletico !== false,
      pontos: guardadas.pontos !== false,
    };
  } catch {
    return CAMADAS_PADRAO;
  }
}

/** Fundo e camadas do mapa, guardados no navegador entre as visitas. */
export function useCamadas(): [Camadas, (mudanca: Partial<Camadas>) => void] {
  const [camadas, setCamadas] = useState<Camadas>(lerGuardadas);
  const mudar = useCallback((mudanca: Partial<Camadas>) => {
    setCamadas((atuais) => {
      const novas = { ...atuais, ...mudanca };
      try {
        localStorage.setItem(CHAVE, JSON.stringify(novas));
      } catch {
        // sem localStorage: a escolha vale só nesta página
      }
      return novas;
    });
  }, []);
  return [camadas, mudar];
}
