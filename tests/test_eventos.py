"""Testes da Fase 4 no serviço de entrada: consumidor de eventos, resultado e mapa público."""

import json

import boto3
import pytest
from fastapi.testclient import TestClient
from moto import mock_aws

from comum import aws, config
from comum.dynamo import de_dynamo, para_dynamo
from servico_entrada import consumidor_eventos, mapa_publico, publicacao
from servico_entrada.app import app

REGIAO = "us-east-1"
TABELA = "queimadas-pedidos"
BUCKET = "queimadas-processamento-teste"
CODIGOS = [f"15{numero:05d}" for numero in range(144)]
PEDIDO = "11111111-2222-5333-8444-555555555555"
CHAVES = {"resumo_json": f"resultados/{PEDIDO}/resumo.json",
          "resumo_csv": f"resultados/{PEDIDO}/resumo.csv",
          "mapa_para": f"resultados/{PEDIDO}/mapa_para.png",
          "municipios_geojson": f"resultados/{PEDIDO}/municipios_contagem.geojson",
          "focos_geojson": f"resultados/{PEDIDO}/focos.geojson"}
# Pedido consolidado antes da 4B.2: sem os GeoJSON.
CHAVES_ANTIGAS = {nome: chave for nome, chave in CHAVES.items() if not nome.endswith("_geojson")}


@pytest.fixture
def nuvem(monkeypatch):
    with mock_aws():
        aws.limpar_clientes()
        mapa_publico.limpar_cache()
        dynamodb = boto3.client("dynamodb", region_name=REGIAO)
        dynamodb.create_table(
            TableName=TABELA, BillingMode="PAY_PER_REQUEST",
            KeySchema=[{"AttributeName": "pedido_id", "KeyType": "HASH"}],
            AttributeDefinitions=[{"AttributeName": "pedido_id", "AttributeType": "S"}])
        sqs = boto3.client("sqs", region_name=REGIAO)
        tarefas = sqs.create_queue(QueueName="queimadas-tarefas")["QueueUrl"]
        eventos = sqs.create_queue(QueueName="queimadas-eventos")["QueueUrl"]
        s3 = boto3.client("s3", region_name=REGIAO)
        s3.create_bucket(Bucket=BUCKET)
        malha = {"type": "FeatureCollection", "features": [
            {"type": "Feature", "properties": {"cod_ibge": c, "nome": c}, "geometry": None} for c in CODIGOS]}
        s3.put_object(Bucket=BUCKET, Key=publicacao.CHAVE_MALHA, Body=json.dumps(malha).encode())

        for nome, valor in {"AWS_REGION": REGIAO, "TABELA_PEDIDOS": TABELA, "FILA_TAREFAS_URL": tarefas,
                            "FILA_EVENTOS_URL": eventos, "BUCKET_PROCESSAMENTO": BUCKET}.items():
            monkeypatch.setenv(nome, valor)
        dynamodb.put_item(TableName=TABELA, Item=para_dynamo({
            "pedido_id": PEDIDO, "status": "RECEBIDO", "data_inicio": "2024-01-01",
            "data_fim": "2024-12-31", "satelite": "referencia", "criado_em": "2026-11-27T12:00:00.000Z",
            "tarefas_publicadas": True, "zonas": {}, "municipios": {}}))
        yield {"dynamodb": dynamodb, "sqs": sqs, "s3": s3, "tarefas": tarefas, "eventos": eventos,
               "cfg": config.carregar()}
        aws.limpar_clientes()


def entregar(nuvem, evento):
    """Põe o evento na fila e faz o consumidor tratar, como no laço principal."""
    nuvem["sqs"].send_message(QueueUrl=nuvem["eventos"], MessageBody=json.dumps(evento))
    mensagem = nuvem["sqs"].receive_message(QueueUrl=nuvem["eventos"])["Messages"][0]
    return consumidor_eventos.tratar_mensagem(nuvem["dynamodb"], nuvem["sqs"], nuvem["cfg"], mensagem)


def concluido(cod, pedido=PEDIDO, az="local", em="2026-11-27T12:00:01.000Z", total=1, instancia="i-1"):
    return {"versao": 1, "tipo": "municipio_concluido", "pedido_id": pedido, "cod_ibge": cod,
            "nome": f"Município {cod}", "total_focos": total, "instancia_id": instancia, "az": az,
            "concluido_em": em}


def consolidado(total=144, chaves=CHAVES):
    return {"versao": 1, "tipo": "pedido_consolidado", "pedido_id": PEDIDO, "total_focos": total,
            "municipios_com_focos": 144, "concluido_em": "2026-11-27T12:00:48.200Z", "chaves": chaves}


def pedido(nuvem, pedido_id=PEDIDO):
    resposta = nuvem["dynamodb"].get_item(TableName=TABELA, Key=para_dynamo({"pedido_id": pedido_id}),
                                          ConsistentRead=True)
    return de_dynamo(resposta["Item"]) if "Item" in resposta else None


def tarefas_consolidar(nuvem):
    corpos = []
    while True:
        mensagens = nuvem["sqs"].receive_message(QueueUrl=nuvem["tarefas"], MaxNumberOfMessages=10,
                                                 VisibilityTimeout=0).get("Messages", [])
        if not mensagens:
            return corpos
        for mensagem in mensagens:
            corpos.append(json.loads(mensagem["Body"]))
            nuvem["sqs"].delete_message(QueueUrl=nuvem["tarefas"], ReceiptHandle=mensagem["ReceiptHandle"])


# ---------------------------------------------------- consumidor de eventos

def test_primeiro_municipio_leva_a_processando(nuvem):
    assert entregar(nuvem, concluido(CODIGOS[0])) is True
    atual = pedido(nuvem)
    assert atual["status"] == "PROCESSANDO"
    assert atual["municipios_concluidos"] == {CODIGOS[0]}
    assert atual["processando_em"]


def test_municipio_concluido_guarda_zona_e_total_por_municipio(nuvem):
    """4B.3: o mapa durante o pedido pinta pela classe e conta por zona."""
    entregar(nuvem, concluido(CODIGOS[0], az="us-east-1a", total=7356))
    entregar(nuvem, concluido(CODIGOS[1], az="us-east-1b", total=0))
    entregar(nuvem, concluido(CODIGOS[0], az="us-east-1a", total=7356))   # repetido: nada muda
    atual = pedido(nuvem)
    assert atual["municipios"] == {CODIGOS[0]: {"az": "us-east-1a", "total_focos": 7356},
                                   CODIGOS[1]: {"az": "us-east-1b", "total_focos": 0}}
    assert len(atual["municipios_concluidos"]) == 2


def test_zona_guarda_o_ultimo_municipio_concluido_e_evento_atrasado_nao_sobrescreve(nuvem):
    """CA-4B3.6: o evento mais velho chega depois e não apaga o mais novo da zona."""
    entregar(nuvem, concluido(CODIGOS[0], az="us-east-1a", em="2026-11-27T12:00:10.000Z", instancia="i-a"))
    entregar(nuvem, concluido(CODIGOS[1], az="us-east-1a", em="2026-11-27T12:00:05.000Z", instancia="i-a"))
    entregar(nuvem, concluido(CODIGOS[2], az="us-east-1b", em="2026-11-27T12:00:07.000Z", instancia="i-b"))
    atual = pedido(nuvem)
    assert atual["zonas"]["us-east-1a"] == {"instancia_id": "i-a", "cod_ibge": CODIGOS[0],
                                           "nome": f"Município {CODIGOS[0]}", "em": "2026-11-27T12:00:10.000Z"}
    assert atual["zonas"]["us-east-1b"]["cod_ibge"] == CODIGOS[2]
    # O atrasado não travou o progresso: os 3 contam.
    assert len(atual["municipios_concluidos"]) == 3


def test_144_municipios_enviam_consolidar_uma_vez_e_levam_a_consolidando(nuvem):
    for cod in CODIGOS:
        entregar(nuvem, concluido(cod))
    atual = pedido(nuvem)
    assert atual["status"] == "CONSOLIDANDO"
    assert atual["consolidacao_enviada"] is True
    assert len(atual["municipios_concluidos"]) == 144
    assert tarefas_consolidar(nuvem) == [{"versao": 1, "tipo": "consolidar", "pedido_id": PEDIDO,
                                          "data_inicio": "2024-01-01", "data_fim": "2024-12-31",
                                          "satelite": "referencia"}]


def test_evento_repetido_nao_muda_o_progresso_nem_reenvia_consolidar(nuvem):
    """CA-4.6"""
    for cod in CODIGOS[:10]:
        entregar(nuvem, concluido(cod))
    entregar(nuvem, concluido(CODIGOS[0]))   # repetido
    assert len(pedido(nuvem)["municipios_concluidos"]) == 10

    for cod in CODIGOS[10:]:
        entregar(nuvem, concluido(cod))
    entregar(nuvem, concluido(CODIGOS[-1]))  # o 144º repetido, já em CONSOLIDANDO
    assert len(pedido(nuvem)["municipios_concluidos"]) == 144
    assert len(tarefas_consolidar(nuvem)) == 1


def test_pedido_consolidado_conclui_e_eventos_atrasados_nao_mudam_nada(nuvem):
    """Fora de ordem: municipio_concluido repetido chega depois do pedido_consolidado."""
    for cod in CODIGOS:
        entregar(nuvem, concluido(cod))
    assert entregar(nuvem, consolidado(total=4321)) is True
    atual = pedido(nuvem)
    assert atual["status"] == "CONCLUIDO"
    assert atual["chaves_resultado"] == CHAVES
    assert atual["total_focos"] == 4321
    assert atual["concluido_em"] == "2026-11-27T12:00:48.200Z"

    assert entregar(nuvem, concluido(CODIGOS[5])) is True   # apagado, sem efeito
    assert entregar(nuvem, consolidado(total=1)) is True     # repetido, sem efeito
    depois = pedido(nuvem)
    assert depois["status"] == "CONCLUIDO" and depois["total_focos"] == 4321
    assert len(depois["municipios_concluidos"]) == 144


def test_falha_leva_a_falhou_e_e_final(nuvem):
    entregar(nuvem, concluido(CODIGOS[0]))
    entregar(nuvem, {"versao": 1, "tipo": "municipio_falhou", "pedido_id": PEDIDO, "cod_ibge": CODIGOS[1],
                     "tentativas": 5, "erro": "ValueError: x", "instancia_id": "i-1", "az": "local"})
    atual = pedido(nuvem)
    assert atual["status"] == "FALHOU"
    assert atual["erro"] == {"codigo": "municipio_falhou", "detalhe": "ValueError: x", "cod_ibge": CODIGOS[1]}

    entregar(nuvem, concluido(CODIGOS[2]))
    entregar(nuvem, consolidado())
    assert pedido(nuvem)["status"] == "FALHOU"
    assert len(pedido(nuvem)["municipios_concluidos"]) == 1


def test_evento_de_pedido_desconhecido_nao_cria_item(nuvem):
    outro = "99999999-2222-5333-8444-555555555555"
    assert entregar(nuvem, concluido(CODIGOS[0], pedido=outro)) is True
    assert entregar(nuvem, {"versao": 1, "tipo": "consolidacao_falhou", "pedido_id": outro, "erro": "x"}) is True
    assert pedido(nuvem, outro) is None


def test_evento_desconhecido_nao_e_apagado(nuvem):
    assert entregar(nuvem, {"versao": 1, "tipo": "outro"}) is False
    assert entregar(nuvem, {**concluido(CODIGOS[0]), "versao": 2}) is False


# --------------------------------------------- GET /relatorios/{id}/resultado

@pytest.fixture
def api(nuvem):
    with TestClient(app) as cliente_http:
        yield cliente_http


def gravar_resumo(nuvem):
    resumo = {"versao": 1, "pedido_id": PEDIDO, "data_inicio": "2024-01-01", "data_fim": "2024-12-31",
              "satelite": "referencia", "gerado_em": "x", "total_focos": 30, "municipios_com_focos": 2,
              "focos_sem_municipio": 0, "municipios": [
                  {"cod_ibge": "1500001", "nome": "B", "total_focos": 20, "focos_por_mes": {"2024-01": 20},
                   "png_chave": f"resultados/{PEDIDO}/municipios/1500001.png"},
                  {"cod_ibge": "1500000", "nome": "A", "total_focos": 10, "focos_por_mes": {"2024-01": 10},
                   "png_chave": f"resultados/{PEDIDO}/municipios/1500000.png"}]}
    nuvem["s3"].put_object(Bucket=BUCKET, Key=CHAVES["resumo_json"], Body=json.dumps(resumo).encode())


def test_get_relatorio_devolve_municipios_e_zonas(api, nuvem):
    """C-6.2 (4B.3): municipios_concluidos, municipios {az, total_focos} e zonas."""
    entregar(nuvem, concluido(CODIGOS[0], az="us-east-1a", total=12))
    corpo = api.get(f"/relatorios/{PEDIDO}").json()
    assert corpo["municipios_concluidos"] == [CODIGOS[0]]
    assert corpo["municipios"] == {CODIGOS[0]: {"az": "us-east-1a", "total_focos": 12}}
    assert corpo["zonas"]["us-east-1a"]["nome"] == f"Município {CODIGOS[0]}"
    assert corpo["progresso"] == {"concluidos": 1, "total": 144}
    assert corpo["status"] == "PROCESSANDO"


def test_resultado_antes_de_concluir_da_409(api):
    resposta = api.get(f"/relatorios/{PEDIDO}/resultado")
    assert resposta.status_code == 409
    assert resposta.json()["codigo"] == "pedido_nao_concluido"


def test_resultado_de_pedido_inexistente_da_404(api):
    resposta = api.get("/relatorios/99999999-2222-5333-8444-555555555555/resultado")
    assert resposta.status_code == 404
    assert resposta.json()["codigo"] == "pedido_nao_encontrado"


def test_resultado_concluido_traz_totais_e_links_de_15_min(api, nuvem):
    for cod in CODIGOS:
        entregar(nuvem, concluido(cod))
    entregar(nuvem, consolidado(total=30))
    gravar_resumo(nuvem)

    resposta = api.get(f"/relatorios/{PEDIDO}/resultado")
    assert resposta.status_code == 200
    corpo = resposta.json()
    assert corpo["total_focos"] == 30 and corpo["municipios_com_focos"] == 2
    assert [m["cod_ibge"] for m in corpo["municipios"]] == ["1500001", "1500000"]
    assert corpo["duracao_s"] == 48.2
    assert "X-Amz-Expires=900" in corpo["links"]["csv"]   # assinatura v4, validade de 900 s
    assert "resumo.csv" in corpo["links"]["csv"]
    assert "municipios/1500001.png" in corpo["municipios"][0]["mapa_url"]
    assert set(corpo["links"]) == {"csv", "json", "mapa_para"}
    # 4B.4: o navegador baixa com nome de arquivo (Content-Disposition pelo link).
    assert "response-content-disposition=attachment" in corpo["links"]["csv"]
    assert "ignis-1111-2024-01-01-2024-12-31.csv" in corpo["links"]["csv"]
    assert "ignis-1111-para.png" in corpo["links"]["mapa_para"]


# ------------------------------------------------- GET /relatorios/{id}/mapa

def concluir(nuvem, chaves=CHAVES):
    for cod in CODIGOS:
        entregar(nuvem, concluido(cod))
    entregar(nuvem, consolidado(total=30, chaves=chaves))


def test_mapa_antes_de_concluir_da_409(api):
    resposta = api.get(f"/relatorios/{PEDIDO}/mapa")
    assert resposta.status_code == 409
    assert resposta.json()["codigo"] == "pedido_nao_concluido"


def test_mapa_do_pedido_concluido_traz_os_dois_links(api, nuvem):
    """C-6.5: links pré-assinados de 900 s, só com as chaves recebidas no evento."""
    concluir(nuvem)
    resposta = api.get(f"/relatorios/{PEDIDO}/mapa")
    assert resposta.status_code == 200
    corpo = resposta.json()
    assert set(corpo) == {"pedido_id", "municipios_geojson_url", "focos_geojson_url", "links_expiram_em"}
    assert "municipios_contagem.geojson" in corpo["municipios_geojson_url"]
    assert "focos.geojson" in corpo["focos_geojson_url"]
    assert "X-Amz-Expires=900" in corpo["focos_geojson_url"]


def test_mapa_de_pedido_sem_geojson_da_404_mapa_indisponivel(api, nuvem):
    concluir(nuvem, chaves=CHAVES_ANTIGAS)
    resposta = api.get(f"/relatorios/{PEDIDO}/mapa")
    assert resposta.status_code == 404
    assert resposta.json()["codigo"] == "mapa_indisponivel"


def test_mapa_de_pedido_inexistente_da_404(api):
    resposta = api.get("/relatorios/99999999-2222-5333-8444-555555555555/mapa")
    assert resposta.json()["codigo"] == "pedido_nao_encontrado"


# ------------------------------------------------------- GET /mapa-publico

def contar_get_object(cliente_s3):
    chamadas = []
    # before-call: só chamadas de verdade ao S3 (gerar link pré-assinado não chama a AWS).
    cliente_s3.meta.events.register("before-call.s3.GetObject",
                                    lambda params, **_: chamadas.append(params["url_path"].split("/")[-1]))
    return chamadas


def test_mapa_publico_sem_pedido_concluido_da_404(api):
    resposta = api.get("/mapa-publico")
    assert resposta.status_code == 404
    assert resposta.json()["codigo"] == "sem_mapa_publico"


def test_mapa_publico_repetido_em_menos_de_60s_nao_le_o_s3(api, nuvem):
    """CA-4.10"""
    nuvem["s3"].put_object(Bucket=BUCKET, Key="publico/mapa_atual.json", Body=json.dumps(
        {"versao": 1, "pedido_id": PEDIDO, "data_inicio": "2024-01-01", "data_fim": "2024-12-31",
         "concluido_em": "2026-11-27T12:00:48.200Z", "total_focos": 30, "municipios_com_focos": 2,
         "chaves": CHAVES}).encode())
    leituras = contar_get_object(aws.cliente("s3"))

    primeira = api.get("/mapa-publico").json()
    segunda = api.get("/mapa-publico").json()
    assert leituras == ["mapa_atual.json"]   # só a primeira foi ao S3
    assert primeira == segunda
    assert primeira["pedido_id"] == PEDIDO and primeira["max_idade_s"] == 60
    assert "publico/mapa_atual.png" in primeira["mapa_png_url"]
    # 4B.2: links dos GeoJSON e números do cartão da tela 1.
    assert "municipios_contagem.geojson" in primeira["municipios_geojson_url"]
    assert "focos.geojson" in primeira["focos_geojson_url"]
    assert primeira["total_focos"] == 30 and primeira["municipios_com_focos"] == 2


def test_mapa_publico_le_de_novo_quando_o_cache_vence(nuvem, monkeypatch):
    monkeypatch.setenv("CACHE_MAPA_PUBLICO_S", "0")
    nuvem["s3"].put_object(Bucket=BUCKET, Key="publico/mapa_atual.json", Body=json.dumps(
        {"versao": 1, "pedido_id": PEDIDO, "data_inicio": "a", "data_fim": "b", "concluido_em": "c",
         "chaves": CHAVES}).encode())
    with TestClient(app) as api:
        leituras = contar_get_object(aws.cliente("s3"))
        api.get("/mapa-publico")
        api.get("/mapa-publico")
    assert len(leituras) == 2


def test_mapa_publico_antigo_sem_geojson_devolve_campos_nulos(api, nuvem):
    nuvem["s3"].put_object(Bucket=BUCKET, Key="publico/mapa_atual.json", Body=json.dumps(
        {"versao": 1, "pedido_id": PEDIDO, "data_inicio": "a", "data_fim": "b", "concluido_em": "c",
         "chaves": CHAVES_ANTIGAS}).encode())
    corpo = api.get("/mapa-publico").json()
    assert corpo["municipios_geojson_url"] is None and corpo["focos_geojson_url"] is None
    assert corpo["total_focos"] is None
