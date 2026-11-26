"""Testes da Fase 2: processar_municipio com polígonos sintéticos e com os dados reais."""

import os
import socket
import subprocess
import sys

import geopandas as gpd
import pandas as pd
import pytest
from shapely.geometry import Polygon, box

from servico_processamento.processamento import processar_municipio, selecionar_focos

PNG_ASSINATURA = b"\x89PNG\r\n\x1a\n"


@pytest.fixture
def malha():
    """Dois quadrados vizinhos com a divisa em lon = -50, e um terceiro com um furo.

    1500200 Oeste  lon -51 a -50
    1500100 Leste  lon -50 a -49   (código MENOR, listado depois de propósito)
    1500300 Anel   lon -48 a -46, com furo de -47,5 a -46,5
    """
    anel = Polygon(box(-48, -4, -46, -2).exterior.coords,
                   [box(-47.5, -3.5, -46.5, -2.5).exterior.coords])
    return gpd.GeoDataFrame(
        {"cod_ibge": ["1500200", "1500100", "1500300"], "nome": ["Oeste", "Leste", "Anel"]},
        geometry=[box(-51, -4, -50, -3), box(-50, -4, -49, -3), anel],
        crs=4326,
    )


def focos_em(pontos, data="2024-06-15 14:00", bioma="Amazônia"):
    """pontos = [(lon, lat), ...] -> DataFrame com as colunas usadas pela função."""
    return pd.DataFrame({
        "lon": [p[0] for p in pontos],
        "lat": [p[1] for p in pontos],
        "data_local": pd.to_datetime([data] * len(pontos)),
        "bioma": [bioma] * len(pontos),
    })


def total(cod, focos, malha, inicio="2024-01-01", fim="2024-12-31"):
    return processar_municipio(cod, inicio, fim, focos, malha, dpi=20)["total_focos"]


# ---------- dentro, fora e borda (CA-2.1, CA-2.2) ----------

def test_ponto_dentro_conta_e_fora_nao(malha):
    focos = focos_em([(-50.5, -3.5), (-49.5, -3.5), (-40.0, -3.5)])
    assert total("1500200", focos, malha) == 1
    assert total("1500100", focos, malha) == 1


def test_ponto_na_divisa_conta_uma_vez_no_menor_codigo(malha):
    focos = focos_em([(-50.0, -3.5)])
    assert total("1500100", focos, malha) == 1  # menor código fica com o foco
    assert total("1500200", focos, malha) == 0  # o vizinho de código maior não conta


def test_ponto_no_canto_comum_tambem_conta_uma_vez(malha):
    focos = focos_em([(-50.0, -4.0)])
    assert total("1500100", focos, malha) + total("1500200", focos, malha) == 1


def test_ponto_na_borda_externa_nao_se_perde(malha):
    focos = focos_em([(-51.0, -3.5), (-49.0, -3.5)])
    assert total("1500200", focos, malha) == 1
    assert total("1500100", focos, malha) == 1


def test_ponto_no_furo_do_poligono_nao_conta(malha):
    focos = focos_em([(-47.0, -3.0), (-47.8, -3.0)])  # 1º no furo, 2º no anel
    assert total("1500300", focos, malha) == 1


# ---------- período (horário de Belém) ----------

def test_periodo_de_um_dia_inclui_as_duas_pontas(malha):
    datas = ["2024-03-09 23:59:59", "2024-03-10 00:00:00", "2024-03-10 23:59:59.999",
             "2024-03-11 00:00:00"]
    focos = pd.concat([focos_em([(-50.5, -3.5)], data=d) for d in datas], ignore_index=True)
    assert total("1500200", focos, malha, "2024-03-10", "2024-03-10") == 2


def test_focos_por_mes_soma_o_total_e_inclui_meses_sem_foco(malha):
    focos = pd.concat([focos_em([(-50.5, -3.5)], data="2024-01-20 10:00"),
                       focos_em([(-50.5, -3.6)], data="2024-03-05 10:00"),
                       focos_em([(-50.4, -3.5)], data="2024-03-06 10:00")], ignore_index=True)
    r = processar_municipio("1500200", "2024-01-01", "2024-04-30", focos, malha, dpi=20)
    assert r["focos_por_mes"] == {"2024-01": 1, "2024-02": 0, "2024-03": 2, "2024-04": 0}
    assert sum(r["focos_por_mes"].values()) == r["total_focos"] == 3


def test_focos_por_bioma_ignora_bioma_vazio(malha):
    focos = pd.concat([focos_em([(-50.5, -3.5)], bioma="Amazônia"),
                       focos_em([(-50.4, -3.5)], bioma=None)], ignore_index=True)
    r = processar_municipio("1500200", "2024-01-01", "2024-12-31", focos, malha, dpi=20)
    assert r["total_focos"] == 2
    assert r["focos_por_bioma"] == {"Amazônia": 1}


# ---------- retorno e mapa ----------

def test_municipio_sem_focos_gera_png_valido(malha):
    r = processar_municipio("1500300", "2024-01-01", "2024-12-31", focos_em([]), malha, dpi=20)
    assert r["total_focos"] == 0
    assert r["png"].startswith(PNG_ASSINATURA)
    assert set(r) == {"cod_ibge", "nome", "total_focos", "focos_por_mes", "focos_por_bioma",
                      "png", "duracao_ms"}
    assert r["nome"] == "Anel"


def test_densidade_e_dpi_geram_png_maior(malha):
    focos = focos_em([(-50.5, -3.5), (-50.4, -3.6), (-50.6, -3.4)])
    simples = processar_municipio("1500200", "2024-01-01", "2024-12-31", focos, malha, dpi=50)
    detalhado = processar_municipio("1500200", "2024-01-01", "2024-12-31", focos, malha,
                                    dpi=100, densidade=True)
    assert detalhado["png"].startswith(PNG_ASSINATURA)
    assert len(detalhado["png"]) > len(simples["png"])
    assert detalhado["total_focos"] == simples["total_focos"] == 3


def test_municipio_inexistente_da_erro(malha):
    with pytest.raises(ValueError, match="9999999"):
        selecionar_focos("9999999", "2024-01-01", "2024-12-31", focos_em([]), malha)


# ---------- função pura (CA-2.4) ----------

def test_nao_abre_conexao_de_rede(malha, monkeypatch):
    def proibido(*args, **kwargs):
        raise AssertionError("processar_municipio tentou abrir uma conexão de rede")

    monkeypatch.setattr(socket, "socket", proibido)
    monkeypatch.setattr(socket, "create_connection", proibido)
    focos = focos_em([(-50.5, -3.5)])
    assert processar_municipio("1500200", "2024-01-01", "2024-12-31", focos, malha,
                               dpi=20, densidade=True)["total_focos"] == 1


def test_modulo_nao_importa_boto3():
    # Processo novo: o pytest já pode ter importado boto3 por causa de outros testes.
    codigo = ("import sys, servico_processamento.processamento; "
              "print('boto3' in sys.modules or 'botocore' in sys.modules)")
    saida = subprocess.run([sys.executable, "-c", codigo], capture_output=True, text=True,
                           check=True, cwd=os.path.dirname(os.path.dirname(__file__)))
    assert saida.stdout.strip() == "False"


# ---------- dados reais (CA-2.3) ----------

PARQUET = os.path.join("dados", "processados", "focos_pa_2024.parquet")
MALHA = os.path.join("dados", "processados", "municipios_pa.geojson")


@pytest.mark.dados
@pytest.mark.skipif(not (os.path.exists(PARQUET) and os.path.exists(MALHA)),
                    reason="rode make ingestao")
def test_soma_dos_144_municipios_igual_aos_focos_dentro_do_para():
    from ingestao.preparar import atribuir_municipios

    focos = pd.read_parquet(PARQUET)
    malha_real = gpd.read_file(MALHA)
    soma = sum(len(selecionar_focos(cod, "2024-01-01", "2024-12-31", focos, malha_real))
               for cod in malha_real["cod_ibge"])
    # Conferência independente: a atribuição da Fase 1 (sjoin), outra implementação.
    cod_por_foco, _ = atribuir_municipios(focos, malha_real)
    assert soma == int(cod_por_foco.notna().sum())
    assert soma == 56068  # docs/medicoes/validacao_dados_2024.md
