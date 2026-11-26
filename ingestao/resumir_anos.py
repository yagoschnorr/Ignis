"""Resume a série de anos já preparados em uma tabela para a apresentação.

    .venv/bin/python -m ingestao.resumir_anos

Lê cada dados/processados/focos_pa_<ano>.parquet (gerado por preparar.py), refaz a
validação ponto em polígono e grava docs/medicoes/focos_por_ano.md com: focos por ano,
focos sem município, concordância com o INPE e o município com mais focos.
"""

import glob
import os
import re

import pandas as pd

from ingestao import baixar_malha, preparar


def main():
    caminhos = sorted(glob.glob(os.path.join(preparar.PASTA_PROCESSADOS, "focos_pa_*.parquet")))
    if not caminhos:
        raise SystemExit("Nenhum Parquet em dados/processados/. Rode antes: make ingestao")
    malha, _ = baixar_malha.montar_malha()
    n = preparar._n

    linhas_tabela = []
    totais = []
    for caminho in caminhos:
        ano = int(re.search(r"focos_pa_(\d{4})\.parquet$", caminho).group(1))
        focos = pd.read_parquet(caminho)
        r = preparar.validar(focos, malha)
        primeiro = r["top10"].iloc[0]
        fonte = preparar.escolher_fonte(ano)
        pct = f"{r['concordancia_pct']:.2f}".replace(".", ",")
        linhas_tabela.append(
            f"| {ano} | {n(len(focos))} | {r['municipios_com_focos']} | {n(r['sem_municipio'])} | "
            f"{pct}% | {primeiro['nome']} ({n(int(primeiro['focos']))}) | `{fonte}` |")
        totais.append((ano, len(focos)))
        print(f"{ano}: {len(focos)} focos, concordância {pct}%")

    maior = max(totais, key=lambda t: t[1])
    menor = min(totais, key=lambda t: t[1])
    soma = sum(t[1] for t in totais)
    linhas = [
        "# Focos de queimada no Pará por ano (satélite de referência)",
        "",
        "Gerado por `ingestao/resumir_anos.py` a partir dos Parquets de `dados/processados/`. "
        "Concordância = município pela geometria do IBGE igual ao nome do INPE (sem acento). "
        "Fonte `estado` = zip só do Pará; `brasil` = arquivo do Brasil filtrado pelo Pará.",
        "",
        "| Ano | Focos | Municípios com foco | Sem município | Concordância | Município com mais focos | Fonte |",
        "| ---: | ---: | ---: | ---: | ---: | --- | --- |",
        *linhas_tabela,
        "",
        f"- Total de {len(totais)} anos: {n(soma)} focos.",
        f"- Ano com mais focos: {maior[0]} ({n(maior[1])}); com menos: {menor[0]} ({n(menor[1])}).",
        "- Os números são do satélite de referência do INPE, que serve para comparar anos "
        "entre si; não são o total de detecções de todos os satélites.",
        "",
    ]
    caminho = os.path.join(preparar.PASTA_MEDICOES, "focos_por_ano.md")
    with open(caminho, "w", encoding="utf-8") as arquivo:
        arquivo.write("\n".join(linhas))
    print(f"Gravado {caminho}")


if __name__ == "__main__":
    main()
