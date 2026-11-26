"""Manifesto dos arquivos baixados: dados/brutos/manifesto.json (RF-1.1).

Para cada arquivo de origem: URL, nome, tamanho, SHA-256 e data do download.
Serve para provar de onde veio cada dado e para não baixar de novo o que já está aqui.
"""

import hashlib
import json
import os
from datetime import datetime, timezone

PASTA_BRUTOS = os.path.join("dados", "brutos")
CAMINHO_MANIFESTO = os.path.join(PASTA_BRUTOS, "manifesto.json")


def sha256_de(caminho):
    hash_sha256 = hashlib.sha256()
    with open(caminho, "rb") as arquivo:
        for pedaco in iter(lambda: arquivo.read(1024 * 1024), b""):
            hash_sha256.update(pedaco)
    return hash_sha256.hexdigest()


def ler(caminho_manifesto=CAMINHO_MANIFESTO):
    if not os.path.exists(caminho_manifesto):
        return {}
    with open(caminho_manifesto, encoding="utf-8") as arquivo:
        return json.load(arquivo)


def ja_baixado(caminho_arquivo, caminho_manifesto=CAMINHO_MANIFESTO):
    """True se o arquivo existe e o SHA-256 dele é o mesmo registrado no manifesto."""
    entrada = ler(caminho_manifesto).get(os.path.basename(caminho_arquivo))
    if entrada is None or not os.path.exists(caminho_arquivo):
        return False
    return sha256_de(caminho_arquivo) == entrada["sha256"]


def registrar(caminho_arquivo, url, sha256, caminho_manifesto=CAMINHO_MANIFESTO):
    dados = ler(caminho_manifesto)
    nome = os.path.basename(caminho_arquivo)
    dados[nome] = {
        "url": url,
        "arquivo": nome,
        "tamanho_bytes": os.path.getsize(caminho_arquivo),
        "sha256": sha256,
        "baixado_em": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    }
    with open(caminho_manifesto, "w", encoding="utf-8") as arquivo:
        json.dump(dados, arquivo, ensure_ascii=False, indent=2, sort_keys=True)
        arquivo.write("\n")
