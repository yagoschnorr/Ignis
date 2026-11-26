"""Identificadores derivados (contrato C-3, tabela pedidos).

O id do pedido é calculado a partir da Idempotency-Key com uuid5: a mesma
chave sempre gera o mesmo id, em qualquer instância e em qualquer execução.
Por isso repetir um POST com a mesma chave devolve o mesmo pedido.
"""

import uuid

# Constante fixa do projeto. NÃO mude: mudar este valor muda o id de todos os
# pedidos e quebra a idempotência de pedidos já gravados.
NAMESPACE_PEDIDOS = uuid.UUID("e6bb90b6-4ef9-48e6-b976-51fd3e6590cf")


def pedido_id_de(chave):
    """Devolve o pedido_id (texto) correspondente a uma Idempotency-Key."""
    return str(uuid.uuid5(NAMESPACE_PEDIDOS, chave))
