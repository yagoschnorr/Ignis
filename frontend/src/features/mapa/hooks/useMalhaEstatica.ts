import { useEffect, useState } from "react";
import { baixarContornoPara, baixarMalhaEstatica } from "../api";
import type { ContornoPara, Municipios } from "../types";

interface MalhaEstatica {
  municipios: Municipios;
  contorno: ContornoPara;
}

// Uma carga só por página: a malha não muda (dado de referência estático, RF-4B2.1).
let carga: Promise<MalhaEstatica> | null = null;

function carregarUmaVez(): Promise<MalhaEstatica> {
  carga ??= Promise.all([baixarMalhaEstatica(), baixarContornoPara()]).then(
    ([municipios, contorno]) => ({
      municipios,
      contorno,
    }),
  );
  // Se falhar, a próxima montagem tenta de novo.
  carga.catch(() => {
    carga = null;
  });
  return carga;
}

/** Limites dos 144 municípios e contorno do Pará, para o mapa antes de haver relatório. */
export function useMalhaEstatica(): MalhaEstatica | null {
  const [malha, setMalha] = useState<MalhaEstatica | null>(null);
  useEffect(() => {
    let ativo = true;
    carregarUmaVez()
      .then((resultado) => {
        if (ativo) setMalha(resultado);
      })
      .catch(() => undefined); // sem malha estática, o mapa só mostra o fundo
    return () => {
      ativo = false;
    };
  }, []);
  return malha;
}
