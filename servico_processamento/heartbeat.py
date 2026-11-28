"""Heartbeat da instância na tabela `trabalhadores` (RF-4.7, C-3).

Uma thread do supervisor grava, a cada HEARTBEAT_S (10 s), quantos
consumidores estão vivos e o que cada um está processando. Os consumidores
avisam o supervisor por uma fila do multiprocessing ao começar e ao terminar
cada tarefa.

O item tem TTL (`expira_em` = agora + 60 s): se a instância morrer, o DynamoDB
apaga o item sozinho, com atraso. Por isso quem lê considera viva só a
instância com `atualizado_em` nos últimos 30 s (C-3).
"""

import queue
import threading
import time

from botocore.exceptions import BotoCoreError, ClientError

from comum import aws, logs
from comum.dynamo import para_dynamo
from comum.tempo import instante_utc

VALIDADE_S = 60


def gravar(dynamodb, cfg, processos, em_andamento):
    dynamodb.put_item(TableName=cfg.tabela_trabalhadores, Item=para_dynamo({
        "instancia_id": cfg.instancia_id,
        "az": cfg.az,
        "processos": processos,
        "tarefas_em_andamento": list(em_andamento.values()),
        "atualizado_em": instante_utc(),
        "expira_em": int(time.time()) + VALIDADE_S,
    }))


def iniciar(cfg, avisos, pids_vivos):
    """Começa a thread do heartbeat. Devolve uma função que a para (com um último registro)."""
    fim = threading.Event()
    em_andamento = {}   # pid -> {pedido_id, cod_ibge, pid, desde}

    def ler_avisos():
        while True:
            try:
                aviso = avisos.get_nowait()
            except queue.Empty:
                return
            if aviso.get("fim"):
                em_andamento.pop(aviso["pid"], None)
            else:
                em_andamento[aviso["pid"]] = aviso

    def laco():
        dynamodb = aws.cliente("dynamodb")
        while not fim.is_set():
            ler_avisos()
            vivos = pids_vivos()
            for pid in list(em_andamento):   # processo morto não tem tarefa em andamento
                if pid not in vivos:
                    em_andamento.pop(pid)
            try:
                gravar(dynamodb, cfg, len(vivos), em_andamento)
            except (BotoCoreError, ClientError) as erro:
                logs.registrar("falha_no_heartbeat", nivel="warning", erro=str(erro))
            fim.wait(cfg.heartbeat_s)

        # Último registro: a instância está desligando, sem processos nem tarefas.
        try:
            gravar(dynamodb, cfg, 0, {})
        except (BotoCoreError, ClientError) as erro:
            logs.registrar("falha_no_heartbeat", nivel="warning", erro=str(erro))

    thread = threading.Thread(target=laco, name="heartbeat", daemon=True)
    thread.start()

    def parar():
        fim.set()
        thread.join(timeout=15)

    return parar
