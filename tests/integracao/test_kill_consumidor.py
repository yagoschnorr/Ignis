"""Teste de integração (CA-4.7): kill -9 num trabalhador no meio da tarefa.

RODA CONTRA A AWS DE VERDADE (stack de dados no Learner Lab). Fica fora do
"make test"; para rodar, com o lab ligado e a fila `tarefas` vazia:

    make teste-integracao

O que o teste faz:
1. Publica UMA tarefa de São Félix do Xingu (2020–2024, a mais demorada) com
   um pedido_id de teste.
2. Sobe o trabalhador A (1 processo) e espera ele começar a tarefa.
3. kill -9 em A inteiro (supervisor e consumidor), simulando a queda da instância.
4. Sobe o trabalhador B. A mensagem só reaparece quando o visibility timeout
   vence (até 30 s depois da última renovação de A), e então B a termina.
5. Confere: o resultado foi gravado por B, com ApproximateReceiveCount ≥ 2;
   a fila ficou vazia e a DLQ também.
6. Apaga o item e o PNG de teste.

O evento municipio_concluido do pedido de teste fica na fila `eventos`. O
consumidor de eventos o descarta, porque o pedido não existe na tabela da entrada.
"""

import json
import os
import queue
import signal
import subprocess
import sys
import threading
import time
import uuid

import pytest

from comum import aws, config
from comum.dynamo import de_dynamo, para_dynamo

pytestmark = pytest.mark.aws

COD_IBGE = "1507300"            # São Félix do Xingu: a tarefa mais longa (D-2.7)
PERIODO = ("2020-01-01", "2024-12-31")
PRAZO_INICIO_S = 180            # baixar os dados do S3 e carregar pode levar um tempo
PRAZO_TERMINO_S = 30 + 180      # visibility timeout + a tarefa inteira de novo no B


class Trabalhador:
    """Um `python -m servico_processamento.main` em segundo plano, com o log lido por uma thread."""

    def __init__(self, nome):
        ambiente = {**os.environ, "INSTANCIA_ID": f"local-teste-kill-{nome}", "NUM_PROCESSOS": "1",
                    "PYTHONUNBUFFERED": "1"}
        # start_new_session: o supervisor e o consumidor ficam num grupo de
        # processos só deles, e o kill do grupo derruba os dois de uma vez.
        self.processo = subprocess.Popen([sys.executable, "-m", "servico_processamento.main"],
                                         env=ambiente, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                         text=True, start_new_session=True)
        self.linhas = queue.Queue()
        threading.Thread(target=self._ler, daemon=True).start()

    def _ler(self):
        for linha in self.processo.stdout:
            self.linhas.put(linha)

    def esperar(self, condicao, prazo_s):
        """Espera uma linha de log JSON que satisfaça `condicao`. Devolve o dicionário."""
        limite = time.monotonic() + prazo_s
        while time.monotonic() < limite:
            try:
                linha = self.linhas.get(timeout=1)
            except queue.Empty:
                continue
            print("   ", linha.rstrip()[:200])
            try:
                registro = json.loads(linha)
            except ValueError:
                continue
            if condicao(registro):
                return registro
        pytest.fail(f"o log esperado não apareceu em {prazo_s} s")

    def sinal(self, numero):
        if self.processo.poll() is None:
            os.killpg(self.processo.pid, numero)
        self.processo.wait(timeout=90)


def mensagens(sqs, url):
    atributos = sqs.get_queue_attributes(QueueUrl=url, AttributeNames=[
        "ApproximateNumberOfMessages", "ApproximateNumberOfMessagesNotVisible"])["Attributes"]
    return int(atributos["ApproximateNumberOfMessages"]) + int(atributos["ApproximateNumberOfMessagesNotVisible"])


def test_kill_9_no_meio_da_tarefa_outro_trabalhador_termina():
    cfg = config.carregar()
    if not (cfg.fila_tarefas_url and cfg.tabela_resultados and cfg.bucket_processamento):
        pytest.skip("carregue o .env.local (make teste-integracao faz isso)")
    sqs, dynamodb, s3 = aws.cliente("sqs"), aws.cliente("dynamodb"), aws.cliente("s3")
    url_dlq = cfg.fila_tarefas_url + "-dlq"
    if mensagens(sqs, cfg.fila_tarefas_url):
        pytest.skip("a fila tarefas não está vazia; espere os trabalhadores terminarem ou esvazie a fila")
    dlq_antes = mensagens(sqs, url_dlq)

    pedido_id = str(uuid.uuid4())
    chave = para_dynamo({"pedido_id": pedido_id, "cod_ibge": COD_IBGE})
    sqs.send_message(QueueUrl=cfg.fila_tarefas_url, MessageBody=json.dumps({
        "versao": 1, "tipo": "processar_municipio", "pedido_id": pedido_id, "cod_ibge": COD_IBGE,
        "data_inicio": PERIODO[0], "data_fim": PERIODO[1], "satelite": "referencia"}))
    print(f"\nTarefa de teste: pedido_id={pedido_id} cod_ibge={COD_IBGE}")

    a = Trabalhador("a")
    b = None
    try:
        # A recebeu a tarefa e está calculando (etapa 1 concluída, etapa 2 em andamento).
        a.esperar(lambda r: r.get("evento") == "tarefa" and r.get("pedido_id") == pedido_id
                  and r.get("etapa") == 1, PRAZO_INICIO_S)
        time.sleep(2)
        print("kill -9 no trabalhador A (supervisor e consumidor)")
        a.sinal(signal.SIGKILL)
        morte = time.monotonic()
        assert dynamodb.get_item(TableName=cfg.tabela_resultados, Key=chave,
                                 ConsistentRead=True).get("Item") is None

        b = Trabalhador("b")
        concluiu = b.esperar(lambda r: r.get("evento") == "tarefa" and r.get("pedido_id") == pedido_id
                             and r.get("etapa") == 5, PRAZO_TERMINO_S)
        espera = time.monotonic() - morte
        print(f"B terminou {espera:.0f} s depois do kill (receive_count={concluiu['receive_count']})")

        item = de_dynamo(dynamodb.get_item(TableName=cfg.tabela_resultados, Key=chave,
                                           ConsistentRead=True)["Item"])
        assert item["instancia_id"] == "local-teste-kill-b"
        assert item["receive_count"] >= 2           # a mensagem foi entregue de novo
        # Antes de reaparecer, a mensagem fica invisível pelo que sobrou dos 30 s
        # depois da última renovação de A (feita no máximo 10 s antes do kill).
        assert espera >= cfg.visibilidade_s - cfg.renovacao_s
        assert mensagens(sqs, cfg.fila_tarefas_url) == 0
        assert mensagens(sqs, url_dlq) == dlq_antes
    finally:
        a.sinal(signal.SIGKILL)
        if b is not None:
            b.sinal(signal.SIGTERM)   # desligamento normal: termina e grava o heartbeat final
        dynamodb.delete_item(TableName=cfg.tabela_resultados, Key=chave)
        s3.delete_object(Bucket=cfg.bucket_processamento,
                         Key=f"resultados/{pedido_id}/municipios/{COD_IBGE}.png")
        aws.limpar_clientes()
