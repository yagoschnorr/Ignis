"""Mede o tempo de processar os 144 municípios de 2024 em sequência e com processos (RF-2.4).

    .venv/bin/python scripts/bench_local.py
    .venv/bin/python scripts/bench_local.py --densidade --dpi 200 --repeticoes 3

Modos medidos (3 repetições cada):
    sequencial      um laço simples no processo principal (a referência)
    processos 1/2/4 ProcessPoolExecutor com método de início "spawn"

Cada processo trabalhador carrega os focos e a malha UMA vez (initializer) e depois
recebe só o código do município. É o mesmo desenho dos trabalhadores da Fase 4.
A criação dos processos fica FORA da medição (aquecimento antes de medir), porque
no sistema os trabalhadores ficam ligados o tempo todo.

Saídas:
    docs/medicoes/bench_local.csv     modo,processos,repeticao,segundos
    docs/medicoes/bench_local.md      média, desvio-padrão, tempo por município, ganho
Com --densidade ou DPI diferente de 150, os nomes ganham sufixo
(ex.: bench_local_densidade.csv), para não sobrescrever a medição padrão.

Nenhuma espera artificial: o tempo é só contagem e desenho (RNF-2.1).
"""

import argparse
import csv
import multiprocessing
import os
import platform
import statistics
import sys
import time
from concurrent.futures import ProcessPoolExecutor

import geopandas as gpd
import pandas as pd

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))  # raiz do repo
from servico_processamento.processamento import processar_municipio  # noqa: E402

CAMINHO_FOCOS = os.path.join("dados", "processados", "focos_pa_2024.parquet")
CAMINHO_MALHA = os.path.join("dados", "processados", "municipios_pa.geojson")
PERIODO = ("2024-01-01", "2024-12-31")
META_S_POR_TAREFA = 0.83  # RNF-2.3: 30 s ÷ 36 tarefas por processo

# Dados de cada processo trabalhador (preenchidos pelo initializer).
_focos = None
_malha = None
_opcoes = None


def carregar_dados(dpi, densidade):
    """Roda uma vez em cada processo: lê os arquivos e guarda nas variáveis do processo."""
    global _focos, _malha, _opcoes
    _focos = pd.read_parquet(CAMINHO_FOCOS)
    _malha = gpd.read_file(CAMINHO_MALHA)
    _opcoes = {"dpi": dpi, "densidade": densidade}


def tarefa(cod_ibge):
    """Uma tarefa = um município. Devolve só o total (o PNG fica no processo)."""
    resultado = processar_municipio(cod_ibge, *PERIODO, _focos, _malha, **_opcoes)
    return cod_ibge, resultado["total_focos"]


def pid_do_processo(_):
    return os.getpid()


def medir_sequencial(codigos):
    comeco = time.perf_counter()
    totais = dict(tarefa(cod) for cod in codigos)
    return time.perf_counter() - comeco, totais


def medir_com_processos(executor, codigos):
    comeco = time.perf_counter()
    totais = dict(executor.map(tarefa, codigos))
    return time.perf_counter() - comeco, totais


def main():
    parser = argparse.ArgumentParser(description="Bench local de processar_municipio.")
    parser.add_argument("--repeticoes", type=int, default=3)
    parser.add_argument("--processos", type=int, nargs="+", default=[1, 2, 4])
    parser.add_argument("--dpi", type=int, default=150)
    parser.add_argument("--densidade", action="store_true")
    args = parser.parse_args()

    carregar_dados(args.dpi, args.densidade)  # para o modo sequencial (processo principal)
    codigos = sorted(_malha["cod_ibge"])
    print(f"{len(codigos)} municípios, {len(_focos)} focos, dpi={args.dpi}, "
          f"densidade={args.densidade}, {os.cpu_count()} CPUs lógicas")

    linhas = []
    referencia = None
    for repeticao in range(1, args.repeticoes + 1):
        segundos, totais = medir_sequencial(codigos)
        referencia = referencia or totais
        linhas.append(("sequencial", 1, repeticao, segundos))
        print(f"sequencial   rep {repeticao}: {segundos:6.2f} s")

    contexto = multiprocessing.get_context("spawn")
    for processos in args.processos:
        with ProcessPoolExecutor(max_workers=processos, mp_context=contexto,
                                 initializer=carregar_dados,
                                 initargs=(args.dpi, args.densidade)) as executor:
            # Aquecimento: o executor cria os processos (e roda o initializer) ao receber
            # as primeiras tarefas; fazemos isso antes de começar a medir.
            list(executor.map(pid_do_processo, range(processos * 4)))
            for repeticao in range(1, args.repeticoes + 1):
                segundos, totais = medir_com_processos(executor, codigos)
                if totais != referencia:  # RNF-2.2: mesmo resultado em qualquer processo
                    raise SystemExit("ERRO: totais diferentes do modo sequencial")
                linhas.append(("processos", processos, repeticao, segundos))
                print(f"{processos} processo(s) rep {repeticao}: {segundos:6.2f} s")

    sufixo = ("_densidade" if args.densidade else "") + (f"_dpi{args.dpi}" if args.dpi != 150 else "")
    os.makedirs(os.path.join("docs", "medicoes"), exist_ok=True)
    caminho_csv = os.path.join("docs", "medicoes", f"bench_local{sufixo}.csv")
    with open(caminho_csv, "w", newline="", encoding="utf-8") as arquivo:
        escritor = csv.writer(arquivo)
        escritor.writerow(["modo", "processos", "repeticao", "segundos"])
        for modo, processos, repeticao, segundos in linhas:
            escritor.writerow([modo, processos, repeticao, f"{segundos:.3f}"])
    print(f"Gravado {caminho_csv}")

    escrever_resumo(linhas, len(codigos), args, sum(referencia.values()), sufixo)


def nome_do_processador():
    """Nome do processador lido de /proc/cpuinfo (Linux); platform.processor() vem vazio
    ou traduzido ("desconhecido") no Ubuntu."""
    try:
        with open("/proc/cpuinfo", encoding="utf-8") as arquivo:
            for linha in arquivo:
                if linha.startswith("model name"):
                    return linha.split(":", 1)[1].strip()
    except OSError:
        pass
    return platform.machine()


def _v(numero, casas=2):
    return f"{numero:.{casas}f}".replace(".", ",")


def escrever_resumo(linhas, municipios, args, total_focos, sufixo):
    """Resumo com média, desvio-padrão, tempo por município e ganho sobre o sequencial."""
    grupos = {}
    for modo, processos, _, segundos in linhas:
        grupos.setdefault((modo, processos), []).append(segundos)
    media_seq = statistics.mean(grupos[("sequencial", 1)])

    tabela = []
    for (modo, processos), tempos in grupos.items():
        media = statistics.mean(tempos)
        desvio = statistics.stdev(tempos) if len(tempos) > 1 else 0.0
        nome = "sequencial" if modo == "sequencial" else f"{processos} processo(s)"
        tabela.append(f"| {nome} | {_v(media)} | {_v(desvio)} | {_v(media / municipios, 3)} | "
                      f"{_v(media_seq / media)}× |")

    por_municipio = media_seq / municipios
    focos_texto = f"{total_focos:,}".replace(",", ".")  # 56068 -> 56.068
    linhas_md = [
        "# Bench local — processar_municipio (Fase 2)",
        "",
        f"Gerado por `scripts/bench_local.py` ({args.repeticoes} repetições). "
        f"{municipios} municípios, focos de 2024 ({focos_texto} focos contados), "
        f"DPI {args.dpi}, densidade {'ligada' if args.densidade else 'desligada'}.",
        f"Máquina: {nome_do_processador()}, {os.cpu_count()} CPUs lógicas, "
        f"Python {platform.python_version()}.",
        "",
        "| Modo | Média (s) | Desvio (s) | Média por município (s) | Ganho sobre o sequencial |",
        "| --- | ---: | ---: | ---: | ---: |",
        *tabela,
        "",
        f"Tempo médio por município (sequencial): **{_v(por_municipio, 3)} s**. "
        f"Meta no EC2 (RNF-2.3): pelo menos {_v(META_S_POR_TAREFA)} s por tarefa.",
        "",
        "A criação dos processos fica fora da medição (aquecimento antes de medir). "
        "Os tempos nesta máquina não são os do EC2 (t3.small tem 2 vCPUs): a Fase 6 mede de novo.",
        f"CSV desta medição: `bench_local{sufixo}.csv`.",
        "",
    ]
    caminho = os.path.join("docs", "medicoes", f"bench_local{sufixo}.md")
    with open(caminho, "w", encoding="utf-8") as arquivo:
        arquivo.write("\n".join(linhas_md))
    print(f"Gravado {caminho}")
    print(f"Tempo médio por município (sequencial): {por_municipio:.3f} s "
          f"(meta no EC2: >= {META_S_POR_TAREFA} s)")


if __name__ == "__main__":
    main()
