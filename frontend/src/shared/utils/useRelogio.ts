import { useEffect, useState } from "react";

/**
 * Hora atual (Date.now()) que se atualiza a cada `intervaloMs`.
 * Serve para textos como "Atualizado há 3 min" mudarem sozinhos.
 */
export function useRelogio(intervaloMs = 30_000): number {
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    const relogio = setInterval(() => setAgora(Date.now()), intervaloMs);
    return () => clearInterval(relogio);
  }, [intervaloMs]);
  return agora;
}
