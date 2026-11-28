"""GeoJSON para o mapa do front-end (Fase 4B.2, RF-4B2.1 e RF-4B2.2).

- Malha simplificada: os polígonos do IBGE têm muito mais pontos do que um mapa
  web precisa. `coverage_simplify` simplifica a malha INTEIRA de uma vez,
  mantendo as divisas iguais dos dois lados (simplificar município por
  município abriria buracos e sobreposições entre vizinhos).
- Focos do pedido: cada foco do período com o código do município, pela mesma
  regra da contagem (RF-2.2: borda incluída; na divisa, o MENOR código).

Os arquivos vão para o S3 comprimidos com gzip (Content-Encoding: gzip): o
navegador descomprime sozinho, e o focos.geojson de um ano cai de ~8 MB para ~1 MB.
"""

import gzip
import json

import geopandas as gpd
import pandas as pd
import shapely
from shapely.geometry import mapping

# 0,005° ≈ 550 m: cerca de meio pixel no zoom 7, o enquadramento do Pará.
# A malha estática fica com ~635 KB, abaixo do limite de 1 MB (D-4B2.1).
TOLERANCIA_GRAUS = 0.005
CASAS_MALHA = 5   # ~1 m
CASAS_FOCOS = 4   # ~11 m (C-5)


def simplificar_malha(malha, tolerancia=TOLERANCIA_GRAUS):
    """Cópia da malha com as geometrias simplificadas, divisas preservadas."""
    simplificada = malha.sort_values("cod_ibge").reset_index(drop=True).copy()
    simplificada["geometry"] = shapely.coverage_simplify(simplificada.geometry.values, tolerancia)
    return simplificada


def _arredondar(coordenadas, casas):
    if isinstance(coordenadas[0], (int, float)):
        return [round(valor, casas) for valor in coordenadas]
    return [_arredondar(parte, casas) for parte in coordenadas]


def geometria(geom, casas):
    """Geometria shapely -> dicionário GeoJSON com coordenadas arredondadas."""
    dicionario = mapping(geom)
    return {"type": dicionario["type"], "coordinates": _arredondar(dicionario["coordinates"], casas)}


def malha_geojson(malha_simplificada, totais=None):
    """FeatureCollection dos municípios: cod_ibge, nome e (se `totais`) total_focos."""
    feicoes = []
    for linha in malha_simplificada.itertuples():
        propriedades = {"cod_ibge": linha.cod_ibge, "nome": linha.nome}
        if totais is not None:
            propriedades["total_focos"] = int(totais.get(linha.cod_ibge, 0))
        feicoes.append({"type": "Feature", "properties": propriedades,
                        "geometry": geometria(linha.geometry, CASAS_MALHA)})
    return {"type": "FeatureCollection", "features": feicoes}


def atribuir_municipios(focos, malha):
    """Código IBGE de cada foco (Series alinhada com `focos`), ou NaN fora do Pará.

    covered_by inclui a borda; se o foco cai em mais de um município (divisa),
    fica o de MENOR código, como em processar_municipio (RF-2.2).
    """
    pontos = gpd.GeoDataFrame(geometry=gpd.points_from_xy(focos["lon"], focos["lat"]),
                              index=focos.index, crs=malha.crs)
    juncao = gpd.sjoin(pontos, malha[["cod_ibge", "geometry"]], predicate="covered_by", how="inner")
    menor_codigo = juncao.groupby(level=0)["cod_ibge"].min()
    return menor_codigo.reindex(focos.index)


def focos_geojson(focos, codigos):
    """FeatureCollection de pontos com data_local (horário de Belém) e cod_ibge (C-5)."""
    feicoes = []
    for lon, lat, data_local, cod in zip(focos["lon"], focos["lat"], focos["data_local"], codigos):
        feicoes.append({
            "type": "Feature",
            "properties": {"data_local": pd.Timestamp(data_local).strftime("%Y-%m-%dT%H:%M:%S"),
                           "cod_ibge": cod},
            "geometry": {"type": "Point",
                         "coordinates": [round(float(lon), CASAS_FOCOS), round(float(lat), CASAS_FOCOS)]},
        })
    return {"type": "FeatureCollection", "features": feicoes}


def comprimido(dicionario):
    """JSON compacto (sem espaços) comprimido com gzip, pronto para o S3."""
    texto = json.dumps(dicionario, ensure_ascii=False, separators=(",", ":"))
    # mtime=0: o mesmo conteúdo dá sempre os mesmos bytes (regravar não muda o ETag).
    return gzip.compress(texto.encode("utf-8"), mtime=0)
