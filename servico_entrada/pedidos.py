"""Regras dos pedidos: validação, idempotência e leitura da tabela `pedidos` (C-3, C-6).

Idempotência do POST /relatorios (C-6.1, RF-3.5):

1. pedido_id = uuid5 da Idempotency-Key: a mesma chave dá sempre o mesmo id.
2. PutItem condicional (attribute_not_exists): só a primeira requisição com
   essa chave grava. Na corrida de duas requisições iguais, o DynamoDB deixa
   uma só vencer; a outra recebe ConditionalCheckFailedException.
3. A vencedora publica as 144 tarefas e marca tarefas_publicadas.
4. A perdedora (ou uma repetição posterior) lê o pedido com leitura forte e
   compara o hash do corpo: igual → 200 com o pedido; diferente → 409.

Usamos o *cliente* de baixo nível do DynamoDB, e não o `resource`/`Table`,
porque a FastAPI atende cada requisição numa thread, e o cliente do boto3
pode ser usado por várias threads ao mesmo tempo (o `resource` não pode).
O preço é converter os itens com TypeSerializer/TypeDeserializer.
"""

import hashlib
import json
import re
import time
from datetime import date, datetime, timezone

from boto3.dynamodb.types import TypeDeserializer, TypeSerializer
from botocore.exceptions import ClientError

from comum import ids, logs
from comum.tempo import instante_utc, ler_instante
from servico_entrada import publicacao
from servico_entrada.erros import ErroDaApi

PADRAO_CHAVE = re.compile(r"[A-Za-z0-9_-]{1,128}")    # C-6.1
PADRAO_DATA = re.compile(r"\d{4}-\d{2}-\d{2}")         # AAAA-MM-DD
PADRAO_PEDIDO_ID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
SATELITES = ("referencia",)
# Pedido com tarefas_publicadas falso há mais que isto: a publicação foi
# interrompida (ex.: SQS fora do ar) e uma repetição do POST publica de novo.
# Antes disso, a requisição que criou o pedido ainda pode estar publicando.
REPUBLICAR_DEPOIS_S = 30

_serializador = TypeSerializer()
_desserializador = TypeDeserializer()


def para_dynamo(item):
    """{"a": "x"} -> {"a": {"S": "x"}} (formato do cliente de baixo nível)."""
    return {nome: _serializador.serialize(valor) for nome, valor in item.items()}


def de_dynamo(item):
    """{"a": {"S": "x"}} -> {"a": "x"}. Números voltam como Decimal."""
    return {nome: _desserializador.deserialize(valor) for nome, valor in item.items()}


# ---------------------------------------------------------------- validação

def validar_chave(chave):
    if chave is None or chave == "":
        raise ErroDaApi(400, "chave_ausente", "Envie o cabeçalho Idempotency-Key.")
    if not PADRAO_CHAVE.fullmatch(chave):
        raise ErroDaApi(400, "chave_invalida",
                        "Idempotency-Key deve ter de 1 a 128 caracteres entre A-Z, a-z, 0-9, _ e -.")
    return chave


def _data(corpo, campo):
    valor = corpo.get(campo)
    # fromisoformat sozinho aceitaria também "20240101"; o regex exige AAAA-MM-DD.
    if not isinstance(valor, str) or not PADRAO_DATA.fullmatch(valor):
        raise ErroDaApi(422, "periodo_invalido", f"{campo} deve ser uma data AAAA-MM-DD.")
    try:
        return date.fromisoformat(valor)
    except ValueError:
        raise ErroDaApi(422, "periodo_invalido", f"{campo} não é uma data que existe: {valor}.")


def validar_corpo(corpo, anos_disponiveis):
    """Confere o corpo do POST e devolve o período normalizado (as três chaves de C-6.1)."""
    inicio = _data(corpo, "data_inicio")
    fim = _data(corpo, "data_fim")
    if inicio > fim:
        raise ErroDaApi(422, "periodo_invalido", "data_inicio depois de data_fim.")

    # Todos os anos do período precisam ter sido carregados (ANOS_DISPONIVEIS, C-7).
    faltando = [ano for ano in range(inicio.year, fim.year + 1) if ano not in anos_disponiveis]
    if faltando:
        raise ErroDaApi(422, "periodo_invalido",
                        f"Anos sem dados carregados: {faltando}. "
                        f"Disponíveis: {min(anos_disponiveis)} a {max(anos_disponiveis)}.")

    satelite = corpo.get("satelite", "referencia")
    if satelite not in SATELITES:
        raise ErroDaApi(422, "satelite_invalido", "satelite só aceita 'referencia'.")

    return {"data_inicio": inicio.isoformat(), "data_fim": fim.isoformat(), "satelite": satelite}


def hash_do_corpo(periodo):
    """SHA-256 do corpo canônico: as três chaves, ordenadas, sem espaços (C-6.1)."""
    canonico = json.dumps(periodo, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(canonico.encode("utf-8")).hexdigest()


# ------------------------------------------------------------------ leitura

def ler_pedido(dynamodb, tabela, pedido_id):
    """Lê o pedido com leitura FORTE (C-3, C-9): sempre a versão mais recente."""
    resposta = dynamodb.get_item(
        TableName=tabela,
        Key=para_dynamo({"pedido_id": pedido_id}),
        ConsistentRead=True,
    )
    item = resposta.get("Item")
    return de_dynamo(item) if item else None


def listar_pedidos(dynamodb, tabela, limite):
    """Histórico (C-6.6): Scan com leitura EVENTUAL, ordenado por criado_em na API."""
    itens = []
    argumentos = {
        "TableName": tabela,
        "ConsistentRead": False,   # eventual: pode faltar um pedido criado há ~1 s (C-9)
        # "status" é palavra reservada do DynamoDB, por isso o apelido #st.
        "ProjectionExpression": "pedido_id, #st, data_inicio, data_fim, criado_em, concluido_em",
        "ExpressionAttributeNames": {"#st": "status"},
    }
    while True:
        resposta = dynamodb.scan(**argumentos)
        itens.extend(de_dynamo(item) for item in resposta.get("Items", []))
        if "LastEvaluatedKey" not in resposta:
            break
        argumentos["ExclusiveStartKey"] = resposta["LastEvaluatedKey"]
    itens.sort(key=lambda item: item.get("criado_em", ""), reverse=True)
    return itens[:limite]


def _duracao_s(pedido):
    if not pedido.get("concluido_em"):
        return None
    segundos = (ler_instante(pedido["concluido_em"]) - ler_instante(pedido["criado_em"])).total_seconds()
    return round(segundos, 1)


def visao_do_pedido(pedido, total_municipios):
    """Resposta de GET /relatorios/{id} (C-6.2)."""
    concluidos = sorted(pedido.get("municipios_concluidos", set()))
    return {
        "pedido_id": pedido["pedido_id"],
        "status": pedido["status"],
        "data_inicio": pedido["data_inicio"],
        "data_fim": pedido["data_fim"],
        "satelite": pedido["satelite"],
        "criado_em": pedido["criado_em"],
        "processando_em": pedido.get("processando_em"),
        "concluido_em": pedido.get("concluido_em"),
        "duracao_s": _duracao_s(pedido),
        "progresso": {"concluidos": len(concluidos), "total": total_municipios},
        "municipios_concluidos": concluidos,
        "zonas": pedido.get("zonas", {}),
        "erro": pedido.get("erro"),
        "servidor_agora": instante_utc(),
        "leitura": "forte",
    }


def resumo_do_pedido(pedido):
    """Um item do histórico (C-6.6)."""
    return {
        "pedido_id": pedido["pedido_id"],
        "status": pedido["status"],
        "data_inicio": pedido["data_inicio"],
        "data_fim": pedido["data_fim"],
        "criado_em": pedido["criado_em"],
        "duracao_s": _duracao_s(pedido),
    }


# --------------------------------------------------------------- criação

def _marcar_tarefas_publicadas(dynamodb, tabela, pedido):
    agora = instante_utc()
    dynamodb.update_item(
        TableName=tabela,
        Key=para_dynamo({"pedido_id": pedido["pedido_id"]}),
        UpdateExpression="SET tarefas_publicadas = :sim, atualizado_em = :agora",
        ExpressionAttributeValues=para_dynamo({":sim": True, ":agora": agora}),
    )
    pedido["tarefas_publicadas"] = True
    pedido["atualizado_em"] = agora


def criar_ou_obter(dynamodb, sqs, cfg, codigos, chave, periodo, agora=None, dormir=time.sleep):
    """Cria o pedido e publica as tarefas, ou devolve o pedido que já existe.

    Devolve (pedido, criado). criado=True → 202; criado=False → 200.
    `agora` e `dormir` existem para os testes.
    """
    if agora is None:
        agora = datetime.now(timezone.utc)
    pedido_id = ids.pedido_id_de(chave)
    corpo_hash = hash_do_corpo(periodo)

    pedido = {
        "pedido_id": pedido_id,
        "idempotency_key": chave,
        "corpo_hash": corpo_hash,
        **periodo,
        "status": "RECEBIDO",
        "criado_em": instante_utc(agora),
        "atualizado_em": instante_utc(agora),
        "tarefas_publicadas": False,
        "zonas": {},
    }

    try:
        dynamodb.put_item(
            TableName=cfg.tabela_pedidos,
            Item=para_dynamo(pedido),
            # Só grava se ainda não existe pedido com esse id.
            ConditionExpression="attribute_not_exists(pedido_id)",
        )
    except ClientError as erro:
        if erro.response["Error"]["Code"] != "ConditionalCheckFailedException":
            raise
        return _pedido_existente(dynamodb, sqs, cfg, codigos, chave, corpo_hash, agora, dormir), False

    # Esta requisição venceu: só ela publica.
    chamadas = publicacao.publicar_tarefas(sqs, cfg.fila_tarefas_url, pedido, codigos, dormir=dormir)
    _marcar_tarefas_publicadas(dynamodb, cfg.tabela_pedidos, pedido)
    logs.registrar("pedido_criado", pedido_id=pedido_id, idempotency_key=chave,
                   tarefas=len(codigos), chamadas_send_message_batch=chamadas)
    return pedido, True


def _pedido_existente(dynamodb, sqs, cfg, codigos, chave, corpo_hash, agora, dormir):
    pedido = ler_pedido(dynamodb, cfg.tabela_pedidos, ids.pedido_id_de(chave))
    if pedido is None:
        # Só aconteceria se alguém apagasse o item entre o PutItem e esta leitura.
        raise ErroDaApi(503, "dependencia_indisponivel", "Pedido sumiu durante a leitura. Tente de novo.")

    if pedido["corpo_hash"] != corpo_hash:
        raise ErroDaApi(409, "chave_reutilizada",
                        "Esta Idempotency-Key já foi usada com outro corpo. Gere uma chave nova.")

    idade_s = (agora - ler_instante(pedido["criado_em"])).total_seconds()
    if not pedido.get("tarefas_publicadas") and idade_s > REPUBLICAR_DEPOIS_S:
        # A publicação original foi interrompida. Publicar de novo é seguro:
        # o consumidor ignora tarefa repetida (Fase 4).
        chamadas = publicacao.publicar_tarefas(sqs, cfg.fila_tarefas_url, pedido, codigos, dormir=dormir)
        _marcar_tarefas_publicadas(dynamodb, cfg.tabela_pedidos, pedido)
        logs.registrar("tarefas_republicadas", pedido_id=pedido["pedido_id"], idempotency_key=chave,
                       idade_s=round(idade_s, 1), chamadas_send_message_batch=chamadas)
    else:
        logs.registrar("pedido_repetido", pedido_id=pedido["pedido_id"], idempotency_key=chave)
    return pedido
