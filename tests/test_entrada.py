"""Testes da Fase 3: API de pedidos, publicação das tarefas, envio ao S3 e cliente CLI.

Os testes da API usam o moto, que simula DynamoDB, SQS e S3 na memória:
nenhum teste chama a AWS de verdade. O moto também troca as credenciais por
valores falsos enquanto o teste roda.

Limite conhecido: o moto não simula a diferença entre leitura forte e eventual
do DynamoDB. Por isso o CA-3.8 confere o PARÂMETRO ConsistentRead enviado.
"""

import json
import threading
from datetime import datetime, timedelta, timezone

import boto3
import httpx
import pytest
from fastapi.testclient import TestClient
from moto import mock_aws

from cliente import queimadas_cli
from comum import aws, config, ids
from comum.tempo import instante_utc
from ingestao import enviar_para_s3
from servico_entrada import pedidos, publicacao
from servico_entrada.app import app

REGIAO = "us-east-1"
TABELA = "queimadas-pedidos"
BUCKET = "queimadas-processamento-teste"
# 144 códigos falsos no formato do Pará (15xxxxx).
CODIGOS = [f"15{numero:05d}" for numero in range(144)]
CORPO_2024 = {"data_inicio": "2024-01-01", "data_fim": "2024-12-31"}


def malha_falsa(codigos):
    return {
        "type": "FeatureCollection",
        "features": [{"type": "Feature", "properties": {"cod_ibge": c, "nome": f"Município {c}"},
                      "geometry": None} for c in codigos],
    }


@pytest.fixture
def recursos(monkeypatch):
    """Tabela, fila e bucket falsos (moto) e as variáveis de ambiente da API."""
    with mock_aws():
        aws.limpar_clientes()
        dynamodb = boto3.client("dynamodb", region_name=REGIAO)
        dynamodb.create_table(
            TableName=TABELA,
            KeySchema=[{"AttributeName": "pedido_id", "KeyType": "HASH"}],
            AttributeDefinitions=[{"AttributeName": "pedido_id", "AttributeType": "S"}],
            BillingMode="PAY_PER_REQUEST",
        )
        sqs = boto3.client("sqs", region_name=REGIAO)
        fila_url = sqs.create_queue(QueueName="queimadas-tarefas")["QueueUrl"]
        s3 = boto3.client("s3", region_name=REGIAO)
        s3.create_bucket(Bucket=BUCKET)
        s3.put_object(Bucket=BUCKET, Key=publicacao.CHAVE_MALHA,
                      Body=json.dumps(malha_falsa(CODIGOS)).encode())

        monkeypatch.setenv("AWS_REGION", REGIAO)
        monkeypatch.setenv("TABELA_PEDIDOS", TABELA)
        monkeypatch.setenv("FILA_TAREFAS_URL", fila_url)
        monkeypatch.setenv("BUCKET_PROCESSAMENTO", BUCKET)
        monkeypatch.delenv("ANOS_DISPONIVEIS", raising=False)   # padrão: 2003 a 2025
        yield {"dynamodb": dynamodb, "sqs": sqs, "fila_url": fila_url, "s3": s3}
        aws.limpar_clientes()


@pytest.fixture
def api(recursos):
    with TestClient(app) as cliente_http:   # o "with" roda a inicialização da API
        yield cliente_http


def mensagens_na_fila(recursos):
    atributos = recursos["sqs"].get_queue_attributes(
        QueueUrl=recursos["fila_url"], AttributeNames=["ApproximateNumberOfMessages"])
    return int(atributos["Attributes"]["ApproximateNumberOfMessages"])


def itens_na_tabela(recursos):
    return recursos["dynamodb"].scan(TableName=TABELA)["Items"]


def contar_chamadas(cliente_boto, operacao):
    """Lista que ganha os parâmetros (como passados no Python) de cada chamada `operacao`."""
    chamadas = []
    servico = cliente_boto.meta.service_model.endpoint_prefix
    cliente_boto.meta.events.register(f"provide-client-params.{servico}.{operacao}",
                                      lambda params, **_: chamadas.append(params))
    return chamadas


def post(api, corpo=CORPO_2024, chave="chave-teste-1"):
    cabecalhos = {"Idempotency-Key": chave} if chave is not None else {}
    return api.post("/relatorios", json=corpo, headers=cabecalhos)


# ----------------------------------------------------- POST /relatorios

def test_post_cria_1_pedido_e_144_tarefas_em_15_chamadas(api, recursos):
    """CA-3.5"""
    chamadas = contar_chamadas(aws.cliente("sqs"), "SendMessageBatch")
    resposta = post(api)

    assert resposta.status_code == 202
    pedido = resposta.json()
    assert pedido["pedido_id"] == ids.pedido_id_de("chave-teste-1")
    assert resposta.headers["Location"] == f"/relatorios/{pedido['pedido_id']}"
    assert pedido["status"] == "RECEBIDO"
    assert pedido["satelite"] == "referencia"
    assert pedido["progresso"] == {"concluidos": 0, "total": 144}

    assert len(itens_na_tabela(recursos)) == 1
    assert mensagens_na_fila(recursos) == 144
    assert len(chamadas) == 15
    assert [len(c["Entries"]) for c in chamadas] == [10] * 14 + [4]
    # Id de cada entrada = cod_ibge (C-4).
    assert [e["Id"] for c in chamadas for e in c["Entries"]] == CODIGOS

    item = pedidos.ler_pedido(recursos["dynamodb"], TABELA, pedido["pedido_id"])
    assert item["tarefas_publicadas"] is True
    assert item["corpo_hash"] == pedidos.hash_do_corpo({**CORPO_2024, "satelite": "referencia"})


def test_mensagem_da_tarefa_segue_c4(api, recursos):
    post(api)
    mensagem = recursos["sqs"].receive_message(QueueUrl=recursos["fila_url"])["Messages"][0]
    corpo = json.loads(mensagem["Body"])
    assert set(corpo) == {"versao", "tipo", "pedido_id", "cod_ibge", "data_inicio", "data_fim", "satelite"}
    assert corpo["versao"] == 1
    assert corpo["tipo"] == "processar_municipio"
    assert corpo["cod_ibge"] in CODIGOS
    assert corpo["data_inicio"] == "2024-01-01" and corpo["data_fim"] == "2024-12-31"


def test_post_repetido_3_vezes_com_a_mesma_chave(api, recursos):
    """CA-3.6: mesmo pedido_id nas 3 respostas, 1 item e 144 mensagens."""
    respostas = [post(api) for _ in range(3)]
    assert [r.status_code for r in respostas] == [202, 200, 200]
    assert len({r.json()["pedido_id"] for r in respostas}) == 1
    assert len(itens_na_tabela(recursos)) == 1
    assert mensagens_na_fila(recursos) == 144


def test_corrida_de_duas_threads_com_a_mesma_chave(recursos):
    """RF-3.5: só a vencedora do PutItem condicional publica."""
    cfg = config.carregar()
    periodo = pedidos.validar_corpo(CORPO_2024, cfg.anos_disponiveis)
    largada = threading.Barrier(2)   # as duas threads começam juntas
    resultados = []

    def disputar():
        largada.wait()
        resultados.append(pedidos.criar_ou_obter(
            aws.cliente("dynamodb"), aws.cliente("sqs"), cfg, CODIGOS, "chave-corrida", periodo))

    threads = [threading.Thread(target=disputar) for _ in range(2)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    assert sorted(criado for _, criado in resultados) == [False, True]
    assert len({pedido["pedido_id"] for pedido, _ in resultados}) == 1
    assert len(itens_na_tabela(recursos)) == 1
    assert mensagens_na_fila(recursos) == 144


def test_mesma_chave_com_corpo_diferente_da_409(api):
    """CA-3.9"""
    assert post(api).status_code == 202
    resposta = post(api, corpo={"data_inicio": "2024-01-01", "data_fim": "2024-06-30"})
    assert resposta.status_code == 409
    assert resposta.json()["codigo"] == "chave_reutilizada"


@pytest.mark.parametrize("chave, codigo", [
    (None, "chave_ausente"),
    ("", "chave_ausente"),
    ("tem espaco", "chave_invalida"),
    ("barra/no-meio", "chave_invalida"),
    ("x" * 129, "chave_invalida"),
])
def test_chave_ausente_ou_invalida_da_400(api, recursos, chave, codigo):
    """CA-3.9"""
    resposta = post(api, chave=chave)
    assert resposta.status_code == 400
    assert resposta.json()["codigo"] == codigo
    assert itens_na_tabela(recursos) == []


@pytest.mark.parametrize("corpo", [
    {"data_inicio": "2026-01-01", "data_fim": "2026-12-31"},   # depois dos anos carregados
    {"data_inicio": "2002-12-01", "data_fim": "2003-01-31"},   # começa antes de 2003
    {"data_inicio": "2024-12-31", "data_fim": "2024-01-01"},   # início depois do fim
    {"data_inicio": "2024-02-30", "data_fim": "2024-03-01"},   # data que não existe
    {"data_inicio": "20240101", "data_fim": "2024-12-31"},     # fora do formato AAAA-MM-DD
    {"data_fim": "2024-12-31"},                                # falta data_inicio
])
def test_periodo_invalido_da_422(api, recursos, corpo):
    """CA-3.9: período fora dos anos carregados (ANOS_DISPONIVEIS) ou inválido."""
    resposta = post(api, corpo=corpo)
    assert resposta.status_code == 422
    assert resposta.json()["codigo"] == "periodo_invalido"
    assert mensagens_na_fila(recursos) == 0


def test_periodo_respeita_anos_disponiveis(recursos, monkeypatch):
    monkeypatch.setenv("ANOS_DISPONIVEIS", "2024")
    with TestClient(app) as api:
        assert post(api, corpo={"data_inicio": "2023-12-01", "data_fim": "2024-01-31"}).status_code == 422
        assert post(api).status_code == 202


def test_satelite_diferente_de_referencia_da_422(api):
    resposta = post(api, corpo={**CORPO_2024, "satelite": "AQUA_M-T"})
    assert resposta.status_code == 422
    assert resposta.json()["codigo"] == "satelite_invalido"


def test_erros_sempre_no_formato_codigo_detalhe(api):
    """C-6: inclusive os erros que a FastAPI geraria sozinha."""
    respostas = {
        "corpo_invalido": api.post("/relatorios", content=b"isto nao e json",
                                   headers={"Idempotency-Key": "k", "Content-Type": "application/json"}),
        "parametro_invalido": api.get("/relatorios?limite=0"),
        # Fora da API, um caminho desconhecido devolve o index.html do front (C-6.9);
        # dentro dela, continua 404 em JSON.
        "rota_nao_encontrada": api.get("/relatorios/a/b/c"),
        "metodo_nao_permitido": api.delete("/relatorios"),
        "pedido_nao_encontrado": api.get(f"/relatorios/{ids.pedido_id_de('nunca-usada')}"),
    }
    for codigo, resposta in respostas.items():
        assert set(resposta.json()) == {"codigo", "detalhe"}, codigo
        assert resposta.json()["codigo"] == codigo
    assert respostas["corpo_invalido"].status_code == 422
    assert respostas["pedido_nao_encontrado"].status_code == 404


def test_sqs_indisponivel_da_503(api, recursos):
    recursos["sqs"].delete_queue(QueueUrl=recursos["fila_url"])
    resposta = post(api)
    assert resposta.status_code == 503
    assert resposta.json()["codigo"] == "dependencia_indisponivel"
    # O pedido ficou gravado com tarefas_publicadas falso: a repetição depois
    # de 30 s publica de novo (CA-3.10).
    item = pedidos.ler_pedido(recursos["dynamodb"], TABELA, ids.pedido_id_de("chave-teste-1"))
    assert item["tarefas_publicadas"] is False


# ------------------------------------- reenvio de publicação interrompida

def gravar_pedido_interrompido(recursos, chave, idade_s):
    """Simula um pedido cuja publicação parou no meio, criado há `idade_s` segundos."""
    criado = datetime.now(timezone.utc) - timedelta(seconds=idade_s)
    periodo = {**CORPO_2024, "satelite": "referencia"}
    item = {
        "pedido_id": ids.pedido_id_de(chave), "idempotency_key": chave,
        "corpo_hash": pedidos.hash_do_corpo(periodo), **periodo,
        "status": "RECEBIDO", "criado_em": instante_utc(criado), "atualizado_em": instante_utc(criado),
        "tarefas_publicadas": False, "zonas": {},
    }
    recursos["dynamodb"].put_item(TableName=TABELA, Item=pedidos.para_dynamo(item))


def test_post_repetido_republica_tarefas_de_pedido_interrompido_ha_mais_de_30s(api, recursos):
    """CA-3.10"""
    gravar_pedido_interrompido(recursos, "chave-velha", idade_s=31)
    resposta = post(api, chave="chave-velha")
    assert resposta.status_code == 200
    assert mensagens_na_fila(recursos) == 144
    item = pedidos.ler_pedido(recursos["dynamodb"], TABELA, ids.pedido_id_de("chave-velha"))
    assert item["tarefas_publicadas"] is True


def test_post_repetido_nao_republica_antes_de_30s(api, recursos):
    """Com menos de 30 s, a requisição original ainda pode estar publicando."""
    gravar_pedido_interrompido(recursos, "chave-nova", idade_s=5)
    assert post(api, chave="chave-nova").status_code == 200
    assert mensagens_na_fila(recursos) == 0


# ------------------------------------------------ lote parcialmente falho

class SqsQueRecusa:
    """Repassa as chamadas ao SQS do moto, mas recusa as 2 últimas entradas do
    lote `lote_alvo` nas primeiras `vezes` chamadas que as contêm, como o SQS
    real pode fazer (campo Failed da resposta)."""

    def __init__(self, sqs_real, lote_alvo=0, vezes=1):
        self.sqs_real = sqs_real
        self.ids_recusados = set(CODIGOS[lote_alvo * 10 + 8: lote_alvo * 10 + 10])
        self.vezes = vezes
        self.chamadas = []

    def send_message_batch(self, QueueUrl, Entries):
        self.chamadas.append([e["Id"] for e in Entries])
        recusadas = [e for e in Entries if e["Id"] in self.ids_recusados]
        if not recusadas or self.vezes == 0:
            return self.sqs_real.send_message_batch(QueueUrl=QueueUrl, Entries=Entries)
        self.vezes -= 1
        aceitas = [e for e in Entries if e["Id"] not in self.ids_recusados]
        if aceitas:
            self.sqs_real.send_message_batch(QueueUrl=QueueUrl, Entries=aceitas)
        return {"Successful": [{"Id": e["Id"]} for e in aceitas],
                "Failed": [{"Id": e["Id"], "SenderFault": False, "Code": "InternalError"}
                           for e in recusadas]}


def pedido_de_teste():
    return {"pedido_id": ids.pedido_id_de("lote"), "data_inicio": "2024-01-01",
            "data_fim": "2024-12-31", "satelite": "referencia"}


def test_lote_com_2_entradas_recusadas_e_reenviado(recursos):
    """CA-3.7: as 2 recusadas voltam sozinhas e o total chega a 144."""
    sqs = SqsQueRecusa(recursos["sqs"], lote_alvo=3, vezes=1)
    esperas = []
    chamadas = publicacao.publicar_tarefas(sqs, recursos["fila_url"], pedido_de_teste(),
                                           CODIGOS, dormir=esperas.append)

    assert chamadas == 16                       # 15 + 1 reenvio
    assert sqs.chamadas[4] == CODIGOS[38:40]   # o reenvio leva só as 2 recusadas
    assert esperas == [publicacao.ESPERAS_REENVIO_S[0]]
    assert mensagens_na_fila(recursos) == 144


def test_lote_que_sempre_falha_para_depois_de_4_tentativas(recursos):
    sqs = SqsQueRecusa(recursos["sqs"], lote_alvo=0, vezes=99)
    with pytest.raises(publicacao.ErroDePublicacao):
        publicacao.publicar_tarefas(sqs, recursos["fila_url"], pedido_de_teste(),
                                    CODIGOS, dormir=lambda _: None)
    assert len(sqs.chamadas) == publicacao.MAX_TENTATIVAS_LOTE


# ------------------------------------------- leituras e inicialização

def test_get_relatorio_usa_leitura_forte(api):
    """CA-3.8: o GetItem vai com ConsistentRead=True."""
    pedido_id = post(api).json()["pedido_id"]
    leituras = contar_chamadas(aws.cliente("dynamodb"), "GetItem")

    resposta = api.get(f"/relatorios/{pedido_id}")
    assert resposta.status_code == 200
    assert resposta.json()["leitura"] == "forte"
    assert resposta.json()["pedido_id"] == pedido_id
    assert len(leituras) == 1 and leituras[0]["ConsistentRead"] is True


def test_id_fora_do_formato_da_404_sem_chamar_o_dynamodb(api):
    leituras = contar_chamadas(aws.cliente("dynamodb"), "GetItem")
    assert api.get("/relatorios/abc").status_code == 404
    assert leituras == []


def test_historico_usa_leitura_eventual_e_ordena_do_mais_novo(api):
    for numero in range(3):
        post(api, chave=f"historico-{numero}")
    varreduras = contar_chamadas(aws.cliente("dynamodb"), "Scan")

    resposta = api.get("/relatorios?limite=2")
    assert resposta.status_code == 200
    corpo = resposta.json()
    assert corpo["leitura"] == "eventual"
    assert [i["pedido_id"] for i in corpo["itens"]] == [ids.pedido_id_de("historico-2"),
                                                       ids.pedido_id_de("historico-1")]
    assert set(corpo["itens"][0]) == {"pedido_id", "status", "data_inicio", "data_fim",
                                      "criado_em", "duracao_s"}
    assert varreduras[0]["ConsistentRead"] is False


def test_saude_nao_chama_a_aws(api):
    chamadas = []
    for nome in ("dynamodb", "sqs", "s3"):
        aws.cliente(nome).meta.events.register("before-call", lambda **_: chamadas.append(1))
    resposta = api.get("/saude")
    assert resposta.status_code == 200
    assert resposta.json()["status"] == "ok"
    assert set(resposta.json()) == {"status", "instancia_id", "az"}
    assert chamadas == []


def test_api_nao_sobe_se_a_malha_nao_tiver_144_codigos(recursos):
    """RF-3.6"""
    recursos["s3"].put_object(Bucket=BUCKET, Key=publicacao.CHAVE_MALHA,
                              Body=json.dumps(malha_falsa(CODIGOS[:143])).encode())
    with pytest.raises(RuntimeError, match="143"):
        with TestClient(app):
            pass


def test_api_nao_sobe_sem_a_malha_no_s3(recursos):
    recursos["s3"].delete_object(Bucket=BUCKET, Key=publicacao.CHAVE_MALHA)
    with pytest.raises(RuntimeError, match="enviar-dados"):
        with TestClient(app):
            pass


def test_api_nao_sobe_sem_a_fila(recursos, monkeypatch):
    monkeypatch.setenv("FILA_TAREFAS_URL", "")
    with pytest.raises(config.ErroDeConfiguracao, match="FILA_TAREFAS_URL"):
        with TestClient(app):
            pass


# ----------------------------------------------------- envio para o S3

def test_enviar_para_s3_nao_reenvia_arquivo_igual(recursos, tmp_path):
    """RF-3.3: compara MD5 local com ETag; segunda rodada não envia nada."""
    processados = tmp_path / "processados"
    processados.mkdir()
    (processados / "focos_pa_2024.parquet").write_bytes(b"parquet falso")
    (processados / "municipios_pa.geojson").write_text("{}")
    manifesto = tmp_path / "manifesto.json"
    manifesto.write_text("{}")

    pares = enviar_para_s3.arquivos_para_enviar(str(processados), str(manifesto))
    assert [chave for _, chave in pares] == ["dados/focos/focos_pa_2024.parquet",
                                            "dados/malha/municipios_pa.geojson",
                                            "dados/manifesto.json"]
    assert enviar_para_s3.enviar(recursos["s3"], BUCKET, pares) == (3, 0)
    assert enviar_para_s3.enviar(recursos["s3"], BUCKET, pares) == (0, 3)

    (processados / "focos_pa_2024.parquet").write_bytes(b"parquet mudou")
    assert enviar_para_s3.enviar(recursos["s3"], BUCKET, pares) == (1, 2)


# --------------------------------------------------------- cliente CLI

def cliente_falso(respostas):
    """httpx.Client cujas respostas saem da lista `respostas` (status ou exceção).
    Devolve (cliente, lista dos pedidos recebidos)."""
    recebidos = []
    fila = list(respostas)

    def tratar(request):
        recebidos.append(request)
        proxima = fila.pop(0)
        if isinstance(proxima, Exception):
            raise proxima
        corpo = {"pedido_id": "p-1", "status": "RECEBIDO"} if proxima < 400 else \
            {"codigo": "x", "detalhe": "y"}
        return httpx.Response(proxima, json=corpo)

    http = httpx.Client(base_url="http://api.teste", transport=httpx.MockTransport(tratar))
    return http, recebidos


def test_cliente_repete_em_503_com_a_mesma_chave_e_espera_crescente():
    http, recebidos = cliente_falso([503, 503, 202])
    esperas = []
    resposta = queimadas_cli.requisitar(http, "POST", "/relatorios", json=CORPO_2024,
                                        headers={"Idempotency-Key": "k-1"},
                                        dormir=esperas.append, sortear=lambda: 0.0)
    assert resposta.status_code == 202
    assert len(recebidos) == 3
    assert {r.headers["Idempotency-Key"] for r in recebidos} == {"k-1"}
    assert esperas == [0.5, 1.0]


def test_cliente_espera_tem_variacao_de_ate_50_porcento():
    http, _ = cliente_falso([503, 202])
    esperas = []
    queimadas_cli.requisitar(http, "GET", "/x", dormir=esperas.append, sortear=lambda: 1.0)
    assert esperas == [0.75]


def test_cliente_repete_em_timeout_e_em_429():
    http, recebidos = cliente_falso([httpx.ReadTimeout("lento"), 429, 202])
    resposta = queimadas_cli.requisitar(http, "GET", "/x", dormir=lambda _: None)
    assert resposta.status_code == 202
    assert len(recebidos) == 3


@pytest.mark.parametrize("status", [400, 404, 409, 422])
def test_cliente_nao_repete_em_4xx(status):
    http, recebidos = cliente_falso([status, 202])
    resposta = queimadas_cli.requisitar(http, "POST", "/relatorios", dormir=lambda _: None)
    assert resposta.status_code == status
    assert len(recebidos) == 1


def test_cliente_desiste_depois_de_4_tentativas():
    http, recebidos = cliente_falso([503] * 4)
    assert queimadas_cli.requisitar(http, "GET", "/x", dormir=lambda _: None).status_code == 503
    assert len(recebidos) == 4

    http, recebidos = cliente_falso([httpx.ConnectError("recusada")] * 4)
    with pytest.raises(httpx.ConnectError):
        queimadas_cli.requisitar(http, "GET", "/x", dormir=lambda _: None)
    assert len(recebidos) == 4


def test_cliente_repetir_3_usa_a_mesma_chave(capsys):
    http, recebidos = cliente_falso([202, 200, 200])
    assert queimadas_cli.enviar(http, "2024-01-01", "2024-12-31", "referencia", repetir=3) == 0
    assert len({r.headers["Idempotency-Key"] for r in recebidos}) == 1
    saida = capsys.readouterr().out
    assert saida.count("pedido_id=p-1") == 3


def test_cliente_prazos_de_c8():
    assert queimadas_cli.PRAZOS.connect == 3.0
    assert queimadas_cli.PRAZOS.read == 10.0
    assert queimadas_cli.TENTATIVAS == 4
