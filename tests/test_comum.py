"""Testes da Fase 0: configuração, prazos dos clientes boto3 e pedido_id_de.

Nenhum teste chama a AWS: criar um cliente boto3 não faz requisição.
"""

import pytest

from comum import aws, config, ids


# ---------- configuração ----------

def test_config_sem_variaveis_usa_padroes_locais():
    cfg = config.carregar({})
    assert cfg.ambiente == "local"
    assert cfg.regiao == "us-east-1"
    assert cfg.tabela_pedidos == "pedidos"
    assert cfg.anos_disponiveis == tuple(range(2003, 2026))
    assert cfg.visibilidade_s == 30
    assert cfg.renovacao_s == 10
    assert cfg.timeout_conexao_s == 2
    assert cfg.timeout_leitura_s == 5
    assert cfg.max_tentativas == 4
    assert cfg.camada_densidade is True  # D-2.7
    assert cfg.az == "local"
    assert cfg.instancia_id.startswith("local-")
    assert cfg.num_processos >= 1


def test_config_com_variaveis():
    cfg = config.carregar({
        "AWS_REGION": "us-east-1",
        "TABELA_PEDIDOS": "queimadas-pedidos",
        "ANOS_DISPONIVEIS": "2023, 2024",
        "NUM_PROCESSOS": "2",
        "CAMADA_DENSIDADE": "0",
        "TIMEOUT_LEITURA_S": "7.5",
    })
    assert cfg.tabela_pedidos == "queimadas-pedidos"
    assert cfg.anos_disponiveis == (2023, 2024)
    assert cfg.num_processos == 2
    assert cfg.camada_densidade is False
    assert cfg.timeout_leitura_s == 7.5


def test_config_e_imutavel():
    cfg = config.carregar({})
    with pytest.raises(Exception):
        cfg.regiao = "sa-east-1"


def test_config_na_aws_sem_obrigatorias_da_erro_claro():
    with pytest.raises(config.ErroDeConfiguracao) as erro:
        config.carregar({"AMBIENTE": "aws", "TABELA_PEDIDOS": "x"})
    mensagem = str(erro.value)
    assert "FILA_TAREFAS_URL" in mensagem
    assert "TABELA_PEDIDOS" not in mensagem  # essa foi definida


def test_config_na_aws_com_todas_as_obrigatorias():
    env = {nome: "valor" for nome in config.OBRIGATORIAS_NA_AWS}
    env["AMBIENTE"] = "aws"
    cfg = config.carregar(env)
    assert cfg.ambiente == "aws"
    assert cfg.bucket_processamento == "valor"


def test_config_numero_invalido_da_erro_claro():
    with pytest.raises(config.ErroDeConfiguracao, match="MAX_TENTATIVAS"):
        config.carregar({"MAX_TENTATIVAS": "quatro"})


def test_config_ambiente_invalido():
    with pytest.raises(config.ErroDeConfiguracao, match="AMBIENTE"):
        config.carregar({"AMBIENTE": "producao"})


# ---------- clientes boto3 (CA-0.2) ----------

@pytest.fixture
def ambiente_limpo(monkeypatch):
    """Remove variáveis do terminal do integrante que mudariam os prazos."""
    for nome in ["AMBIENTE", "AWS_REGION", "TIMEOUT_CONEXAO_S", "TIMEOUT_LEITURA_S",
                 "MAX_TENTATIVAS"]:
        monkeypatch.delenv(nome, raising=False)
    aws.limpar_clientes()
    yield
    aws.limpar_clientes()


def test_config_botocore_segue_rf_0_4():
    botocore_cfg = aws.config_botocore(config.carregar({}))
    assert botocore_cfg.connect_timeout == 2
    assert botocore_cfg.read_timeout == 5
    assert botocore_cfg.retries == {"mode": "standard", "total_max_attempts": 4}
    assert botocore_cfg.region_name == "us-east-1"


def test_cliente_aplica_prazos_e_modo_standard(ambiente_limpo):
    s3 = aws.cliente("s3")
    cfg = s3._client_config
    assert cfg.connect_timeout == 2
    assert cfg.read_timeout == 5
    # MAX_TENTATIVAS=4 -> no máximo 4 chamadas, contando a primeira (D-0.6).
    assert cfg.retries == {"mode": "standard", "total_max_attempts": 4}
    assert s3.meta.region_name == "us-east-1"


def test_recurso_aplica_prazos_e_modo_standard(ambiente_limpo):
    dynamodb = aws.recurso("dynamodb")
    cfg = dynamodb.meta.client._client_config
    assert cfg.connect_timeout == 2
    assert cfg.read_timeout == 5
    # MAX_TENTATIVAS=4 -> no máximo 4 chamadas, contando a primeira (D-0.6).
    assert cfg.retries == {"mode": "standard", "total_max_attempts": 4}


def test_cliente_de_recebimento_le_por_25_s(ambiente_limpo):
    sqs = aws.cliente_sqs_recebimento()
    assert sqs._client_config.read_timeout == 25
    assert sqs._client_config.connect_timeout == 2
    # O cliente SQS comum continua com 5 s.
    assert aws.cliente("sqs")._client_config.read_timeout == 5


def test_prazos_vem_da_configuracao(ambiente_limpo, monkeypatch):
    monkeypatch.setenv("TIMEOUT_CONEXAO_S", "3")
    monkeypatch.setenv("MAX_TENTATIVAS", "6")
    cfg = aws.cliente("sqs")._client_config
    assert cfg.connect_timeout == 3
    assert cfg.retries == {"mode": "standard", "total_max_attempts": 6}


def test_mesmo_cliente_no_mesmo_processo(ambiente_limpo):
    assert aws.cliente("s3") is aws.cliente("s3")
    assert aws.cliente("s3") is not aws.cliente("sqs")


def test_importar_nao_cria_cliente():
    import importlib
    modulo = importlib.reload(aws)
    assert modulo._clientes == {}
    assert modulo._sessao is None


# ---------- pedido_id_de (CA-0.3) ----------

def test_pedido_id_e_deterministico():
    assert ids.pedido_id_de("abc") == ids.pedido_id_de("abc")


def test_pedido_id_muda_com_a_chave():
    assert ids.pedido_id_de("abc") != ids.pedido_id_de("abd")


def test_pedido_id_valor_fixo():
    # Garante que ninguém mudou NAMESPACE_PEDIDOS sem perceber: o valor
    # esperado foi calculado uma vez e fica escrito aqui.
    assert ids.pedido_id_de("abc") == "b4510681-a0fd-5656-b025-058df1a99d48"
