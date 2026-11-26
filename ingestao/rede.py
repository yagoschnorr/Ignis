"""Download com prazo, tentativas e espera crescente (contrato C-8, linha da ingestão).

INPE e IBGE: conexão 10 s, leitura 60 s, até 4 tentativas, esperas de 1 s, 2 s e 4 s.
Repete só o que pode dar certo na próxima vez: erro de rede, timeout, 5xx e 429.
Outros 4xx (ex.: 404, arquivo não existe) falham na hora.
"""

import hashlib
import os
import time

import httpx

TIMEOUT = httpx.Timeout(connect=10, read=60, write=60, pool=10)
MAX_TENTATIVAS = 4
ESPERAS_S = [1, 2, 4]  # espera antes da 2ª, 3ª e 4ª tentativa


class ErroDeDownload(Exception):
    """O download falhou depois de todas as tentativas (ou com erro que não adianta repetir)."""

    def __init__(self, mensagem, status=None):
        super().__init__(mensagem)
        self.status = status  # código HTTP, quando houve resposta (ex.: 404)


def _deve_repetir(status):
    return status == 429 or status >= 500


def baixar(url, destino, dormir=time.sleep):
    """Baixa `url` para o arquivo `destino` e devolve o SHA-256 do conteúdo.

    Grava primeiro em `destino + ".parcial"` e só renomeia no fim: um download
    interrompido nunca deixa um arquivo pela metade com o nome final.
    `dormir` existe só para os testes não esperarem de verdade.
    """
    parcial = destino + ".parcial"
    ultimo_erro = None

    for tentativa in range(1, MAX_TENTATIVAS + 1):
        if tentativa > 1:
            espera = ESPERAS_S[tentativa - 2]
            print(f"  tentativa {tentativa}/{MAX_TENTATIVAS} em {espera} s ({ultimo_erro})")
            dormir(espera)
        try:
            hash_sha256 = hashlib.sha256()
            with httpx.stream("GET", url, timeout=TIMEOUT, follow_redirects=True) as resposta:
                if resposta.status_code != 200:
                    ultimo_erro = f"HTTP {resposta.status_code}"
                    if _deve_repetir(resposta.status_code):
                        continue
                    raise ErroDeDownload(f"{url}: {ultimo_erro} (não adianta repetir)",
                                         status=resposta.status_code)
                with open(parcial, "wb") as arquivo:
                    for pedaco in resposta.iter_bytes():
                        arquivo.write(pedaco)
                        hash_sha256.update(pedaco)
            os.replace(parcial, destino)
            return hash_sha256.hexdigest()
        except httpx.TransportError as erro:  # inclui timeout de conexão e de leitura
            ultimo_erro = f"{type(erro).__name__}: {erro}"

    if os.path.exists(parcial):
        os.remove(parcial)
    raise ErroDeDownload(f"{url}: falhou depois de {MAX_TENTATIVAS} tentativas ({ultimo_erro})")
