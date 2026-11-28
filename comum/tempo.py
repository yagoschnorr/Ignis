"""Instantes no formato dos contratos: ISO 8601 em UTC com "Z" e milissegundos.

Exemplo: "2026-11-26T15:04:05.123Z" (convenções gerais de 00-contratos.md).
"""

from datetime import datetime, timezone


def instante_utc(momento=None):
    """Texto do instante `momento` (ou de agora) em UTC, com milissegundos e "Z"."""
    if momento is None:
        momento = datetime.now(timezone.utc)
    return momento.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def ler_instante(texto):
    """Converte o texto de instante_utc de volta para datetime com fuso UTC."""
    return datetime.fromisoformat(texto.replace("Z", "+00:00"))
