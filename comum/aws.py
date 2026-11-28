"""Clientes boto3 com prazo e tentativas (contrato C-8).

Todo acesso à AWS no projeto passa por aqui, para que nenhuma chamada fique
sem timeout. As credenciais NÃO são passadas no código: o boto3 as encontra
sozinho (papel LabRole na EC2, ~/.aws/credentials no computador da equipe).

Uso:
    from comum.aws import cliente, recurso, cliente_sqs_recebimento
    s3 = cliente("s3")
    tabela = recurso("dynamodb").Table(config.tabela_pedidos)
    sqs = cliente_sqs_recebimento()   # só para ReceiveMessage com long polling

Um cliente por processo: os clientes são criados na primeira chamada (nunca
na importação do módulo) e guardados para o mesmo processo reutilizar. Se o
processo for duplicado (fork), o filho percebe que o PID mudou e cria os seus.
"""

import os
import threading

import boto3
from botocore.config import Config as ConfigBotocore

from comum import config as modulo_config

# ReceiveMessage espera até 20 s (long polling). A leitura precisa ser maior
# que isso, senão o botocore desiste antes de a fila responder (C-8).
TIMEOUT_LEITURA_RECEBIMENTO_S = 25

_clientes = {}  # (tipo, serviço, timeout de leitura) -> cliente ou recurso
_sessao = None
_pid_dono = None
# Threads (heartbeat, renovação de visibilidade) podem pedir um cliente ao
# mesmo tempo; a sessão do boto3 não é segura para isso, então usamos uma trava.
_trava = threading.Lock()


def config_botocore(cfg, timeout_leitura_s=None):
    """Monta o botocore Config com os prazos e tentativas da configuração."""
    if timeout_leitura_s is None:
        timeout_leitura_s = cfg.timeout_leitura_s
    return ConfigBotocore(
        region_name=cfg.regiao,
        connect_timeout=cfg.timeout_conexao_s,
        read_timeout=timeout_leitura_s,
        # Modo standard: espera exponencial com variação aleatória entre as
        # tentativas. total_max_attempts conta TODAS as chamadas, incluindo a
        # primeira: MAX_TENTATIVAS=4 dá no máximo 4 chamadas. (O max_attempts
        # do botocore contaria só as novas tentativas, ou seja, 5 chamadas.)
        # Ver docs/decisoes.md (D-0.6).
        retries={"mode": "standard", "total_max_attempts": cfg.max_tentativas},
    )


def _obter(tipo, nome_servico, timeout_leitura_s=None):
    global _sessao, _pid_dono
    with _trava:
        if _pid_dono != os.getpid():
            # Primeira chamada neste processo (ou processo filho de um fork).
            _clientes.clear()
            _sessao = boto3.session.Session()
            _pid_dono = os.getpid()

        chave = (tipo, nome_servico, timeout_leitura_s)
        if chave not in _clientes:
            cfg = modulo_config.carregar()
            botocore_cfg = config_botocore(cfg, timeout_leitura_s)
            if nome_servico == "s3":
                # Links pré-assinados com assinatura v4 (a v2 é recusada em buckets novos).
                botocore_cfg = botocore_cfg.merge(ConfigBotocore(signature_version="s3v4"))
            if tipo == "cliente":
                _clientes[chave] = _sessao.client(nome_servico, config=botocore_cfg)
            else:
                _clientes[chave] = _sessao.resource(nome_servico, config=botocore_cfg)
        return _clientes[chave]


def cliente(nome_servico):
    """Cliente boto3 (ex.: "s3", "sqs", "dynamodb") com prazos de C-8."""
    return _obter("cliente", nome_servico)


def recurso(nome_servico):
    """Recurso boto3 (ex.: recurso("dynamodb").Table(...)) com prazos de C-8."""
    return _obter("recurso", nome_servico)


def cliente_sqs_recebimento():
    """Cliente SQS só para ReceiveMessage: leitura de 25 s por causa do long polling."""
    return _obter("cliente", "sqs", TIMEOUT_LEITURA_RECEBIMENTO_S)


def limpar_clientes():
    """Esquece os clientes criados. Usado nos testes."""
    global _pid_dono
    with _trava:
        _clientes.clear()
        _pid_dono = None
