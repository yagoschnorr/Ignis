"""Baixa e valida a malha municipal do Pará (UF 15) do IBGE (RF-1.5).

    .venv/bin/python -m ingestao.baixar_malha
    .venv/bin/python -m ingestao.baixar_malha --shapefile dados/brutos/PA_Municipios_2024.zip

Fontes:
    malhas v3      polígonos dos municípios (propriedade "codarea" = código IBGE)
    localidades v1 nomes e códigos dos municípios

O IBGE entrega as coordenadas em SIRGAS 2000 (EPSG:4674). A saída usa EPSG:4326
(WGS 84), o mesmo dos focos do INPE (C-5). Na escala de um município, a
diferença entre os dois é menor que 1 metro.

Validação: exatamente 144 municípios, códigos iguais aos da API de localidades,
todas as geometrias válidas (make_valid quando preciso).
"""

import argparse
import json
import os
import sys

import geopandas as gpd
import shapely

from ingestao import manifesto, rede

UF_PARA = 15
TOTAL_MUNICIPIOS_PA = 144
URL_MALHA = (
    "https://servicodados.ibge.gov.br/api/v3/malhas/estados/15"
    "?formato=application/vnd.geo+json&intrarregiao=municipio&qualidade=maxima"
)
URL_LOCALIDADES = "https://servicodados.ibge.gov.br/api/v1/localidades/estados/15/municipios"
ARQUIVO_MALHA = os.path.join(manifesto.PASTA_BRUTOS, "ibge_malha_pa_municipios.geojson")
ARQUIVO_LOCALIDADES = os.path.join(manifesto.PASTA_BRUTOS, "ibge_localidades_pa.json")

ALTERNATIVA = (
    "Alternativa se a API de malhas do IBGE estiver fora do ar: baixe a Malha Municipal "
    "Digital do Pará em shapefile\n"
    "  https://geoftp.ibge.gov.br/organizacao_do_territorio/malhas_territoriais/"
    "malhas_municipais/municipio_2024/UFs/PA/PA_Municipios_2024.zip\n"
    "(página: https://www.ibge.gov.br/geociencias/organizacao-do-territorio/"
    "malhas-territoriais/15774-malhas.html), coloque o zip em dados/brutos/ e rode:\n"
    "  .venv/bin/python -m ingestao.baixar_malha --shapefile dados/brutos/PA_Municipios_2024.zip"
)


def baixar_se_preciso(url, destino):
    os.makedirs(os.path.dirname(destino), exist_ok=True)
    if manifesto.ja_baixado(destino):
        print(f"Já baixado e SHA-256 confere com o manifesto: {destino}")
        return
    print(f"Baixando {url}")
    sha256 = rede.baixar(url, destino)
    manifesto.registrar(destino, url, sha256)
    print(f"Gravado {destino} ({os.path.getsize(destino)} bytes)")


def corrigir_geometrias(malha):
    """Aplica make_valid só onde a geometria é inválida e devolve quantas foram corrigidas."""
    invalidas = ~malha.geometry.is_valid
    if invalidas.any():
        corrigidas = shapely.make_valid(malha.geometry[invalidas].values)
        # make_valid pode devolver uma coleção com linhas soltas: ficam só os polígonos.
        corrigidas = [_so_poligonos(geometria) for geometria in corrigidas]
        malha.loc[invalidas, "geometry"] = corrigidas
    return malha, int(invalidas.sum())


def _so_poligonos(geometria):
    if geometria.geom_type in ("Polygon", "MultiPolygon"):
        return geometria
    partes = [g for g in geometria.geoms if g.geom_type in ("Polygon", "MultiPolygon")]
    return shapely.union_all(partes)


def validar(malha, codigos_esperados=None):
    """Confere as regras da RF-1.5 e para o programa com mensagem clara se algo falhar."""
    erros = []
    if len(malha) != TOTAL_MUNICIPIOS_PA:
        erros.append(f"esperava {TOTAL_MUNICIPIOS_PA} municípios, vieram {len(malha)}")
    if malha["cod_ibge"].duplicated().any():
        erros.append("há código IBGE repetido")
    if not malha["cod_ibge"].str.fullmatch(r"15\d{5}").all():
        erros.append("há código que não tem 7 dígitos começando com 15")
    if codigos_esperados is not None and set(malha["cod_ibge"]) != set(codigos_esperados):
        erros.append("códigos da malha diferentes dos da API de localidades")
    if not malha.geometry.is_valid.all():
        erros.append("geometria inválida mesmo depois do make_valid")
    if malha.crs is None or malha.crs.to_epsg() != 4326:
        erros.append(f"CRS deveria ser EPSG:4326, é {malha.crs}")
    if erros:
        raise SystemExit("Malha inválida: " + "; ".join(erros))


def montar_da_api():
    """Lê os arquivos baixados da API e devolve a malha com cod_ibge, nome e geometria."""
    malha = gpd.read_file(ARQUIVO_MALHA)
    malha = malha.set_crs(4674, allow_override=True)  # o GeoJSON do IBGE não declara o CRS
    malha["cod_ibge"] = malha["codarea"].astype(str)

    with open(ARQUIVO_LOCALIDADES, encoding="utf-8") as arquivo:
        localidades = json.load(arquivo)
    nomes = {str(item["id"]): item["nome"] for item in localidades}
    malha["nome"] = malha["cod_ibge"].map(nomes)
    return malha, sorted(nomes)


def montar_do_shapefile(caminho_zip):
    """Plano B: Malha Municipal Digital do IBGE (colunas CD_MUN e NM_MUN)."""
    malha = gpd.read_file(caminho_zip)
    malha["cod_ibge"] = malha["CD_MUN"].astype(str)
    malha["nome"] = malha["NM_MUN"]
    return malha, None


def montar_malha(shapefile=None):
    """Monta, corrige e valida a malha. Usado também pelo preparar.py."""
    if shapefile:
        malha, codigos = montar_do_shapefile(shapefile)
    else:
        malha, codigos = montar_da_api()

    malha = malha[["cod_ibge", "nome", "geometry"]].to_crs(4326)
    malha, corrigidas = corrigir_geometrias(malha)
    # Ordem estável por código: o mesmo arquivo de entrada gera sempre o mesmo GeoJSON.
    malha = malha.sort_values("cod_ibge").reset_index(drop=True)
    validar(malha, codigos)
    return malha, corrigidas


def main():
    parser = argparse.ArgumentParser(description="Baixa e valida a malha municipal do Pará.")
    parser.add_argument("--shapefile", help="zip da Malha Municipal Digital (plano B)")
    args = parser.parse_args()

    if not args.shapefile:
        try:
            baixar_se_preciso(URL_MALHA, ARQUIVO_MALHA)
            baixar_se_preciso(URL_LOCALIDADES, ARQUIVO_LOCALIDADES)
        except rede.ErroDeDownload as erro:
            print(f"ERRO: {erro}\n\n{ALTERNATIVA}", file=sys.stderr)
            sys.exit(1)

    malha, corrigidas = montar_malha(args.shapefile)
    xmin, ymin, xmax, ymax = malha.total_bounds
    print(f"Municípios:            {len(malha)}")
    print(f"Geometrias corrigidas: {corrigidas} (make_valid)")
    print(f"CRS:                   EPSG:{malha.crs.to_epsg()}")
    print(f"Extensão:              lon {xmin:.3f} a {xmax:.3f}, lat {ymin:.3f} a {ymax:.3f}")
    print(f"Exemplo:               {malha.iloc[0]['cod_ibge']} {malha.iloc[0]['nome']}")
    print("Malha válida.")


if __name__ == "__main__":
    main()
