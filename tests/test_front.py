"""Fase 4B.5: a API serve o build do front-end na mesma origem (C-6.9, RF-4B5.1).

Usa um build falso numa pasta temporária: o teste não depende de rodar o npm.
"""

import pytest
from fastapi.testclient import TestClient

from servico_entrada import front
from servico_entrada.app import app


def apontar_front(pasta):
    """Faz o front montado em "/" servir a pasta indicada (o build falso do teste)."""
    montagem = next(rota for rota in app.routes if getattr(rota, "name", None) == "front")
    montagem.app.directory = str(pasta)
    montagem.app.all_directories = [str(pasta)]


@pytest.fixture
def build(tmp_path, recursos):
    (tmp_path / "assets").mkdir()
    (tmp_path / "dados").mkdir()
    (tmp_path / "index.html").write_text('<!doctype html><div id="raiz"></div>', encoding="utf-8")
    (tmp_path / "assets" / "index-abc123.js").write_text("console.log('ignis')", encoding="utf-8")
    (tmp_path / "dados" / "municipios_pa.geojson").write_text('{"type":"FeatureCollection","features":[]}')
    apontar_front(tmp_path)
    yield tmp_path
    apontar_front(front.PASTA_FRONT)   # devolve o front de verdade para os outros testes


@pytest.fixture
def api(build):
    with TestClient(app) as cliente_http:
        yield cliente_http


# A fixture "recursos" (moto + variáveis) vem de test_entrada.py.
from tests.test_entrada import recursos  # noqa: E402,F401


def test_raiz_serve_o_index_html_sem_cache(api):
    resposta = api.get("/")
    assert resposta.status_code == 200
    assert '<div id="raiz">' in resposta.text
    assert resposta.headers["content-type"].startswith("text/html")
    assert resposta.headers["cache-control"] == "no-cache"


def test_assets_com_hash_tem_cache_longo(api):
    resposta = api.get("/assets/index-abc123.js")
    assert resposta.status_code == 200
    assert "immutable" in resposta.headers["cache-control"]


def test_malha_estatica_sai_como_geojson(api):
    resposta = api.get("/dados/municipios_pa.geojson")
    assert resposta.status_code == 200
    assert resposta.headers["content-type"].startswith("application/geo+json")


def test_rota_desconhecida_fora_da_api_devolve_o_index(api):
    """C-6.9: recarregar a página num caminho do front abre a página, não um erro."""
    resposta = api.get("/qualquer/coisa")
    assert resposta.status_code == 200
    assert '<div id="raiz">' in resposta.text


@pytest.mark.parametrize("caminho", ["/relatorios/a/b/c", "/mapa-publico/x", "/saude/x"])
def test_caminho_da_api_inexistente_continua_404_em_json(api, caminho):
    resposta = api.get(caminho)
    assert resposta.status_code == 404
    assert resposta.json()["codigo"] == "rota_nao_encontrada"


def test_api_continua_respondendo_com_o_front_montado(api):
    assert api.get("/saude").json()["status"] == "ok"


def test_nao_sai_da_pasta_do_build(api):
    resposta = api.get("/../../servico_entrada/app.py")
    assert "front.montar_front" not in resposta.text


def test_sem_build_a_raiz_explica_como_gerar(recursos, tmp_path):
    apontar_front(tmp_path / "nao-existe")
    with TestClient(app) as api:
        resposta = api.get("/")
    assert resposta.status_code == 404
    assert "make front" in resposta.json()["detalhe"]
    apontar_front(front.PASTA_FRONT)
