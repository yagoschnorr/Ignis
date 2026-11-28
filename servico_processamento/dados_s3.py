"""Focos e malha vindos do S3, com cache local por ETag (RF-4.6).

Na partida, cada processo consumidor baixa `dados/focos/*.parquet` e
`dados/malha/municipios_pa.geojson` (chaves de C-5) para /tmp/queimadas/. Se o
arquivo já está lá e o ETag do S3 é o mesmo da última vez, não baixa de novo.
Assim, um consumidor reiniciado pelo supervisor volta a trabalhar em segundos.

Os Parquets só são lidos para a memória quando uma tarefa precisa daquele ano
(D-1.9), e só com as colunas que a contagem e o mapa usam.
"""

import os
import re
import tempfile

import geopandas as gpd
import pandas as pd

from comum import logs
from servico_processamento import geojson

PASTA_CACHE = os.path.join(tempfile.gettempdir(), "queimadas")
PREFIXO_FOCOS = "dados/focos/"
CHAVE_MALHA = "dados/malha/municipios_pa.geojson"
COLUNAS_USADAS = ["lat", "lon", "data_local", "bioma"]


def baixar_com_cache(s3, bucket, chave, pasta=None):
    """Baixa s3://bucket/chave para pasta/chave, se mudou. Devolve (caminho, baixou)."""
    destino = os.path.join(pasta or PASTA_CACHE, chave)
    arquivo_etag = destino + ".etag"
    etag = s3.head_object(Bucket=bucket, Key=chave)["ETag"].strip('"')

    if os.path.exists(destino) and os.path.exists(arquivo_etag):
        with open(arquivo_etag, encoding="utf-8") as arquivo:
            if arquivo.read().strip() == etag:
                return destino, False

    os.makedirs(os.path.dirname(destino), exist_ok=True)
    # Vários consumidores da mesma máquina podem baixar ao mesmo tempo. Cada um
    # escreve num arquivo temporário próprio (com o PID) e troca de nome no fim:
    # os.replace é atômico, então ninguém lê um arquivo pela metade.
    temporario = f"{destino}.{os.getpid()}.parcial"
    resposta = s3.get_object(Bucket=bucket, Key=chave)
    with open(temporario, "wb") as arquivo:
        for pedaco in resposta["Body"].iter_chunks(1024 * 1024):
            arquivo.write(pedaco)
    os.replace(temporario, destino)

    with open(arquivo_etag + f".{os.getpid()}", "w", encoding="utf-8") as arquivo:
        arquivo.write(etag)
    os.replace(arquivo_etag + f".{os.getpid()}", arquivo_etag)
    return destino, True


class Dados:
    """Malha na memória e focos carregados por ano, sob demanda."""

    def __init__(self, malha, caminhos_focos):
        self.malha = malha                    # GeoDataFrame: cod_ibge, nome, geometry
        self._caminhos = caminhos_focos       # {2024: "/tmp/queimadas/dados/focos/focos_pa_2024.parquet"}
        self._por_ano = {}                    # anos já lidos do disco
        self._ultimo = (None, None)           # (anos, DataFrame) do último período pedido
        self._simplificada = None             # malha simplificada, feita na 1ª consolidação

    def malha_simplificada(self):
        """Malha simplificada para o mapa web (4B.2), calculada uma vez por processo."""
        if self._simplificada is None:
            self._simplificada = geojson.simplificar_malha(self.malha)
        return self._simplificada

    def anos(self):
        return sorted(self._caminhos)

    def _ano(self, ano):
        if ano not in self._por_ano:
            self._por_ano[ano] = pd.read_parquet(self._caminhos[ano], columns=COLUNAS_USADAS)
        return self._por_ano[ano]

    def focos_do_periodo(self, data_inicio, data_fim):
        """Focos de todos os arquivos que podem ter datas do período.

        Os arquivos do INPE são separados por ano em UTC. Um foco de 01/01 às
        01:00 UTC ainda é 31/12 no horário de Belém e está no arquivo do ano
        SEGUINTE. Por isso lemos também o ano depois do fim, se ele existir.
        O filtro exato de datas é feito depois, em processar_municipio.
        """
        primeiro, ultimo = int(data_inicio[:4]), int(data_fim[:4])
        faltando = [ano for ano in range(primeiro, ultimo + 1) if ano not in self._caminhos]
        if faltando:
            raise ValueError(f"não há focos no S3 para os anos {faltando}")
        anos = [ano for ano in range(primeiro, ultimo + 2) if ano in self._caminhos]

        # Tarefas do mesmo pedido pedem o mesmo período: reaproveita o último.
        if self._ultimo[0] != anos:
            focos = pd.concat([self._ano(ano) for ano in anos], ignore_index=True)
            self._ultimo = (anos, focos)
        return self._ultimo[1]


def preparar(s3, bucket, pasta=None):
    """Baixa (ou reaproveita) malha e focos e devolve um Dados pronto para uso."""
    caminho_malha, baixou_malha = baixar_com_cache(s3, bucket, CHAVE_MALHA, pasta)
    malha = gpd.read_file(caminho_malha)

    caminhos, baixados = {}, int(baixou_malha)
    paginas = s3.get_paginator("list_objects_v2").paginate(Bucket=bucket, Prefix=PREFIXO_FOCOS)
    for pagina in paginas:
        for objeto in pagina.get("Contents", []):
            encontrado = re.fullmatch(r"dados/focos/focos_pa_(\d{4})\.parquet", objeto["Key"])
            if encontrado:
                caminho, baixou = baixar_com_cache(s3, bucket, objeto["Key"], pasta)
                caminhos[int(encontrado.group(1))] = caminho
                baixados += int(baixou)

    if not caminhos:
        raise RuntimeError(f"Nenhum Parquet em s3://{bucket}/{PREFIXO_FOCOS}. Rode 'make enviar-dados'.")
    logs.registrar("dados_prontos", pid=os.getpid(), municipios=len(malha), anos=len(caminhos),
                   arquivos_baixados=baixados, pasta=pasta or PASTA_CACHE)
    return Dados(malha, caminhos)
