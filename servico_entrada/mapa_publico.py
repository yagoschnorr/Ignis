"""GET /mapa-publico (C-6.7): o último mapa do Pará consolidado, com cache de 60 s.

A API lê publico/mapa_atual.json (gravado pela consolidação) e guarda a
resposta na memória por CACHE_MAPA_PUBLICO_S. Dentro desse prazo, pedidos
repetidos não chamam o S3: é a leitura "que pode vir desatualizada" de C-9.

Os links são gerados com validade de 900 s, bem mais que os 60 s do cache, então
um link entregue pelo cache nunca está vencido.

Cada processo da API tem o seu cache. Com 2 instâncias atrás do ALB, cada uma
pode estar em um momento diferente do cache, até 60 s de diferença.
"""

import json
import threading
import time

from botocore.exceptions import ClientError

from comum.tempo import instante_utc
from servico_entrada.erros import ErroDaApi
from servico_entrada.resultado import link

CHAVE_JSON = "publico/mapa_atual.json"
CHAVE_PNG = "publico/mapa_atual.png"

_cache = {"resposta": None, "lido_em": 0.0}
_trava = threading.Lock()   # várias threads da API podem pedir ao mesmo tempo


def limpar_cache():
    """Usado nos testes."""
    with _trava:
        _cache["resposta"] = None
        _cache["lido_em"] = 0.0


def obter(s3, cfg):
    with _trava:
        idade = time.monotonic() - _cache["lido_em"]
        if _cache["resposta"] is not None and idade < cfg.cache_mapa_publico_s:
            return _cache["resposta"]

        try:
            objeto = s3.get_object(Bucket=cfg.bucket_processamento, Key=CHAVE_JSON)
        except ClientError as erro:
            if erro.response["Error"]["Code"] in ("NoSuchKey", "404"):
                raise ErroDaApi(404, "sem_mapa_publico", "Ainda não há pedido concluído.")
            raise
        atual = json.loads(objeto["Body"].read())

        chaves = atual.get("chaves", {})

        def link_ou_nada(nome):
            # Mapa publicado antes da 4B.2 não tem os GeoJSON: o campo vai nulo.
            chave = chaves.get(nome)
            return link(s3, cfg.bucket_processamento, chave, cfg.link_expira_s) if chave else None

        resposta = {
            "pedido_id": atual["pedido_id"],
            "data_inicio": atual["data_inicio"],
            "data_fim": atual["data_fim"],
            "concluido_em": atual["concluido_em"],
            "total_focos": atual.get("total_focos"),
            "municipios_com_focos": atual.get("municipios_com_focos"),
            "mapa_png_url": link(s3, cfg.bucket_processamento, CHAVE_PNG, cfg.link_expira_s),
            "municipios_geojson_url": link_ou_nada("municipios_geojson"),
            "focos_geojson_url": link_ou_nada("focos_geojson"),
            "gerado_em": instante_utc(),   # quando a API leu o arquivo
            "max_idade_s": cfg.cache_mapa_publico_s,
        }
        _cache["resposta"] = resposta
        _cache["lido_em"] = time.monotonic()
        return resposta
