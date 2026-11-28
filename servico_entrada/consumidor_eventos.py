"""Consumidor da fila `eventos` (RF-4.8). Processo separado da API, mesmo serviço.

Rodar localmente:
    set -a; source .env.local; set +a
    python -m servico_entrada.consumidor_eventos        (ou: make eventos)

Só este serviço escreve na tabela `pedidos` (C-1). O processamento avisa o que
aconteceu pela fila `eventos`, e cada evento vira um UpdateItem condicional:

- municipio_concluido: ADD do código no conjunto municipios_concluidos,
  status PROCESSANDO e, no mapa `municipios`, a zona e o total daquele
  município (4B.3). Somar ao conjunto um código que já está lá, ou gravar de
  novo o mesmo {az, total_focos}, não muda nada: por isso evento repetido não
  altera o progresso. Depois, num SEGUNDO UpdateItem, guarda em zonas.<az> o
  último município concluído naquela zona, só se o evento for mais novo que o
  guardado (RF-4B3.1): um evento atrasado não apaga o mais recente nem trava o
  progresso, porque o progresso já foi gravado no primeiro UpdateItem.
  Com os 144 códigos: envia a tarefa `consolidar` e SÓ DEPOIS marca
  consolidacao_enviada e CONSOLIDANDO. Se o processo cair entre os dois, o
  evento volta e a tarefa é enviada de novo, o que é seguro (consolidação
  idempotente). Na ordem inversa, o pedido poderia ficar em CONSOLIDANDO sem
  ninguém consolidando.
- pedido_consolidado: CONCLUIDO, com as chaves do resumo e o total.
- municipio_falhou / consolidacao_falhou: FALHOU, com o erro.

Cada mudança de status lista os status de origem permitidos (C-2). Se a
condição falha, o evento é atrasado ou repetido: registra no log e apaga.
"""

import json
import signal
import sys
import threading

from botocore.exceptions import BotoCoreError, ClientError

from comum import aws, config, logs
from comum.dynamo import de_dynamo, para_dynamo
from comum.tempo import instante_utc
from servico_entrada.publicacao import TOTAL_MUNICIPIOS

TIPOS = ("municipio_concluido", "pedido_consolidado", "municipio_falhou", "consolidacao_falhou")


def _atualizar(dynamodb, cfg, pedido_id, expressao, condicao, valores, retorno="NONE", nomes=None):
    """UpdateItem condicional no pedido. Devolve o item novo, ou None se a condição falhou.

    `nomes`: apelidos extras (ex.: {"#cod": "1500107"}), porque código IBGE e
    nome de zona não podem aparecer direto num caminho do DynamoDB.
    """
    apelidos = dict(nomes or {})
    if "#st" in expressao or "#st" in condicao:
        apelidos["#st"] = "status"   # "status" é palavra reservada do DynamoDB
    try:
        resposta = dynamodb.update_item(
            TableName=cfg.tabela_pedidos,
            Key=para_dynamo({"pedido_id": pedido_id}),
            UpdateExpression=expressao,
            # attribute_exists: o UpdateItem criaria um item novo para um pedido
            # que não existe. Com esta condição, evento de pedido desconhecido não grava nada.
            ConditionExpression=f"attribute_exists(pedido_id) AND ({condicao})",
            ExpressionAttributeNames=apelidos,
            ExpressionAttributeValues=para_dynamo(valores),
            ReturnValues=retorno,
        )
    except ClientError as erro:
        if erro.response["Error"]["Code"] != "ConditionalCheckFailedException":
            raise
        return None
    return de_dynamo(resposta.get("Attributes", {}))


def municipio_concluido(dynamodb, sqs, cfg, evento):
    pedido_id, agora = evento["pedido_id"], instante_utc()
    novo = _atualizar(
        dynamodb, cfg, pedido_id,
        "ADD municipios_concluidos :cod "
        "SET #st = :processando, processando_em = if_not_exists(processando_em, :agora), "
        "atualizado_em = :agora, municipios.#cod = :municipio",
        "#st IN (:recebido, :processando)",
        {":cod": {evento["cod_ibge"]}, ":processando": "PROCESSANDO", ":recebido": "RECEBIDO",
         ":agora": agora,
         ":municipio": {"az": evento["az"], "total_focos": evento["total_focos"]}},
        retorno="ALL_NEW",
        nomes={"#cod": evento["cod_ibge"]},
    )
    if novo is None:
        return "ignorado"   # pedido já em CONSOLIDANDO, CONCLUIDO ou FALHOU

    atualizar_zona(dynamodb, cfg, evento)

    concluidos = len(novo.get("municipios_concluidos", set()))
    if concluidos < TOTAL_MUNICIPIOS or novo.get("consolidacao_enviada"):
        return f"progresso {concluidos}/{TOTAL_MUNICIPIOS}"

    # Todos os municípios: primeiro a tarefa, depois o status (ver docstring do módulo).
    sqs.send_message(QueueUrl=cfg.fila_tarefas_url, MessageBody=json.dumps({
        "versao": 1, "tipo": "consolidar", "pedido_id": pedido_id,
        "data_inicio": novo["data_inicio"], "data_fim": novo["data_fim"], "satelite": novo["satelite"],
    }))
    marcado = _atualizar(
        dynamodb, cfg, pedido_id,
        "SET consolidacao_enviada = :sim, #st = :consolidando, atualizado_em = :agora",
        # Só de PROCESSANDO (C-2): se o pedido já foi concluído, não volta para trás.
        "attribute_not_exists(consolidacao_enviada) AND #st = :processando",
        {":sim": True, ":consolidando": "CONSOLIDANDO", ":processando": "PROCESSANDO",
         ":agora": instante_utc()},
    )
    return "consolidar enviada" if marcado is not None else "consolidar reenviada"


def atualizar_zona(dynamodb, cfg, evento):
    """zonas.<az> = último município concluído na zona, só se este evento for o mais novo.

    UpdateItem separado do ADD (RF-4B3.1): se a condição falha (evento mais
    velho que o guardado), só a informação da zona deixa de mudar. Os instantes
    estão em ISO 8601 UTC com o mesmo formato, então comparar texto é comparar tempo.
    """
    zona = {"instancia_id": evento["instancia_id"], "cod_ibge": evento["cod_ibge"],
            "nome": evento["nome"], "em": evento["concluido_em"]}
    gravado = _atualizar(
        dynamodb, cfg, evento["pedido_id"],
        "SET zonas.#az = :zona",
        "attribute_not_exists(zonas.#az) OR zonas.#az.em < :em",
        {":zona": zona, ":em": evento["concluido_em"]},
        nomes={"#az": evento["az"]},
    )
    return gravado is not None


def pedido_consolidado(dynamodb, sqs, cfg, evento):
    novo = _atualizar(
        dynamodb, cfg, evento["pedido_id"],
        "SET #st = :concluido, chaves_resultado = :chaves, total_focos = :total, "
        "concluido_em = :concluido_em, atualizado_em = :agora",
        "#st IN (:processando, :consolidando)",
        {":concluido": "CONCLUIDO", ":chaves": evento["chaves"], ":total": evento["total_focos"],
         ":concluido_em": evento["concluido_em"], ":agora": instante_utc(),
         ":processando": "PROCESSANDO", ":consolidando": "CONSOLIDANDO"},
        retorno="ALL_NEW",
    )
    return "concluido" if novo is not None else "ignorado"


def pedido_falhou(dynamodb, sqs, cfg, evento):
    erro = {"codigo": evento["tipo"], "detalhe": evento.get("erro", ""),
            "cod_ibge": evento.get("cod_ibge")}
    novo = _atualizar(
        dynamodb, cfg, evento["pedido_id"],
        "SET #st = :falhou, erro = :erro, atualizado_em = :agora",
        "NOT (#st IN (:concluido, :falhou))",
        {":falhou": "FALHOU", ":erro": erro, ":agora": instante_utc(), ":concluido": "CONCLUIDO"},
        retorno="ALL_NEW",
    )
    return "falhou" if novo is not None else "ignorado"


TRATADORES = {
    "municipio_concluido": municipio_concluido,
    "pedido_consolidado": pedido_consolidado,
    "municipio_falhou": pedido_falhou,
    "consolidacao_falhou": pedido_falhou,
}


def tratar_mensagem(dynamodb, sqs, cfg, mensagem):
    """Trata um evento. Devolve True se ele foi apagado da fila."""
    try:
        evento = json.loads(mensagem["Body"])
    except ValueError:
        evento = None
    if not isinstance(evento, dict) or evento.get("versao") != 1 or evento.get("tipo") not in TIPOS:
        # C-4: não apaga; depois de 5 recebimentos vai para a DLQ e fica como prova.
        logs.registrar("evento_desconhecido", nivel="warning", corpo=mensagem["Body"][:200])
        return False

    situacao = TRATADORES[evento["tipo"]](dynamodb, sqs, cfg, evento)
    logs.registrar("evento", tipo=evento["tipo"], pedido_id=evento.get("pedido_id"),
                   cod_ibge=evento.get("cod_ibge"), situacao=situacao)
    # Apaga só depois do UpdateItem, inclusive quando a condição falhou (RF-4.8).
    sqs.delete_message(QueueUrl=cfg.fila_eventos_url, ReceiptHandle=mensagem["ReceiptHandle"])
    return True


def main():
    cfg = config.carregar()
    faltando = [nome for nome, valor in (("FILA_EVENTOS_URL", cfg.fila_eventos_url),
                                         ("FILA_TAREFAS_URL", cfg.fila_tarefas_url)) if not valor]
    if faltando:
        print(f"ERRO: faltam {', '.join(faltando)}. Rode 'set -a; source .env.local; set +a'.",
              file=sys.stderr)
        return 1

    parar = threading.Event()
    signal.signal(signal.SIGTERM, lambda *_: parar.set())
    signal.signal(signal.SIGINT, lambda *_: parar.set())

    dynamodb, sqs = aws.cliente("dynamodb"), aws.cliente("sqs")
    recebimento = aws.cliente_sqs_recebimento()   # leitura de 25 s para o long polling de 20 s
    logs.registrar("consumidor_eventos_iniciado", instancia_id=cfg.instancia_id)

    while not parar.is_set():
        try:
            resposta = recebimento.receive_message(QueueUrl=cfg.fila_eventos_url,
                                                   MaxNumberOfMessages=10, WaitTimeSeconds=20)
            for mensagem in resposta.get("Messages", []):
                tratar_mensagem(dynamodb, sqs, cfg, mensagem)
        except (BotoCoreError, ClientError) as erro:
            # O evento que estava sendo tratado volta para a fila depois de 30 s.
            logs.registrar("falha_no_consumidor_eventos", nivel="error", erro=str(erro))
            parar.wait(5)

    logs.registrar("consumidor_eventos_parou", instancia_id=cfg.instancia_id)
    return 0


if __name__ == "__main__":
    sys.exit(main())
