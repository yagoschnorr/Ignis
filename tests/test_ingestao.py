"""Testes da Fase 1: parser do CSV, fuso, descartes, filtro do Pará, ponto em polígono,
download com tentativas e manifesto.

Os testes marcados com @pytest.mark.dados leem os arquivos reais de dados/ e são
pulados se eles não existirem (clone limpo). Para gerá-los: make ingestao
"""

import os

import geopandas as gpd
import httpx
import pandas as pd
import pytest
from shapely.geometry import box

from ingestao import baixar_malha, colunas, manifesto, preparar, rede

# 5 linhas copiadas do arquivo real focos_br_pa_ref_2024.csv (dado público do INPE),
# com os espaços originais em volta de id_bdq, lat e lon.
CSV_REAL = """id_bdq,foco_id,lat,lon,data_pas,pais,estado,municipio,bioma
   1666218627 ,02f287db-91e7-35f8-8ae7-b84d78acbf95,   -1.962250 ,  -47.602200 ,2024-01-02 17:09:00,Brasil,PARÁ,SÃO DOMINGOS DO CAPIM,Amazônia
   1666218629 ,adef1e35-e46d-3ffe-8786-54792b7643d1,   -1.960960 ,  -47.593270 ,2024-01-02 17:09:00,Brasil,PARÁ,MÃE DO RIO,Amazônia
   1666436557 ,bc036dbc-42dd-34e8-9646-1322b96f29e0,   -3.842790 ,  -48.119500 ,2024-01-04 16:52:00,Brasil,PARÁ,DOM ELISEU,Amazônia
   1666436558 ,9cbcf158-f2f5-33ce-837b-0d586411e8fa,   -3.729380 ,  -47.232270 ,2024-01-04 16:52:00,Brasil,PARÁ,ULIANÓPOLIS,Amazônia
   1666436559 ,33a40a93-6def-3314-a0ba-7653a3e1935a,   -3.681790 ,  -50.687460 ,2024-01-04 16:52:00,Brasil,PARÁ,PACAJÁ,Amazônia
"""

CABECALHO = "id_bdq,foco_id,lat,lon,data_pas,pais,estado,municipio,bioma\n"


def escrever_csv(tmp_path, texto, nome="focos.csv"):
    caminho = tmp_path / nome
    caminho.write_text(texto, encoding="utf-8")
    return str(caminho)


def linha(foco_id, lat="-3.0", lon="-50.0", data="2024-06-01 17:00:00", estado="PARÁ",
          municipio="PACAJÁ", bioma="Amazônia"):
    return f"1,{foco_id},{lat},{lon},{data},Brasil,{estado},{municipio},{bioma}\n"


# ---------- parser ----------

def test_parser_csv_real_segue_c10(tmp_path):
    focos, descartes, total = preparar.ler_focos_csv(escrever_csv(tmp_path, CSV_REAL), False)
    assert total == 5
    assert len(focos) == 5
    assert list(focos.columns) == colunas.COLUNAS_PARQUET
    assert focos["lat"].dtype == "float64" and focos["lon"].dtype == "float64"
    assert str(focos["data_utc"].dt.tz) == "UTC"
    assert focos["data_local"].dt.tz is None
    assert sum(descartes.values()) == 0
    # Ordenado por foco_id e com os espaços removidos.
    assert focos["foco_id"].is_monotonic_increasing
    primeiro = focos[focos["foco_id"] == "02f287db-91e7-35f8-8ae7-b84d78acbf95"].iloc[0]
    assert primeiro["lat"] == -1.96225 and primeiro["lon"] == -47.6022
    assert primeiro["municipio_inpe"] == "SÃO DOMINGOS DO CAPIM"
    assert primeiro["data_local"] == pd.Timestamp("2024-01-02 14:09:00")  # 17:09 UTC - 3 h


def test_foco_01h_utc_de_1o_de_janeiro_e_31_de_dezembro_em_belem(tmp_path):
    # CA-1.5
    texto = CABECALHO + linha("a", data="2024-01-01 01:00:00")
    focos, _, _ = preparar.ler_focos_csv(escrever_csv(tmp_path, texto), False)
    assert focos.loc[0, "data_utc"] == pd.Timestamp("2024-01-01 01:00:00", tz="UTC")
    assert focos.loc[0, "data_local"] == pd.Timestamp("2023-12-31 22:00:00")


def test_descarta_coordenada_invalida_e_conta_o_motivo(tmp_path):
    texto = (CABECALHO
             + linha("ok")
             + linha("texto", lat="abc")
             + linha("vazia", lon="")
             + linha("norte", lat="50.0")
             + linha("leste", lon="-10.0")
             + linha("data", data="ontem"))
    focos, descartes, total = preparar.ler_focos_csv(escrever_csv(tmp_path, texto), False)
    assert total == 6
    assert list(focos["foco_id"]) == ["ok"]
    assert descartes["lat/lon não numérica"] == 2
    assert descartes["lat/lon fora do Brasil"] == 2
    assert descartes["data_pas inválida"] == 1


def test_filtro_do_para_com_e_sem_acento(tmp_path):
    texto = (CABECALHO
             + linha("acento", estado="PARÁ")
             + linha("sem_acento", estado="PARA")
             + linha("minusculas", estado=" Pará ")
             + linha("parana", estado="PARANÁ")
             + linha("paraiba", estado="PARAÍBA")
             + linha("bahia", estado="BAHIA"))
    focos, descartes, _ = preparar.ler_focos_csv(escrever_csv(tmp_path, texto), True)
    assert sorted(focos["foco_id"]) == ["acento", "minusculas", "sem_acento"]
    assert descartes["outro estado (filtro do Pará)"] == 3


def test_sem_filtro_mantem_todos_os_estados(tmp_path):
    texto = CABECALHO + linha("a", estado="PARÁ") + linha("b", estado="BAHIA")
    focos, _, _ = preparar.ler_focos_csv(escrever_csv(tmp_path, texto), False)
    assert len(focos) == 2


def test_usa_id_bdq_quando_nao_ha_foco_id(tmp_path):
    texto = "id_bdq,lat,lon,data_pas,estado,municipio,bioma\n 77 ,-3,-50,2024-06-01 17:00:00,PARÁ,X,\n"
    focos, _, _ = preparar.ler_focos_csv(escrever_csv(tmp_path, texto), False)
    assert focos.loc[0, "foco_id"] == "77"
    assert pd.isna(focos.loc[0, "bioma"])  # bioma vazio vira nulo no Parquet


def test_coluna_faltando_da_erro_claro(tmp_path):
    texto = "latitude,longitude,data_pas,estado\n-3,-50,2024-06-01 17:00:00,PARÁ\n"
    with pytest.raises(SystemExit, match="colunas.py"):
        preparar.ler_focos_csv(escrever_csv(tmp_path, texto), True)


def test_normalizar_texto():
    assert preparar.normalizar_texto("SÃO DOMINGOS DO CAPIM") == "sao domingos do capim"
    assert preparar.normalizar_texto("Pau-d'Arco") == preparar.normalizar_texto("PAU D'ARCO")
    assert preparar.normalizar_texto("PARANÁ") != preparar.normalizar_texto("PARÁ")
    assert preparar.normalizar_texto(None) == ""


# ---------- ponto em polígono com polígonos sintéticos ----------

@pytest.fixture
def dois_quadrados():
    """Dois quadrados vizinhos com a divisa em lon = -50:
    1500200 cobre lon -51 a -50; 1500100 cobre lon -50 a -49 (lat -4 a -3)."""
    return gpd.GeoDataFrame(
        {"cod_ibge": ["1500200", "1500100"], "nome": ["Oeste", "Leste"]},
        geometry=[box(-51, -4, -50, -3), box(-50, -4, -49, -3)],
        crs=4326,
    )


def focos_em(pontos):
    return pd.DataFrame({"lon": [p[0] for p in pontos], "lat": [p[1] for p in pontos]})


def test_ponto_dentro_conta_e_fora_nao(dois_quadrados):
    focos = focos_em([(-50.5, -3.5), (-49.5, -3.5), (-40.0, -3.5)])
    cod, em_borda = preparar.atribuir_municipios(focos, dois_quadrados)
    assert list(cod[:2]) == ["1500200", "1500100"]
    assert pd.isna(cod[2])
    assert em_borda == 0


def test_ponto_na_divisa_conta_uma_vez_no_menor_codigo(dois_quadrados):
    focos = focos_em([(-50.0, -3.5)])
    cod, em_borda = preparar.atribuir_municipios(focos, dois_quadrados)
    assert len(cod) == 1
    assert cod[0] == "1500100"  # menor código, mesmo estando listado depois
    assert em_borda == 1


def test_ponto_na_borda_externa_nao_se_perde(dois_quadrados):
    focos = focos_em([(-51.0, -3.5), (-49.5, -3.0)])
    cod, _ = preparar.atribuir_municipios(focos, dois_quadrados)
    assert list(cod) == ["1500200", "1500100"]


def test_validar_conta_concordancia_e_ranking(dois_quadrados):
    focos = focos_em([(-50.5, -3.5), (-50.5, -3.6), (-49.5, -3.5), (-40.0, -3.5)])
    focos["municipio_inpe"] = ["OESTE", "Leste", "LESTE", "LONGE"]
    focos["foco_id"] = ["a", "b", "c", "d"]
    focos["data_utc"] = pd.Timestamp("2024-06-01 17:00", tz="UTC")
    r = preparar.validar(focos, dois_quadrados)
    assert r["com_municipio"] == 3 and r["sem_municipio"] == 1
    assert r["concordantes"] == 2  # o 2º foco está no Oeste, mas o INPE disse Leste
    assert list(r["top10"]["cod_ibge"]) == ["1500200", "1500100"]


# ---------- download com tentativas e manifesto ----------

class RespostaFalsa:
    def __init__(self, status, conteudo=b""):
        self.status_code = status
        self.conteudo = conteudo

    def __enter__(self):
        return self

    def __exit__(self, *erro):
        return False

    def iter_bytes(self):
        yield self.conteudo


def test_download_repete_timeout_e_5xx_com_espera_crescente(tmp_path, monkeypatch):
    respostas = [httpx.ConnectTimeout("demorou"), RespostaFalsa(503), RespostaFalsa(200, b"ok")]

    def stream_falso(*args, **kwargs):
        resposta = respostas.pop(0)
        if isinstance(resposta, Exception):
            raise resposta
        return resposta

    monkeypatch.setattr(rede.httpx, "stream", stream_falso)
    esperas = []
    destino = str(tmp_path / "arquivo.zip")
    sha = rede.baixar("https://exemplo/arquivo.zip", destino, dormir=esperas.append)
    assert open(destino, "rb").read() == b"ok"
    assert sha == manifesto.sha256_de(destino)
    assert esperas == [1, 2]


def test_download_desiste_depois_de_4_tentativas(tmp_path, monkeypatch):
    chamadas = []

    def stream_falso(*args, **kwargs):
        chamadas.append(1)
        raise httpx.ReadTimeout("demorou")

    monkeypatch.setattr(rede.httpx, "stream", stream_falso)
    esperas = []
    with pytest.raises(rede.ErroDeDownload, match="4 tentativas"):
        rede.baixar("https://exemplo/x", str(tmp_path / "x"), dormir=esperas.append)
    assert len(chamadas) == 4
    assert esperas == [1, 2, 4]
    assert not os.path.exists(tmp_path / "x.parcial")


def test_download_404_nao_repete(tmp_path, monkeypatch):
    chamadas = []

    def stream_falso(*args, **kwargs):
        chamadas.append(1)
        return RespostaFalsa(404)

    monkeypatch.setattr(rede.httpx, "stream", stream_falso)
    with pytest.raises(rede.ErroDeDownload, match="404"):
        rede.baixar("https://exemplo/x", str(tmp_path / "x"), dormir=lambda s: None)
    assert len(chamadas) == 1


def test_manifesto_reconhece_arquivo_ja_baixado(tmp_path):
    arquivo = tmp_path / "focos.zip"
    arquivo.write_bytes(b"conteudo")
    caminho_manifesto = str(tmp_path / "manifesto.json")
    assert not manifesto.ja_baixado(str(arquivo), caminho_manifesto)
    manifesto.registrar(str(arquivo), "https://exemplo/focos.zip",
                        manifesto.sha256_de(str(arquivo)), caminho_manifesto)
    assert manifesto.ja_baixado(str(arquivo), caminho_manifesto)
    entrada = manifesto.ler(caminho_manifesto)["focos.zip"]
    assert entrada["tamanho_bytes"] == 8 and entrada["url"] == "https://exemplo/focos.zip"
    arquivo.write_bytes(b"mudou")  # hash diferente: precisa baixar de novo
    assert not manifesto.ja_baixado(str(arquivo), caminho_manifesto)


# ---------- dados reais (pulados num clone limpo) ----------

PARQUET = os.path.join("dados", "processados", "focos_pa_2024.parquet")


@pytest.mark.dados
@pytest.mark.skipif(not os.path.exists(baixar_malha.ARQUIVO_MALHA), reason="rode make ingestao")
def test_malha_real_tem_144_municipios_validos():
    # CA-1.3
    malha, _ = baixar_malha.montar_malha()
    assert len(malha) == 144
    assert malha.geometry.is_valid.all()
    assert malha.crs.to_epsg() == 4326
    assert malha["cod_ibge"].str.fullmatch(r"15\d{5}").all()


@pytest.mark.dados
@pytest.mark.skipif(not os.path.exists(PARQUET), reason="rode make ingestao")
def test_parquet_real_tem_colunas_e_tipos_de_c10():
    # CA-1.4
    focos = pd.read_parquet(PARQUET)
    assert list(focos.columns) == colunas.COLUNAS_PARQUET
    assert pd.api.types.is_string_dtype(focos["foco_id"])
    assert focos["lat"].dtype == "float64" and focos["lon"].dtype == "float64"
    assert str(focos["data_utc"].dt.tz) == "UTC"
    assert focos["data_local"].dt.tz is None
    assert focos["foco_id"].is_unique
    assert len(focos) > 0


# ---------- vários anos: fonte auto e extração ----------

def test_auto_usa_o_arquivo_do_brasil_quando_o_do_para_da_404(monkeypatch):
    from ingestao import baixar_focos
    pedidos = []

    def baixar_zip_falso(ano, fonte, pasta):
        pedidos.append(fonte)
        if fonte == "estado":
            raise rede.ErroDeDownload("404", status=404)
        return f"{fonte}.zip"

    monkeypatch.setattr(baixar_focos, "baixar_zip", baixar_zip_falso)
    assert baixar_focos.baixar_auto(2025) == "brasil.zip"
    assert pedidos == ["estado", "brasil"]


def test_auto_nao_troca_de_fonte_em_erro_de_rede(monkeypatch):
    from ingestao import baixar_focos

    def baixar_zip_falso(ano, fonte, pasta):
        raise rede.ErroDeDownload("timeout")  # sem status: o INPE nem respondeu

    monkeypatch.setattr(baixar_focos, "baixar_zip", baixar_zip_falso)
    with pytest.raises(rede.ErroDeDownload):
        baixar_focos.baixar_auto(2025)


def test_extrair_csv_ignora_as_pastas_de_dentro_do_zip(tmp_path):
    import zipfile
    from ingestao import baixar_focos
    caminho_zip = tmp_path / "focos.zip"
    with zipfile.ZipFile(caminho_zip, "w") as arquivo_zip:
        arquivo_zip.writestr("tmp/../../focos_br_ref_2025.csv", CABECALHO)  # como o de 2025, e pior
    destino = baixar_focos.extrair_csv(str(caminho_zip), str(tmp_path))
    assert destino == str(tmp_path / "focos_br_ref_2025.csv")
    assert open(destino, encoding="utf-8").read() == CABECALHO
