// Chamadas à API da feature "mapa". Toda chamada usa requisitar() (C-8).
// Os GeoJSON vêm do S3 por link pré-assinado (outra origem, CORS de leitura no
// bucket, RF-4B2.4) e chegam comprimidos com gzip: o navegador descomprime sozinho.
import { requisitar } from "@/shared/api";
import type { ContornoPara, Focos, MapaDoPedido, MapaPublico, Municipios } from "./types";

export function buscarMapaPublico(sinal?: AbortSignal): Promise<MapaPublico> {
  return requisitar<MapaPublico>("/mapa-publico", { sinal });
}

export function buscarMapaDoPedido(pedidoId: string, sinal?: AbortSignal): Promise<MapaDoPedido> {
  return requisitar<MapaDoPedido>(`/relatorios/${encodeURIComponent(pedidoId)}/mapa`, { sinal });
}

export function baixarMunicipios(url: string, sinal?: AbortSignal): Promise<Municipios> {
  return requisitar<Municipios>(url, { sinal });
}

export function baixarFocos(url: string, sinal?: AbortSignal): Promise<Focos> {
  return requisitar<Focos>(url, { sinal });
}

/** Malha estática simplificada (gerada por make malha-web, servida junto com o front). */
export function baixarMalhaEstatica(sinal?: AbortSignal): Promise<Municipios> {
  return requisitar<Municipios>("/dados/municipios_pa.geojson", { sinal });
}

export function baixarContornoPara(sinal?: AbortSignal): Promise<ContornoPara> {
  return requisitar<ContornoPara>("/dados/contorno_pa.geojson", { sinal });
}
