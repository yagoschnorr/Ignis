"""Conversão de itens entre Python e o formato do cliente de baixo nível do DynamoDB.

Os serviços usam `cliente("dynamodb")`, e não `recurso("dynamodb").Table(...)`,
porque o cliente pode ser usado por várias threads ao mesmo tempo e o
`resource` não pode (decisão D-3.3). O cliente fala no formato com tipos:

    {"total_focos": 12}      <->   {"total_focos": {"N": "12"}}
    {"codigos": {"1500107"}} <->   {"codigos": {"SS": ["1500107"]}}

Números voltam do DynamoDB como Decimal; `para_json` converte para int/float
antes de serializar em JSON (convenções de 00-contratos.md).
"""

from decimal import Decimal

from boto3.dynamodb.types import TypeDeserializer, TypeSerializer

_serializador = TypeSerializer()
_desserializador = TypeDeserializer()


def para_dynamo(item):
    """{"a": "x"} -> {"a": {"S": "x"}}."""
    return {nome: _serializador.serialize(valor) for nome, valor in item.items()}


def de_dynamo(item):
    """{"a": {"S": "x"}} -> {"a": "x"}. Números voltam como Decimal."""
    return {nome: _desserializador.deserialize(valor) for nome, valor in item.items()}


def para_json(valor):
    """Troca Decimal por int/float e set por lista ordenada, em qualquer profundidade."""
    if isinstance(valor, Decimal):
        return int(valor) if valor == valor.to_integral_value() else float(valor)
    if isinstance(valor, dict):
        return {chave: para_json(v) for chave, v in valor.items()}
    if isinstance(valor, (list, tuple)):
        return [para_json(v) for v in valor]
    if isinstance(valor, (set, frozenset)):
        return sorted(para_json(v) for v in valor)
    return valor
