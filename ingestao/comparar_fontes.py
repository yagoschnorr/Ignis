"""Compara as três fontes do INPE para um ano e grava um resumo para a apresentação.

    .venv/bin/python -m ingestao.comparar_fontes --ano 2024

Usa os zips que já estiverem em dados/brutos/ (baixe antes com baixar_focos.py).
Para cada fonte: tamanho, SHA-256, linhas, colunas e quantos focos são do Pará.
Também confere se a fonte "brasil", filtrada pelo Pará, dá exatamente os mesmos
focos da fonte "estado". Saída: docs/medicoes/fontes_inpe_<ano>.md
"""

import argparse
import os

import pandas as pd

from ingestao import baixar_focos, colunas, manifesto, preparar

DESCRICAO = {
    "estado": "Só o Pará, satélite de referência",
    "brasil": "Brasil inteiro, satélite de referência",
    "todos": "Brasil inteiro, todos os satélites",
}


def resumir_fonte(ano, fonte):
    """Lê o CSV em pedaços (o de todos os satélites tem milhões de linhas) e conta."""
    caminho_zip, caminho_csv = preparar.caminho_csv_da_fonte(ano, fonte)
    codificacao = baixar_focos.detectar_codificacao(caminho_csv)
    with open(caminho_csv, encoding=codificacao, newline="") as arquivo:
        separador = baixar_focos.detectar_separador(arquivo.readline())

    linhas = 0
    no_para = 0
    satelites_para = pd.Series(dtype="int64")
    cabecalho = None
    for pedaco in pd.read_csv(caminho_csv, sep=separador, encoding=codificacao, dtype=str,
                              chunksize=1_000_000):
        cabecalho = list(pedaco.columns)
        linhas += len(pedaco)
        e_para = (pedaco[colunas.COLUNA_ESTADO].str.strip().map(preparar.normalizar_texto)
                  == colunas.ESTADO_PARA_NORMALIZADO)
        no_para += int(e_para.sum())
        if "satelite" in pedaco.columns:
            satelites_para = satelites_para.add(
                pedaco.loc[e_para, "satelite"].str.strip().value_counts(), fill_value=0)

    entrada = manifesto.ler().get(os.path.basename(caminho_zip), {})
    return {
        "fonte": fonte,
        "url": baixar_focos.url_de(ano, fonte),
        "tamanho_mb": os.path.getsize(caminho_zip) / 1_000_000,
        "sha256": entrada.get("sha256", manifesto.sha256_de(caminho_zip)),
        "linhas": linhas,
        "no_para": no_para,
        "cabecalho": cabecalho,
        "satelites_para": satelites_para.astype("int64").sort_values(ascending=False),
        "caminho_csv": caminho_csv,
    }


def main():
    parser = argparse.ArgumentParser(description="Compara as fontes de focos do INPE.")
    parser.add_argument("--ano", type=int, required=True)
    args = parser.parse_args()

    resumos = []
    for fonte in ["estado", "brasil", "todos"]:
        try:
            print(f"Lendo a fonte {fonte}...")
            resumos.append(resumir_fonte(args.ano, fonte))
        except SystemExit as aviso:  # zip não baixado: a fonte fica de fora do resumo
            print(f"  pulando: {aviso}")

    n = preparar._n
    linhas = [
        f"# Fontes de focos do INPE — {args.ano}",
        "",
        f"Gerado por `ingestao/comparar_fontes.py --ano {args.ano}`. Servidor de arquivos do "
        "Programa Queimadas (seção 3 do plano).",
        "",
        "| Fonte | Conteúdo | Zip (MB) | Linhas | Focos no Pará | Colunas |",
        "| --- | --- | ---: | ---: | ---: | ---: |",
    ]
    for r in resumos:
        tamanho = f"{r['tamanho_mb']:.1f}".replace(".", ",")
        linhas.append(f"| `{r['fonte']}` | {DESCRICAO[r['fonte']]} | {tamanho} | "
                      f"{n(r['linhas'])} | {n(r['no_para'])} | {len(r['cabecalho'])} |")
    linhas += ["", "## Cabeçalhos", ""]
    for r in resumos:
        linhas += [f"- `{r['fonte']}` ({r['url'].rsplit('/', 1)[1]}, SHA-256 "
                   f"`{r['sha256'][:16]}…`): `{','.join(r['cabecalho'])}`"]

    por_fonte = {r["fonte"]: r for r in resumos}
    if "estado" in por_fonte and "brasil" in por_fonte:
        estado, _, _ = preparar.ler_focos_csv(por_fonte["estado"]["caminho_csv"], False)
        brasil, _, _ = preparar.ler_focos_csv(por_fonte["brasil"]["caminho_csv"], True)
        iguais = estado.equals(brasil)
        linhas += ["", "## `estado` × `brasil` filtrado",
                   "",
                   f"Depois do parser, a fonte `brasil` filtrada pelo Pará tem {n(len(brasil))} "
                   f"focos e a `estado` tem {n(len(estado))}. Conteúdo idêntico: "
                   f"**{'sim' if iguais else 'NÃO'}**."]

    if "todos" in por_fonte and len(por_fonte["todos"]["satelites_para"]):
        linhas += ["", "## Focos do Pará por satélite (fonte `todos`)", "",
                   "| Satélite | Focos |", "| --- | ---: |"]
        for satelite, quantidade in por_fonte["todos"]["satelites_para"].items():
            linhas.append(f"| {satelite} | {n(int(quantidade))} |")
        # Se um satélite tem exatamente o número de focos da fonte "estado", ele é o
        # satélite de referência daquele ano.
        if "estado" in por_fonte:
            iguais = [s for s, q in por_fonte["todos"]["satelites_para"].items()
                      if int(q) == por_fonte["estado"]["no_para"]]
            if iguais:
                linhas += ["", f"O satélite **{', '.join(iguais)}** tem exatamente "
                           f"{n(por_fonte['estado']['no_para'])} focos no Pará, o mesmo número "
                           "da fonte `estado`: é o satélite de referência deste ano."]

    linhas += [
        "",
        "## Observações",
        "",
        "- `estado` e `brasil` têm o mesmo cabeçalho de 9 colunas, com `foco_id` (identificador do foco).",
        "- `todos` tem outro cabeçalho: `latitude`/`longitude` em vez de `lat`/`lon`, a coluna "
        "`satelite` e **nenhum identificador** (`foco_id` ou `id_bdq`). O sistema não usa essa "
        "fonte (decisão D-1.5 em `docs/decisoes.md`).",
        "- O mesmo fogo é detectado por vários satélites na fonte `todos`; contar essas linhas "
        "como focos diferentes multiplica a contagem. O satélite de referência existe justamente "
        "para comparar períodos com um único satélite.",
        "",
    ]
    caminho = os.path.join(preparar.PASTA_MEDICOES, f"fontes_inpe_{args.ano}.md")
    with open(caminho, "w", encoding="utf-8") as arquivo:
        arquivo.write("\n".join(linhas))
    print(f"Gravado {caminho}")


if __name__ == "__main__":
    main()
