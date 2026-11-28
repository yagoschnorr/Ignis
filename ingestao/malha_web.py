"""Malha simplificada dos 144 municípios para o front-end (RF-4B2.1).

    dados/processados/municipios_pa.geojson  ->  frontend/public/dados/municipios_pa.geojson
                                              ->  frontend/public/dados/contorno_pa.geojson

Uso (na raiz, depois de make ingestao):
    python -m ingestao.malha_web            (ou: make malha-web)

É um dado de referência estático: o front usa para desenhar os limites antes de
o relatório carregar e no estado vazio (nenhum pedido concluído). Fica versionado
no Git porque é pequeno (< 1 MB) e não muda. A simplificação é a mesma do
municipios_contagem.geojson da consolidação (servico_processamento/geojson.py).
"""

import json
import os
import sys

import geopandas as gpd

from servico_processamento import geojson

ORIGEM = os.path.join("dados", "processados", "municipios_pa.geojson")
DESTINO = os.path.join("frontend", "public", "dados", "municipios_pa.geojson")
# Contorno do estado (linha de 2 px do handoff 4.3): união dos municípios simplificados.
DESTINO_CONTORNO = os.path.join("frontend", "public", "dados", "contorno_pa.geojson")
LIMITE_BYTES = 1024 * 1024


def gravar(dicionario, destino):
    os.makedirs(os.path.dirname(destino), exist_ok=True)
    with open(destino, "w", encoding="utf-8") as arquivo:
        json.dump(dicionario, arquivo, ensure_ascii=False, separators=(",", ":"))
        arquivo.write("\n")


def gerar(origem=ORIGEM, destino=DESTINO, destino_contorno=DESTINO_CONTORNO):
    malha = gpd.read_file(origem)
    simplificada = geojson.simplificar_malha(malha)
    dicionario = geojson.malha_geojson(simplificada)
    gravar(dicionario, destino)
    contorno = {"type": "Feature", "properties": {"nome": "Pará"},
                "geometry": geojson.geometria(simplificada.union_all(), geojson.CASAS_MALHA)}
    gravar(contorno, destino_contorno)
    return dicionario, os.path.getsize(destino)


def main():
    if not os.path.exists(ORIGEM):
        print(f"ERRO: falta {ORIGEM}. Rode make ingestao antes.", file=sys.stderr)
        return 1
    dicionario, tamanho = gerar()
    print(f"Gravado {DESTINO}: {len(dicionario['features'])} municípios, {tamanho / 1024:.0f} KB "
          f"(tolerância {geojson.TOLERANCIA_GRAUS}°)")
    if tamanho >= LIMITE_BYTES:
        print("ERRO: passou de 1 MB (RF-4B2.1). Aumente a tolerância.", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
