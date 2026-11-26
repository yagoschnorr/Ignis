"""Baixa os focos de queimada do INPE (RF-1.1) e mostra como é o CSV (RF-1.2).

    .venv/bin/python -m ingestao.baixar_focos --ano 2024 --fonte estado

Fontes (seção 3 do plano), todas com o satélite de referência, menos "todos":
    auto    (padrão) "estado" se o INPE tiver o zip do Pará daquele ano; senão "brasil"
    estado  zip só do Pará (2003 a 2024)
    brasil  zip do Brasil inteiro (2003 a 2025); o Pará é filtrado no preparar.py
    todos   Brasil com todos os satélites. Só para comparar_fontes.py: não tem
            identificador de foco e não é usada no sistema (decisão D-1.5)

Saída: zip e CSV em dados/brutos/ e uma entrada em dados/brutos/manifesto.json.
Se o zip já existe e o SHA-256 confere com o manifesto, não baixa de novo.
"""

import argparse
import csv
import os
import shutil
import zipfile

from ingestao import manifesto, rede

BASE = "https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/anual"
URLS = {
    "estado": BASE + "/EstadosBr_sat_ref/PA/focos_br_pa_ref_{ano}.zip",
    "brasil": BASE + "/Brasil_sat_ref/focos_br_ref_{ano}.zip",
    "todos": BASE + "/Brasil_todos_sats/focos_br_todos-sats_{ano}.zip",
}


def url_de(ano, fonte):
    return URLS[fonte].format(ano=ano)


def baixar_auto(ano, pasta=manifesto.PASTA_BRUTOS):
    """Tenta o zip do Pará; se o INPE responder 404 (ex.: 2025), usa o do Brasil."""
    try:
        return baixar_zip(ano, "estado", pasta)
    except rede.ErroDeDownload as erro:
        if erro.status != 404:
            raise
        print(f"Não há zip só do Pará para {ano} (404); usando o arquivo do Brasil.")
        return baixar_zip(ano, "brasil", pasta)


def baixar_zip(ano, fonte, pasta=manifesto.PASTA_BRUTOS):
    """Baixa o zip (se preciso) e devolve o caminho dele."""
    os.makedirs(pasta, exist_ok=True)
    url = url_de(ano, fonte)
    destino = os.path.join(pasta, url.rsplit("/", 1)[1])

    if manifesto.ja_baixado(destino):
        print(f"Já baixado e SHA-256 confere com o manifesto: {destino} (não baixa de novo)")
        return destino

    print(f"Baixando {url}")
    sha256 = rede.baixar(url, destino)
    manifesto.registrar(destino, url, sha256)
    print(f"Gravado {destino} ({os.path.getsize(destino)} bytes, SHA-256 {sha256})")
    return destino


def extrair_csv(caminho_zip, pasta=manifesto.PASTA_BRUTOS):
    """Extrai o único CSV do zip direto na pasta e devolve o caminho dele.

    Usa só o nome do arquivo, sem as pastas de dentro do zip: o zip de 2025 guarda
    o CSV em "tmp/", e um zip malicioso poderia usar "../" para escrever fora da pasta.
    """
    with zipfile.ZipFile(caminho_zip) as arquivo_zip:
        csvs = [nome for nome in arquivo_zip.namelist() if nome.lower().endswith(".csv")]
        if len(csvs) != 1:
            raise SystemExit(f"Esperava 1 CSV dentro de {caminho_zip}, achei {csvs}")
        destino = os.path.join(pasta, os.path.basename(csvs[0]))
        with arquivo_zip.open(csvs[0]) as origem, open(destino, "wb") as saida:
            shutil.copyfileobj(origem, saida)
    return destino


def detectar_codificacao(caminho_csv):
    """UTF-8 se o arquivo inteiro decodifica como UTF-8; senão Latin-1."""
    with open(caminho_csv, "rb") as arquivo:
        conteudo = arquivo.read()
    try:
        conteudo.decode("utf-8")
        return "utf-8-sig" if conteudo.startswith(b"\xef\xbb\xbf") else "utf-8"
    except UnicodeDecodeError:
        return "latin-1"


def detectar_separador(primeira_linha):
    return csv.Sniffer().sniff(primeira_linha, delimiters=",;\t|").delimiter


def inspecionar_csv(caminho_csv, linhas=5):
    """Imprime codificação, separador, cabeçalho e as primeiras linhas reais (RF-1.2)."""
    codificacao = detectar_codificacao(caminho_csv)
    with open(caminho_csv, encoding=codificacao, newline="") as arquivo:
        primeira = arquivo.readline()
        separador = detectar_separador(primeira)
        amostra = [arquivo.readline().rstrip("\r\n") for _ in range(linhas)]
        total_linhas = 1 + len(amostra) + sum(1 for _ in arquivo)

    cabecalho = next(csv.reader([primeira], delimiter=separador))
    print()
    print(f"Arquivo:      {caminho_csv}")
    print(f"Codificação:  {codificacao}")
    print(f"Separador:    {separador!r}")
    print(f"Linhas:       {total_linhas} (com o cabeçalho)")
    print(f"Cabeçalho ({len(cabecalho)} colunas):")
    for indice, coluna in enumerate(cabecalho):
        print(f"  {indice}: {coluna!r}")
    print(f"Primeiras {linhas} linhas, como estão no arquivo:")
    for linha in amostra:
        print(f"  {linha}")
    return {"codificacao": codificacao, "separador": separador, "cabecalho": cabecalho}


def main():
    parser = argparse.ArgumentParser(description="Baixa os focos de queimada do INPE.")
    parser.add_argument("--ano", type=int, required=True)
    parser.add_argument("--fonte", choices=["auto"] + sorted(URLS), default="auto")
    args = parser.parse_args()

    if args.fonte == "auto":
        caminho_zip = baixar_auto(args.ano)
    else:
        caminho_zip = baixar_zip(args.ano, args.fonte)
    caminho_csv = extrair_csv(caminho_zip)
    inspecionar_csv(caminho_csv)


if __name__ == "__main__":
    main()
