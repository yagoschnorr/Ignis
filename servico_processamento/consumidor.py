"""Processo consumidor da fila `tarefas` (RF-4.2 a RF-4.4).

Cada processo pega UMA mensagem por vez. Para `processar_municipio`, a ordem
é obrigatória (RF-4.3) e é ela que garante "sem perda e sem duplicação":

    1. GetItem forte em resultados. Já existe? Pula para o passo 4.
    2. processar_municipio (Fase 2) e PutObject do PNG na chave fixa.
    3. PutItem condicional (attribute_not_exists). Outro já gravou? Segue.
    4. Envia o evento municipio_concluido com os dados do item GRAVADO.
    5. DeleteMessage.

Se o processo morrer em qualquer ponto antes do passo 5, a mensagem não foi
apagada: ela reaparece na fila depois do visibility timeout (30 s) e outro
consumidor a termina. Refazer os passos é seguro: o passo 1 evita recalcular,
o PNG tem chave fixa e o PutItem é condicional.

Enquanto a tarefa roda, uma thread renova a visibilidade da mensagem a cada
10 s (RENOVACAO_S), para que tarefas longas não reapareçam no meio do cálculo.
"""

import json
import os
import signal
import threading
import time
from contextlib import contextmanager
from dataclasses import dataclass

from botocore.exceptions import BotoCoreError, ClientError

from comum import aws, config, logs
from comum.dynamo import de_dynamo, para_dynamo
from comum.tempo import instante_utc
from servico_processamento import consolidacao, dados_s3
from servico_processamento.processamento import processar_municipio

# Igual ao maxReceiveCount da DLQ (dados.yaml): no 5º recebimento com erro,
# avisamos a entrada; no 6º, o SQS manda a mensagem para a DLQ.
MAX_RECEBIMENTOS = 5
TIPOS_CONHECIDOS = ("processar_municipio", "consolidar")

# Vira True quando o processo recebe SIGTERM. O tratador de sinal só anota:
# mexer no Event do multiprocessing dentro dele pode travar o processo.
_sinal_recebido = False


@dataclass
class Contexto:
    """O que cada consumidor carrega uma vez e usa em todas as tarefas."""
    cfg: object
    s3: object
    dynamodb: object
    sqs: object
    dados: dados_s3.Dados
    pid: int


def criar_contexto():
    cfg = config.carregar()
    s3 = aws.cliente("s3")
    return Contexto(
        cfg=cfg,
        s3=s3,
        dynamodb=aws.cliente("dynamodb"),
        sqs=aws.cliente("sqs"),
        dados=dados_s3.preparar(s3, cfg.bucket_processamento),
        pid=os.getpid(),
    )


def enviar_evento(ctx, evento):
    """Publica um evento (C-4) na fila `eventos`, que o serviço de entrada consome."""
    ctx.sqs.send_message(QueueUrl=ctx.cfg.fila_eventos_url,
                         MessageBody=json.dumps(evento, ensure_ascii=False))


@contextmanager
def renovando_visibilidade(ctx, recibo, campos_log):
    """Enquanto o bloco `with` roda, renova a visibilidade da mensagem a cada RENOVACAO_S."""
    terminou = threading.Event()

    def renovar():
        # wait() devolve True quando a tarefa termina; senão, a cada RENOVACAO_S, renova.
        while not terminou.wait(ctx.cfg.renovacao_s):
            try:
                ctx.sqs.change_message_visibility(
                    QueueUrl=ctx.cfg.fila_tarefas_url, ReceiptHandle=recibo,
                    VisibilityTimeout=ctx.cfg.visibilidade_s)
                logs.registrar("visibilidade_renovada", **campos_log)
            except (BotoCoreError, ClientError) as erro:
                logs.registrar("falha_ao_renovar", nivel="warning", erro=str(erro), **campos_log)

    thread = threading.Thread(target=renovar, daemon=True)
    thread.start()
    try:
        yield
    finally:
        terminou.set()
        thread.join()


# ------------------------------------------------- processar_municipio

def ler_resultado(ctx, pedido_id, cod_ibge):
    """GetItem com leitura FORTE (C-9): vê inclusive o que outro consumidor acabou de gravar."""
    resposta = ctx.dynamodb.get_item(
        TableName=ctx.cfg.tabela_resultados,
        Key=para_dynamo({"pedido_id": pedido_id, "cod_ibge": cod_ibge}),
        ConsistentRead=True,
    )
    item = resposta.get("Item")
    return de_dynamo(item) if item else None


def processar_tarefa(ctx, tarefa, receive_count):
    """Passos 1 a 4 de RF-4.3. Devolve True: a mensagem pode ser apagada (passo 5)."""
    pedido_id, cod_ibge = tarefa["pedido_id"], tarefa["cod_ibge"]
    campos = {"pedido_id": pedido_id, "cod_ibge": cod_ibge, "instancia_id": ctx.cfg.instancia_id,
              "pid": ctx.pid, "receive_count": receive_count}

    # Passo 1: o resultado já existe? (mensagem repetida ou consumidor anterior morreu depois do passo 3)
    item = ler_resultado(ctx, pedido_id, cod_ibge)
    logs.registrar("tarefa", etapa=1, resultado_ja_existia=item is not None, **campos)

    if item is None:
        # Passo 2: calcula e grava o PNG na chave fixa (regravar é seguro, C-5).
        focos = ctx.dados.focos_do_periodo(tarefa["data_inicio"], tarefa["data_fim"])
        resultado = processar_municipio(cod_ibge, tarefa["data_inicio"], tarefa["data_fim"],
                                        focos, ctx.dados.malha, dpi=ctx.cfg.dpi_mapa,
                                        densidade=ctx.cfg.camada_densidade)
        png_chave = f"resultados/{pedido_id}/municipios/{cod_ibge}.png"
        ctx.s3.put_object(Bucket=ctx.cfg.bucket_processamento, Key=png_chave,
                          Body=resultado["png"], ContentType="image/png")
        logs.registrar("tarefa", etapa=2, total_focos=resultado["total_focos"],
                       duracao_ms=resultado["duracao_ms"], **campos)

        # Passo 3: grava o resultado só se ninguém gravou antes.
        item = {
            "pedido_id": pedido_id,
            "cod_ibge": cod_ibge,
            "nome": resultado["nome"],
            "total_focos": resultado["total_focos"],
            "focos_por_mes": resultado["focos_por_mes"],
            "focos_por_bioma": resultado["focos_por_bioma"],
            "png_chave": png_chave,
            "instancia_id": ctx.cfg.instancia_id,
            "az": ctx.cfg.az,
            "pid": ctx.pid,
            "receive_count": receive_count,
            "duracao_ms": resultado["duracao_ms"],
            "processado_em": instante_utc(),
        }
        try:
            ctx.dynamodb.put_item(
                TableName=ctx.cfg.tabela_resultados,
                Item=para_dynamo(item),
                ConditionExpression="attribute_not_exists(pedido_id)",
            )
            logs.registrar("tarefa", etapa=3, gravado=True, **campos)
        except ClientError as erro:
            if erro.response["Error"]["Code"] != "ConditionalCheckFailedException":
                raise
            # Outro consumidor gravou entre o passo 1 e agora: vale o item dele.
            item = ler_resultado(ctx, pedido_id, cod_ibge)
            logs.registrar("tarefa", etapa=3, gravado=False, motivo="ja_gravado_por_outro", **campos)

    # Passo 4: evento com os dados do item gravado (não do cálculo, se ele já existia).
    enviar_evento(ctx, {
        "versao": 1,
        "tipo": "municipio_concluido",
        "pedido_id": pedido_id,
        "cod_ibge": cod_ibge,
        "nome": item["nome"],
        "total_focos": int(item["total_focos"]),
        "instancia_id": item["instancia_id"],
        "az": item["az"],
        "concluido_em": item["processado_em"],
    })
    logs.registrar("tarefa", etapa=4, evento_enviado="municipio_concluido", **campos)
    return True


# ------------------------------------------------------- uma mensagem

def tratar_mensagem(ctx, mensagem, avisos=None):
    """Trata uma mensagem da fila `tarefas`. Apaga só se a tarefa terminou."""
    receive_count = int(mensagem.get("Attributes", {}).get("ApproximateReceiveCount", "1"))
    try:
        tarefa = json.loads(mensagem["Body"])
    except ValueError:
        tarefa = None
    if not isinstance(tarefa, dict) or tarefa.get("versao") != 1 \
            or tarefa.get("tipo") not in TIPOS_CONHECIDOS:
        # C-4: não apaga. Depois de 5 recebimentos, vai para a DLQ e fica como prova.
        logs.registrar("mensagem_desconhecida", nivel="warning", receive_count=receive_count,
                       corpo=mensagem["Body"][:200], pid=ctx.pid)
        return False

    campos = {"pedido_id": tarefa.get("pedido_id"), "cod_ibge": tarefa.get("cod_ibge"),
              "instancia_id": ctx.cfg.instancia_id, "pid": ctx.pid, "receive_count": receive_count}
    if avisos is not None:   # o heartbeat do supervisor mostra o que está em andamento
        avisos.put({"pid": ctx.pid, "pedido_id": tarefa.get("pedido_id"),
                    "cod_ibge": tarefa.get("cod_ibge") or "consolidar", "desde": instante_utc()})
    try:
        with renovando_visibilidade(ctx, mensagem["ReceiptHandle"], campos):
            if tarefa["tipo"] == "processar_municipio":
                terminou = processar_tarefa(ctx, tarefa, receive_count)
            else:
                terminou = consolidacao.consolidar(ctx, tarefa, enviar_evento)
        if terminou:
            # Passo 5: só agora a mensagem sai da fila.
            ctx.sqs.delete_message(QueueUrl=ctx.cfg.fila_tarefas_url,
                                   ReceiptHandle=mensagem["ReceiptHandle"])
            logs.registrar("tarefa", etapa=5, mensagem_apagada=True, **campos)
        return terminou
    except Exception as erro:   # qualquer erro: a mensagem fica e volta depois de 30 s
        texto = f"{type(erro).__name__}: {erro}"
        logs.registrar("tarefa_falhou", nivel="error", erro=texto, **campos)
        if receive_count >= MAX_RECEBIMENTOS:
            avisar_falha(ctx, tarefa, receive_count, texto)
        return False
    finally:
        if avisos is not None:
            avisos.put({"pid": ctx.pid, "fim": True})


def avisar_falha(ctx, tarefa, receive_count, texto):
    """RF-4.4: no último recebimento antes da DLQ, avisa a entrada para o pedido ir a FALHOU."""
    if tarefa["tipo"] == "processar_municipio":
        evento = {"versao": 1, "tipo": "municipio_falhou", "pedido_id": tarefa["pedido_id"],
                  "cod_ibge": tarefa["cod_ibge"], "tentativas": receive_count, "erro": texto[:500],
                  "instancia_id": ctx.cfg.instancia_id, "az": ctx.cfg.az}
    else:
        evento = {"versao": 1, "tipo": "consolidacao_falhou", "pedido_id": tarefa["pedido_id"],
                  "erro": texto[:500]}
    try:
        enviar_evento(ctx, evento)
        logs.registrar("falha_avisada", nivel="error", evento_enviado=evento["tipo"],
                       pedido_id=tarefa["pedido_id"], receive_count=receive_count)
    except (BotoCoreError, ClientError) as erro:
        logs.registrar("falha_ao_avisar", nivel="error", erro=str(erro), pedido_id=tarefa["pedido_id"])


# ------------------------------------------------------- laço principal

def executar(parar, avisos):
    """Ponto de entrada de cada processo criado pelo supervisor (main.py)."""
    # systemd manda SIGTERM para todos os processos do serviço, e o Ctrl+C manda
    # SIGINT para todos os do terminal. O consumidor não morre: só avisa que
    # deve parar e termina a tarefa atual. Quem coordena é o supervisor.
    def anotar_sinal(*_):
        global _sinal_recebido
        _sinal_recebido = True

    signal.signal(signal.SIGTERM, anotar_sinal)
    signal.signal(signal.SIGINT, signal.SIG_IGN)

    def deve_parar():   # pedido do supervisor (Event) ou SIGTERM direto (systemd)
        return _sinal_recebido or parar.is_set()

    ctx = criar_contexto()   # clientes boto3 criados aqui, dentro do processo (RNF-4.1)
    recebimento = aws.cliente_sqs_recebimento()   # leitura de 25 s (long polling de 20 s)
    logs.registrar("consumidor_iniciado", pid=ctx.pid, instancia_id=ctx.cfg.instancia_id)

    while not deve_parar():
        try:
            resposta = recebimento.receive_message(
                QueueUrl=ctx.cfg.fila_tarefas_url,
                MaxNumberOfMessages=1,
                WaitTimeSeconds=20,
                AttributeNames=["ApproximateReceiveCount"],
            )
        except (BotoCoreError, ClientError) as erro:
            logs.registrar("falha_ao_receber", nivel="error", erro=str(erro), pid=ctx.pid)
            time.sleep(5)
            continue

        for mensagem in resposta.get("Messages", []):
            if deve_parar():
                # Chegou durante o desligamento: devolve na hora para outro consumidor.
                ctx.sqs.change_message_visibility(QueueUrl=ctx.cfg.fila_tarefas_url,
                                                  ReceiptHandle=mensagem["ReceiptHandle"],
                                                  VisibilityTimeout=0)
                continue
            tratar_mensagem(ctx, mensagem, avisos)

    logs.registrar("consumidor_parou", pid=ctx.pid)
