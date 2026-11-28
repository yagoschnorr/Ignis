"""Testes da Fase 4: consumidor da fila `tarefas`, consolidação, dados do S3 e heartbeat.

Tudo com o moto (DynamoDB, SQS e S3 na memória) e uma malha sintética de 144
quadrados, para o teste não depender dos dados reais nem da AWS.
"""

import csv
import gzip
import io
import json
import queue
import time

import boto3
import geopandas as gpd
import pandas as pd
import pytest
from botocore.exceptions import EndpointConnectionError
from moto import mock_aws
from shapely.geometry import box

from comum import aws, config
from comum.dynamo import de_dynamo, para_dynamo
from servico_entrada import consumidor_eventos
from servico_processamento import consolidacao, consumidor, dados_s3, geojson, heartbeat

REGIAO = "us-east-1"
BUCKET = "queimadas-processamento-teste"
# Malha sintética: grade 12 × 12 de quadrados de 0,1°; códigos 1500000 a 1500143.
CODIGOS = [f"15{numero:05d}" for numero in range(144)]
PEDIDO = "11111111-2222-5333-8444-555555555555"


def malha_sintetica():
    quadrados = [box(-55 + 0.1 * (i % 12), -5 + 0.1 * (i // 12),
                     -55 + 0.1 * (i % 12) + 0.1, -5 + 0.1 * (i // 12) + 0.1) for i in range(144)]
    return gpd.GeoDataFrame({"cod_ibge": CODIGOS, "nome": [f"Município {c}" for c in CODIGOS]},
                            geometry=quadrados, crs=4326)


def focos_parquet(pontos):
    """pontos = [(lon, lat, data_local), ...] -> bytes de um Parquet no esquema C-10 (parcial)."""
    tabela = pd.DataFrame({
        "foco_id": [f"f{i}" for i in range(len(pontos))],
        "lat": [p[1] for p in pontos],
        "lon": [p[0] for p in pontos],
        "data_local": pd.to_datetime([p[2] for p in pontos]),
        "bioma": ["Amazônia"] * len(pontos),
    })
    saida = io.BytesIO()
    tabela.to_parquet(saida, index=False)
    return saida.getvalue()


# Centro do primeiro quadrado (1500000) e do segundo (1500001).
FOCOS_2024 = [(-54.95, -4.95, "2024-03-10 14:00"), (-54.95, -4.95, "2024-07-01 15:00"),
              (-54.85, -4.95, "2024-07-02 15:00")]
# Arquivo de 2025 com um foco que, no horário de Belém, ainda é 31/12/2024.
FOCOS_2025 = [(-54.95, -4.95, "2024-12-31 22:30")]


@pytest.fixture
def nuvem(monkeypatch, tmp_path):
    with mock_aws():
        aws.limpar_clientes()
        dynamodb = boto3.client("dynamodb", region_name=REGIAO)
        dynamodb.create_table(
            TableName="queimadas-resultados", BillingMode="PAY_PER_REQUEST",
            KeySchema=[{"AttributeName": "pedido_id", "KeyType": "HASH"},
                       {"AttributeName": "cod_ibge", "KeyType": "RANGE"}],
            AttributeDefinitions=[{"AttributeName": "pedido_id", "AttributeType": "S"},
                                  {"AttributeName": "cod_ibge", "AttributeType": "S"}])
        dynamodb.create_table(
            TableName="queimadas-trabalhadores", BillingMode="PAY_PER_REQUEST",
            KeySchema=[{"AttributeName": "instancia_id", "KeyType": "HASH"}],
            AttributeDefinitions=[{"AttributeName": "instancia_id", "AttributeType": "S"}])
        dynamodb.create_table(
            TableName="queimadas-pedidos", BillingMode="PAY_PER_REQUEST",
            KeySchema=[{"AttributeName": "pedido_id", "KeyType": "HASH"}],
            AttributeDefinitions=[{"AttributeName": "pedido_id", "AttributeType": "S"}])

        sqs = boto3.client("sqs", region_name=REGIAO)
        dlq_url = sqs.create_queue(QueueName="queimadas-tarefas-dlq")["QueueUrl"]
        dlq_arn = sqs.get_queue_attributes(QueueUrl=dlq_url, AttributeNames=["QueueArn"])["Attributes"]["QueueArn"]
        tarefas_url = sqs.create_queue(QueueName="queimadas-tarefas", Attributes={
            "VisibilityTimeout": "30",
            "RedrivePolicy": json.dumps({"deadLetterTargetArn": dlq_arn, "maxReceiveCount": "5"}),
        })["QueueUrl"]
        eventos_url = sqs.create_queue(QueueName="queimadas-eventos")["QueueUrl"]

        s3 = boto3.client("s3", region_name=REGIAO)
        s3.create_bucket(Bucket=BUCKET)
        s3.put_object(Bucket=BUCKET, Key=dados_s3.CHAVE_MALHA, Body=malha_sintetica().to_json().encode())
        s3.put_object(Bucket=BUCKET, Key="dados/focos/focos_pa_2024.parquet", Body=focos_parquet(FOCOS_2024))
        s3.put_object(Bucket=BUCKET, Key="dados/focos/focos_pa_2025.parquet", Body=focos_parquet(FOCOS_2025))

        for nome, valor in {
            "AWS_REGION": REGIAO,
            "TABELA_PEDIDOS": "queimadas-pedidos",
            "TABELA_RESULTADOS": "queimadas-resultados",
            "TABELA_TRABALHADORES": "queimadas-trabalhadores",
            "FILA_TAREFAS_URL": tarefas_url,
            "FILA_EVENTOS_URL": eventos_url,
            "BUCKET_PROCESSAMENTO": BUCKET,
            "INSTANCIA_ID": "local-teste-a",
            "AZ": "local",
            "DPI_MAPA": "20",            # PNG pequeno: o teste fica rápido
            "CAMADA_DENSIDADE": "0",
        }.items():
            monkeypatch.setenv(nome, valor)
        monkeypatch.setattr(dados_s3, "PASTA_CACHE", str(tmp_path / "cache"))

        yield {"dynamodb": dynamodb, "sqs": sqs, "s3": s3, "tarefas": tarefas_url,
               "eventos": eventos_url, "dlq": dlq_url}
        aws.limpar_clientes()


@pytest.fixture
def ctx(nuvem):
    return consumidor.criar_contexto()


@pytest.fixture
def contador_de_calculos(monkeypatch):
    """Conta quantas vezes processar_municipio foi chamado (deve ser 1 por município)."""
    chamadas = []
    original = consumidor.processar_municipio

    def contando(*args, **kwargs):
        chamadas.append(args[0])
        return original(*args, **kwargs)

    monkeypatch.setattr(consumidor, "processar_municipio", contando)
    return chamadas


def tarefa(cod="1500000", inicio="2024-01-01", fim="2024-12-31", pedido=PEDIDO):
    return {"versao": 1, "tipo": "processar_municipio", "pedido_id": pedido, "cod_ibge": cod,
            "data_inicio": inicio, "data_fim": fim, "satelite": "referencia"}


def enviar_e_receber(nuvem, corpo, visibilidade=None):
    """Põe a tarefa na fila e recebe de volta (com ApproximateReceiveCount), como o consumidor faz."""
    nuvem["sqs"].send_message(QueueUrl=nuvem["tarefas"], MessageBody=json.dumps(corpo))
    return receber(nuvem, visibilidade)


def receber(nuvem, visibilidade=None):
    argumentos = {"QueueUrl": nuvem["tarefas"], "MaxNumberOfMessages": 1,
                  "AttributeNames": ["ApproximateReceiveCount"]}
    if visibilidade is not None:
        argumentos["VisibilityTimeout"] = visibilidade
    mensagens = nuvem["sqs"].receive_message(**argumentos).get("Messages", [])
    return mensagens[0] if mensagens else None


def eventos_publicados(nuvem):
    corpos = []
    while True:
        mensagens = nuvem["sqs"].receive_message(QueueUrl=nuvem["eventos"], MaxNumberOfMessages=10,
                                                 VisibilityTimeout=0).get("Messages", [])
        if not mensagens:
            return corpos
        for mensagem in mensagens:
            corpos.append(json.loads(mensagem["Body"]))
            nuvem["sqs"].delete_message(QueueUrl=nuvem["eventos"], ReceiptHandle=mensagem["ReceiptHandle"])


def mensagens_na_fila(nuvem, fila="tarefas"):
    atributos = nuvem["sqs"].get_queue_attributes(
        QueueUrl=nuvem[fila],
        AttributeNames=["ApproximateNumberOfMessages", "ApproximateNumberOfMessagesNotVisible"])["Attributes"]
    return int(atributos["ApproximateNumberOfMessages"]) + int(atributos["ApproximateNumberOfMessagesNotVisible"])


def resultados_do_pedido(nuvem, pedido=PEDIDO):
    itens = nuvem["dynamodb"].query(TableName="queimadas-resultados",
                                    KeyConditionExpression="pedido_id = :p",
                                    ExpressionAttributeValues=para_dynamo({":p": pedido}))["Items"]
    return [de_dynamo(item) for item in itens]


# ------------------------------------------------------ dados do S3

def test_dados_baixa_uma_vez_e_reusa_pelo_etag(nuvem, tmp_path):
    pasta = str(tmp_path / "outra")
    _, baixou = dados_s3.baixar_com_cache(nuvem["s3"], BUCKET, dados_s3.CHAVE_MALHA, pasta)
    assert baixou is True
    _, baixou = dados_s3.baixar_com_cache(nuvem["s3"], BUCKET, dados_s3.CHAVE_MALHA, pasta)
    assert baixou is False   # mesmo ETag: reaproveita
    nuvem["s3"].put_object(Bucket=BUCKET, Key=dados_s3.CHAVE_MALHA, Body=b"{}")
    _, baixou = dados_s3.baixar_com_cache(nuvem["s3"], BUCKET, dados_s3.CHAVE_MALHA, pasta)
    assert baixou is True    # mudou no S3: baixa de novo


def test_focos_do_periodo_inclui_o_ano_seguinte(ctx):
    assert ctx.dados.anos() == [2024, 2025]
    focos = ctx.dados.focos_do_periodo("2024-12-01", "2024-12-31")
    assert len(focos) == len(FOCOS_2024) + len(FOCOS_2025)
    with pytest.raises(ValueError, match="2023"):
        ctx.dados.focos_do_periodo("2023-01-01", "2024-12-31")


def test_foco_de_31_12_em_belem_que_esta_no_arquivo_do_ano_seguinte_conta(nuvem, ctx):
    mensagem = enviar_e_receber(nuvem, tarefa("1500000", "2024-12-31", "2024-12-31"))
    assert consumidor.tratar_mensagem(ctx, mensagem) is True
    assert int(resultados_do_pedido(nuvem)[0]["total_focos"]) == 1


# ------------------------------------------------ as 5 etapas (RF-4.3)

def test_tarefa_completa_grava_resultado_png_evento_e_apaga(nuvem, ctx):
    mensagem = enviar_e_receber(nuvem, tarefa("1500000"))
    assert consumidor.tratar_mensagem(ctx, mensagem) is True

    [item] = resultados_do_pedido(nuvem)
    # 2 focos do arquivo de 2024 + 1 do arquivo de 2025 que ainda é 31/12/2024 em Belém.
    assert item["total_focos"] == 3
    assert item["focos_por_mes"]["2024-03"] == 1 and item["focos_por_mes"]["2024-07"] == 1
    assert item["focos_por_mes"]["2024-12"] == 1
    assert len(item["focos_por_mes"]) == 12
    assert item["png_chave"] == f"resultados/{PEDIDO}/municipios/1500000.png"
    assert item["instancia_id"] == "local-teste-a" and item["az"] == "local"
    assert item["receive_count"] == 1
    png = nuvem["s3"].get_object(Bucket=BUCKET, Key=item["png_chave"])["Body"].read()
    assert png.startswith(b"\x89PNG")

    [evento] = eventos_publicados(nuvem)
    assert evento == {"versao": 1, "tipo": "municipio_concluido", "pedido_id": PEDIDO,
                      "cod_ibge": "1500000", "nome": "Município 1500000", "total_focos": 3,
                      "instancia_id": "local-teste-a", "az": "local",
                      "concluido_em": item["processado_em"]}
    assert mensagens_na_fila(nuvem) == 0   # etapa 5: apagada


def test_mensagem_entregue_duas_vezes_nao_duplica(nuvem, ctx, contador_de_calculos):
    """CA-4.5: o SQS Standard pode entregar a mesma tarefa duas vezes."""
    for _ in range(2):
        mensagem = enviar_e_receber(nuvem, tarefa("1500000"))
        assert consumidor.tratar_mensagem(ctx, mensagem) is True

    itens = resultados_do_pedido(nuvem)
    assert len(itens) == 1
    assert contador_de_calculos == ["1500000"]   # a 2ª entrega pulou o cálculo (etapa 1)
    eventos = eventos_publicados(nuvem)
    assert len(eventos) == 2 and eventos[0] == eventos[1]   # mesmo conteúdo: o do item gravado


class FalhaUmaVez:
    """Repassa tudo ao cliente real, mas a primeira chamada de `metodo` falha com erro de rede."""

    def __init__(self, real, metodo):
        self.real, self.metodo, self.falhou = real, metodo, False

    def __getattr__(self, nome):
        if nome == self.metodo and not self.falhou:
            def falhar(**_):
                self.falhou = True
                raise EndpointConnectionError(endpoint_url="https://simulado")
            return falhar
        return getattr(self.real, nome)


@pytest.mark.parametrize("cliente, metodo, etapa", [
    ("dynamodb", "get_item", 1),
    ("s3", "put_object", 2),
    ("dynamodb", "put_item", 3),
    ("sqs", "send_message", 4),
    ("sqs", "delete_message", 5),
])
def test_falha_em_cada_etapa_deixa_a_mensagem_e_a_repeticao_completa(
        nuvem, ctx, contador_de_calculos, cliente, metodo, etapa):
    """RF-4.3: erro antes de apagar deixa a mensagem; a nova tentativa termina sem duplicar."""
    setattr(ctx, cliente, FalhaUmaVez(getattr(ctx, cliente), metodo))
    mensagem = enviar_e_receber(nuvem, tarefa("1500000"), visibilidade=0)
    assert consumidor.tratar_mensagem(ctx, mensagem) is False
    assert mensagens_na_fila(nuvem) == 1          # não foi apagada
    assert len(resultados_do_pedido(nuvem)) == (1 if etapa >= 4 else 0)

    # Depois do visibility timeout (aqui 0 s), a mensagem volta e é tratada de novo.
    mensagem = receber(nuvem)
    assert mensagem["Attributes"]["ApproximateReceiveCount"] == "2"
    assert consumidor.tratar_mensagem(ctx, mensagem) is True
    assert mensagens_na_fila(nuvem) == 0
    assert len(resultados_do_pedido(nuvem)) == 1
    # Só recalcula se a falha foi antes de o item existir (etapas 1 a 3).
    assert len(contador_de_calculos) == (2 if etapa in (2, 3) else 1)
    totais = {e["total_focos"] for e in eventos_publicados(nuvem)}
    assert totais == {3}


def test_condicao_falhou_no_putitem_usa_o_item_do_outro_consumidor(nuvem, ctx, monkeypatch):
    """Etapa 3: outro consumidor gravou entre a etapa 1 e a 3. Vale o item dele."""
    outro = {"pedido_id": PEDIDO, "cod_ibge": "1500000", "nome": "Município 1500000",
             "total_focos": 2, "focos_por_mes": {}, "focos_por_bioma": {},
             "png_chave": "x", "instancia_id": "local-teste-b", "az": "local", "pid": 1,
             "receive_count": 1, "duracao_ms": 1, "processado_em": "2026-01-01T00:00:00.000Z"}
    nuvem["dynamodb"].put_item(TableName="queimadas-resultados", Item=para_dynamo(outro))
    leituras = []
    real = consumidor.ler_resultado

    def primeira_nao_ve(*argumentos):
        # A 1ª leitura (etapa 1) "não vê" o item, como se o outro gravasse logo depois.
        leituras.append(1)
        return None if len(leituras) == 1 else real(*argumentos)

    monkeypatch.setattr(consumidor, "ler_resultado", primeira_nao_ve)

    mensagem = enviar_e_receber(nuvem, tarefa("1500000"))
    assert consumidor.tratar_mensagem(ctx, mensagem) is True
    [evento] = eventos_publicados(nuvem)
    assert evento["instancia_id"] == "local-teste-b"
    assert evento["concluido_em"] == "2026-01-01T00:00:00.000Z"


# ------------------------------------------------ falha da tarefa (RF-4.4)

def test_tarefa_que_sempre_falha_avisa_no_5o_recebimento_e_vai_para_a_dlq(nuvem, ctx):
    """CA-4.8: município inexistente. Com o consumidor de eventos, o pedido vai a FALHOU."""
    nuvem["dynamodb"].put_item(TableName="queimadas-pedidos", Item=para_dynamo(
        {"pedido_id": PEDIDO, "status": "PROCESSANDO", "data_inicio": "2024-01-01",
         "data_fim": "2024-12-31", "satelite": "referencia"}))
    nuvem["sqs"].send_message(QueueUrl=nuvem["tarefas"], MessageBody=json.dumps(tarefa("1599999")))

    for recebimento in range(1, 6):
        mensagem = receber(nuvem, visibilidade=0)
        assert int(mensagem["Attributes"]["ApproximateReceiveCount"]) == recebimento
        assert consumidor.tratar_mensagem(ctx, mensagem) is False
        eventos = eventos_publicados(nuvem)
        if recebimento < 5:
            assert eventos == []          # antes do 5º, só registra o erro
        else:
            [falha] = eventos
            assert falha["tipo"] == "municipio_falhou"
            assert falha["tentativas"] == 5 and "não está na malha" in falha["erro"]

    # 6º recebimento: o SQS move a mensagem para a DLQ em vez de entregá-la.
    assert receber(nuvem) is None
    assert mensagens_na_fila(nuvem, "dlq") == 1

    # A entrada trata o evento: pedido em FALHOU, com o erro.
    nuvem["sqs"].send_message(QueueUrl=nuvem["eventos"], MessageBody=json.dumps(falha))
    evento = nuvem["sqs"].receive_message(QueueUrl=nuvem["eventos"])["Messages"][0]
    cfg = config.carregar()
    consumidor_eventos.tratar_mensagem(nuvem["dynamodb"], nuvem["sqs"], cfg, evento)
    pedido = de_dynamo(nuvem["dynamodb"].get_item(TableName="queimadas-pedidos",
                                                  Key=para_dynamo({"pedido_id": PEDIDO}))["Item"])
    assert pedido["status"] == "FALHOU"
    assert pedido["erro"]["codigo"] == "municipio_falhou" and pedido["erro"]["cod_ibge"] == "1599999"


def test_mensagem_desconhecida_nao_e_apagada(nuvem, ctx):
    mensagem = enviar_e_receber(nuvem, {"versao": 2, "tipo": "processar_municipio"})
    assert consumidor.tratar_mensagem(ctx, mensagem) is False
    assert mensagens_na_fila(nuvem) == 1


# ------------------------------------------------------- consolidação

def gravar_resultados(nuvem, quantos):
    for indice, cod in enumerate(CODIGOS[:quantos]):
        nuvem["dynamodb"].put_item(TableName="queimadas-resultados", Item=para_dynamo({
            "pedido_id": PEDIDO, "cod_ibge": cod, "nome": f"Município {cod}",
            "total_focos": indice % 7, "focos_por_mes": {"2024-01": indice % 7},
            "png_chave": f"resultados/{PEDIDO}/municipios/{cod}.png"}))


def tarefa_consolidar():
    return {"versao": 1, "tipo": "consolidar", "pedido_id": PEDIDO, "data_inicio": "2024-01-01",
            "data_fim": "2024-12-31", "satelite": "referencia"}


def test_consolidacao_com_143_itens_nao_apaga_e_avisa_no_5o_recebimento(nuvem, ctx):
    gravar_resultados(nuvem, 143)
    nuvem["sqs"].send_message(QueueUrl=nuvem["tarefas"], MessageBody=json.dumps(tarefa_consolidar()))
    for recebimento in range(1, 6):
        assert consumidor.tratar_mensagem(ctx, receber(nuvem, visibilidade=0)) is False
    [falha] = eventos_publicados(nuvem)
    assert falha == {"versao": 1, "tipo": "consolidacao_falhou", "pedido_id": PEDIDO,
                     "erro": "ResultadosIncompletos: faltam 1 resultados"}
    s3_chaves = nuvem["s3"].list_objects_v2(Bucket=BUCKET, Prefix="resultados/").get("KeyCount", 0)
    assert s3_chaves == 0


def test_consolidacao_com_144_grava_resumo_csv_mapa_e_publico(nuvem, ctx):
    """CA-4.3 e CA-4.4: a soma do CSV é o total do pedido."""
    gravar_resultados(nuvem, 144)
    mensagem = enviar_e_receber(nuvem, tarefa_consolidar())
    assert consumidor.tratar_mensagem(ctx, mensagem) is True
    assert mensagens_na_fila(nuvem) == 0

    ler = lambda chave: nuvem["s3"].get_object(Bucket=BUCKET, Key=chave)["Body"].read()   # noqa: E731
    resumo = json.loads(ler(f"resultados/{PEDIDO}/resumo.json"))
    linhas = list(csv.DictReader(io.StringIO(ler(f"resultados/{PEDIDO}/resumo.csv").decode())))
    esperado = sum(i % 7 for i in range(144))

    assert resumo["total_focos"] == esperado
    assert sum(int(linha["total_focos"]) for linha in linhas) == esperado
    assert len(resumo["municipios"]) == 144 and len(linhas) == 144
    totais = [m["total_focos"] for m in resumo["municipios"]]
    assert totais == sorted(totais, reverse=True)
    assert resumo["municipios_com_focos"] == sum(1 for i in range(144) if i % 7)
    assert ler(f"resultados/{PEDIDO}/mapa_para.png").startswith(b"\x89PNG")
    assert ler("publico/mapa_atual.png") == ler(f"resultados/{PEDIDO}/mapa_para.png")
    publico = json.loads(ler("publico/mapa_atual.json"))
    assert publico["pedido_id"] == PEDIDO and publico["chaves"]["resumo_json"].endswith("resumo.json")

    assert publico["total_focos"] == esperado and publico["municipios_com_focos"] == resumo["municipios_com_focos"]

    [evento] = eventos_publicados(nuvem)
    assert evento["tipo"] == "pedido_consolidado"
    assert evento["total_focos"] == esperado
    assert set(evento["chaves"]) == {"resumo_json", "resumo_csv", "mapa_para",
                                     "municipios_geojson", "focos_geojson"}


def ler_geojson(nuvem, chave):
    """Lê um GeoJSON gravado com gzip, conferindo os cabeçalhos que o navegador usa."""
    objeto = nuvem["s3"].get_object(Bucket=BUCKET, Key=chave)
    assert objeto["ContentType"] == "application/geo+json"
    assert objeto["ContentEncoding"] == "gzip"
    return json.loads(gzip.decompress(objeto["Body"].read()))


def test_consolidacao_grava_os_geojson_do_mapa(nuvem, ctx):
    """RF-4B2.2: municipios_contagem.geojson e focos.geojson em chaves fixas."""
    gravar_resultados(nuvem, 144)
    assert consumidor.tratar_mensagem(ctx, enviar_e_receber(nuvem, tarefa_consolidar())) is True

    municipios = ler_geojson(nuvem, f"resultados/{PEDIDO}/municipios_contagem.geojson")
    assert len(municipios["features"]) == 144
    primeiro = municipios["features"][0]["properties"]
    assert set(primeiro) == {"cod_ibge", "nome", "total_focos"}
    totais = {f["properties"]["cod_ibge"]: f["properties"]["total_focos"] for f in municipios["features"]}
    assert totais == {cod: indice % 7 for indice, cod in enumerate(CODIGOS)}

    focos = ler_geojson(nuvem, f"resultados/{PEDIDO}/focos.geojson")
    # 3 focos em 1500000 (um deles vem do arquivo de 2025, D-4.3) e 1 em 1500001.
    por_municipio = {}
    for feicao in focos["features"]:
        cod = feicao["properties"]["cod_ibge"]
        por_municipio[cod] = por_municipio.get(cod, 0) + 1
    assert por_municipio == {"1500000": 3, "1500001": 1}
    exemplo = focos["features"][0]
    assert exemplo["geometry"]["type"] == "Point"
    assert len(str(exemplo["geometry"]["coordinates"][0]).split(".")[1]) <= 4   # 4 casas (C-5)
    assert set(exemplo["properties"]) == {"data_local", "cod_ibge"}


def test_focos_do_pedido_batem_com_a_contagem_por_municipio(ctx):
    """O focos.geojson usa a mesma regra da contagem: totais iguais aos de processar_municipio."""
    focos, codigos = consolidacao.focos_do_pedido(ctx, tarefa_consolidar())
    for cod in ("1500000", "1500001", "1500002"):
        esperado = consumidor.processar_municipio(cod, "2024-01-01", "2024-12-31",
                                                  ctx.dados.focos_do_periodo("2024-01-01", "2024-12-31"),
                                                  ctx.dados.malha, dpi=20)["total_focos"]
        assert int((codigos == cod).sum()) == esperado


def test_atribuir_municipios_na_divisa_fica_com_o_menor_codigo():
    """RF-2.2 no GeoJSON: ponto na divisa entre 1500000 e 1500001 vai para 1500000; fora do Pará, NaN."""
    malha = malha_sintetica()
    focos = pd.DataFrame({"lon": [-54.9, -54.85, -60.0], "lat": [-4.95, -4.95, -4.95]})
    codigos = geojson.atribuir_municipios(focos, malha)
    assert codigos.iloc[0] == "1500000"        # na divisa (lon -54,9)
    assert codigos.iloc[1] == "1500001"
    assert pd.isna(codigos.iloc[2])


def test_malha_simplificada_tem_144_municipios_validos_e_menos_pontos():
    malha = malha_sintetica()
    simplificada = geojson.simplificar_malha(malha, tolerancia=0.01)
    assert len(simplificada) == 144 and simplificada.geometry.is_valid.all()
    dicionario = geojson.malha_geojson(simplificada)
    assert [f["properties"]["cod_ibge"] for f in dicionario["features"]] == sorted(CODIGOS)


def test_consolidar_duas_vezes_regrava_os_mesmos_objetos(nuvem, ctx):
    gravar_resultados(nuvem, 144)
    for _ in range(2):
        assert consumidor.tratar_mensagem(ctx, enviar_e_receber(nuvem, tarefa_consolidar())) is True
    chaves = [o["Key"] for o in nuvem["s3"].list_objects_v2(Bucket=BUCKET, Prefix="resultados/")["Contents"]]
    assert sorted(chaves) == sorted(f"resultados/{PEDIDO}/{nome}"
                                    for nome in ("resumo.json", "resumo.csv", "mapa_para.png",
                                                 "municipios_contagem.geojson", "focos.geojson"))


# ------------------------------------------------------------ heartbeat

def test_heartbeat_grava_tarefas_em_andamento_e_zera_ao_parar(nuvem, monkeypatch):
    monkeypatch.setenv("HEARTBEAT_S", "1")
    cfg = config.carregar()
    avisos = queue.Queue()
    avisos.put({"pid": 4242, "pedido_id": PEDIDO, "cod_ibge": "1500000", "desde": "agora"})
    parar = heartbeat.iniciar(cfg, avisos, lambda: {4242, 4343})

    def item():
        resposta = nuvem["dynamodb"].get_item(TableName="queimadas-trabalhadores",
                                              Key=para_dynamo({"instancia_id": "local-teste-a"}))
        return de_dynamo(resposta["Item"]) if "Item" in resposta else None

    limite = time.monotonic() + 5
    while item() is None and time.monotonic() < limite:
        time.sleep(0.05)
    registro = item()
    assert registro["processos"] == 2 and registro["az"] == "local"
    assert registro["tarefas_em_andamento"][0]["cod_ibge"] == "1500000"
    assert registro["expira_em"] > time.time()   # TTL no futuro (agora + 60 s)

    parar()
    assert item()["processos"] == 0 and item()["tarefas_em_andamento"] == []
