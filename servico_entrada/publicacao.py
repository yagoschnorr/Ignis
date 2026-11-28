"""Publicação das tarefas de um pedido na fila `tarefas` (C-4) e lista dos municípios.

Uma tarefa por município: 144 mensagens, enviadas com SendMessageBatch em
lotes de 10 (15 chamadas: 14 de 10 e 1 de 4). O SQS pode aceitar parte de um
lote e recusar o resto (campo `Failed` da resposta): as recusadas são
reenviadas, até 4 tentativas por lote (C-8).

Publicar de novo a mesma tarefa é seguro: o consumidor (Fase 4) é idempotente.
"""

import json
import re
import time

from botocore.exceptions import ClientError

CHAVE_MALHA = "dados/malha/municipios_pa.geojson"   # C-5
TOTAL_MUNICIPIOS = 144
TAMANHO_LOTE = 10          # máximo do SendMessageBatch
MAX_TENTATIVAS_LOTE = 4    # C-8: 4 envios no total para cada entrada recusada
ESPERAS_REENVIO_S = (0.2, 0.4, 0.8)   # espera antes da 2ª, 3ª e 4ª tentativa


class ErroDePublicacao(Exception):
    """Alguma tarefa não entrou na fila depois de todas as tentativas."""


def ler_codigos_da_malha(s3, bucket):
    """Lê a malha do S3 e devolve os 144 códigos IBGE em ordem (RF-3.6).

    A API chama isto uma vez, ao iniciar. Se a malha não existir ou não tiver
    exatamente 144 códigos de 7 dígitos do Pará, a API não sobe.
    """
    try:
        resposta = s3.get_object(Bucket=bucket, Key=CHAVE_MALHA)
    except ClientError as erro:
        raise RuntimeError(
            f"Não consegui ler s3://{bucket}/{CHAVE_MALHA} "
            f"({erro.response['Error']['Code']}). Rode 'make enviar-dados' antes de subir a API."
        ) from erro
    malha = json.loads(resposta["Body"].read())
    codigos = sorted({feicao["properties"]["cod_ibge"] for feicao in malha["features"]})

    if len(codigos) != TOTAL_MUNICIPIOS:
        raise RuntimeError(f"A malha tem {len(codigos)} códigos; o esperado é {TOTAL_MUNICIPIOS}.")
    invalidos = [codigo for codigo in codigos if not re.fullmatch(r"15\d{5}", str(codigo))]
    if invalidos:
        raise RuntimeError(f"Códigos IBGE fora do formato 15xxxxx: {invalidos[:5]}")
    return codigos


def corpo_da_tarefa(pedido, cod_ibge):
    """Mensagem `processar_municipio` (C-4) em JSON."""
    return json.dumps({
        "versao": 1,
        "tipo": "processar_municipio",
        "pedido_id": pedido["pedido_id"],
        "cod_ibge": cod_ibge,
        "data_inicio": pedido["data_inicio"],
        "data_fim": pedido["data_fim"],
        "satelite": pedido["satelite"],
    }, ensure_ascii=False)


def publicar_tarefas(sqs, fila_url, pedido, codigos, dormir=time.sleep):
    """Envia uma tarefa por código. Devolve quantas chamadas SendMessageBatch fez.

    `dormir` existe para os testes não esperarem de verdade.
    """
    # Id de cada entrada = cod_ibge (C-4): único dentro do lote e fácil de
    # reconhecer na lista de recusadas.
    entradas = [{"Id": codigo, "MessageBody": corpo_da_tarefa(pedido, codigo)} for codigo in codigos]
    chamadas = 0

    for inicio in range(0, len(entradas), TAMANHO_LOTE):
        pendentes = entradas[inicio:inicio + TAMANHO_LOTE]
        for tentativa in range(1, MAX_TENTATIVAS_LOTE + 1):
            resposta = sqs.send_message_batch(QueueUrl=fila_url, Entries=pendentes)
            chamadas += 1
            recusadas = resposta.get("Failed", [])
            if not recusadas:
                break

            # SenderFault=True: o problema é a própria mensagem (ex.: grande
            # demais). Repetir não adianta, então paramos já.
            culpa_nossa = [r for r in recusadas if r.get("SenderFault")]
            if culpa_nossa:
                raise ErroDePublicacao(f"SQS recusou mensagens com erro do remetente: {culpa_nossa}")

            if tentativa == MAX_TENTATIVAS_LOTE:
                ids = [r["Id"] for r in recusadas]
                raise ErroDePublicacao(f"{len(ids)} tarefas não entraram na fila: {ids}")

            # Reenvia só as recusadas, depois de uma espera crescente.
            ids_recusados = {r["Id"] for r in recusadas}
            pendentes = [e for e in pendentes if e["Id"] in ids_recusados]
            dormir(ESPERAS_REENVIO_S[tentativa - 1])

    return chamadas
