"""Logs em JSON de uma linha (RF-3.8), para ler com grep, jq ou journalctl.

Uso:
    from comum import logs
    logs.registrar("pedido_criado", pedido_id="…", idempotency_key="…")

Saída (stdout):
    {"instante": "2026-11-26T15:04:05.123Z", "nivel": "info", "evento": "pedido_criado", ...}

Nunca passe credenciais, cabeçalhos inteiros ou variáveis de ambiente para cá.
"""

import json
import logging
import sys

from comum.tempo import instante_utc

_logger = logging.getLogger("queimadas")


def _configurar():
    # Configura uma vez só, na primeira mensagem: escreve só o texto da
    # mensagem (o JSON), sem o prefixo padrão do logging.
    if not _logger.handlers:
        saida = logging.StreamHandler(sys.stdout)
        saida.setFormatter(logging.Formatter("%(message)s"))
        _logger.addHandler(saida)
        _logger.setLevel(logging.INFO)
        _logger.propagate = False


def registrar(evento, nivel="info", **campos):
    """Escreve uma linha JSON com o instante, o nível, o evento e os campos."""
    _configurar()
    linha = {"instante": instante_utc(), "nivel": nivel, "evento": evento, **campos}
    # default=str: Decimal, datetime e afins viram texto em vez de dar erro.
    _logger.log(getattr(logging, nivel.upper()), json.dumps(linha, ensure_ascii=False, default=str))
