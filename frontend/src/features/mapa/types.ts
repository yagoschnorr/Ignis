// Tipos da feature "mapa". As respostas da API espelham C-6.5 e C-6.7
// (docs/specs/00-contratos.md); uma mudança em C-6 muda estes tipos no mesmo commit.
import type { Feature, FeatureCollection, MultiPolygon, Point, Polygon } from "geojson";

/** GET /mapa-publico (C-6.7). Campos nulos: mapa publicado antes da 4B.2. */
export interface MapaPublico {
  pedido_id: string;
  data_inicio: string;
  data_fim: string;
  concluido_em: string;
  total_focos: number | null;
  municipios_com_focos: number | null;
  mapa_png_url: string;
  municipios_geojson_url: string | null;
  focos_geojson_url: string | null;
  /** Quando a API leu o arquivo (cache de 60 s): base do "Atualizado há N min". */
  gerado_em: string;
  max_idade_s: number;
}

/** GET /relatorios/{id}/mapa (C-6.5). */
export interface MapaDoPedido {
  pedido_id: string;
  municipios_geojson_url: string;
  focos_geojson_url: string;
  links_expiram_em: string;
}

/** Propriedades de cada município (C-5). Sem total_focos na malha estática. */
export interface PropriedadesMunicipio {
  cod_ibge: string;
  nome: string;
  total_focos?: number;
}

export type Municipios = FeatureCollection<Polygon | MultiPolygon, PropriedadesMunicipio>;
export type ContornoPara = Feature<Polygon | MultiPolygon>;

/** Propriedades de cada foco (C-5): data no horário de Belém e município. */
export interface PropriedadesFoco {
  data_local: string;
  cod_ibge: string;
}

export type Focos = FeatureCollection<Point, PropriedadesFoco>;

/** O que o mapa desenha de um relatório concluído. */
export interface DadosDoMapa {
  municipios: Municipios;
  focos: Focos;
}

/** Estado da carga de um hook do mapa. vazio = nenhum relatório para mostrar. */
export type EstadoCarga = "carregando" | "pronto" | "vazio" | "erro";

/** Fundo do mapa e camadas ligadas (menu de camadas, handoff 2.12 e 4.6). */
export interface Camadas {
  fundo: "claro" | "satelite";
  limites: boolean;
  coropletico: boolean;
  pontos: boolean;
}

/** Como o painel lateral está: muda o enquadramento e a forma da legenda. */
export type SituacaoPainel = "fechado" | "aberto" | "largo";
