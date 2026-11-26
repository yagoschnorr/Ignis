"""Gera os arquivos de entrada do processamento e o relatório de validação (RF-1.6, RF-1.7).

    .venv/bin/python -m ingestao.preparar --ano 2024

Lê o CSV de dados/brutos/ (baixado por baixar_focos.py) e a malha (baixar_malha.py) e grava:
    dados/processados/focos_pa_<ano>.parquet     focos no esquema C-10
    dados/processados/municipios_pa.geojson      144 municípios, EPSG:4326
    docs/medicoes/validacao_dados_<ano>.md       relatório (vai para o Git)

--fonte auto (padrão) usa o zip do Pará se ele foi baixado e, senão, o do Brasil
filtrado pelo Pará (caso de 2025). As duas fontes geram o mesmo Parquet: em 2024 o
SHA-256 foi idêntico (docs/medicoes/fontes_inpe_2024.md). A fonte "todos" não é
aceita: não tem identificador de foco (decisão D-1.5).

A atribuição ponto em polígono aqui serve só para VALIDAR os dados. A contagem
de verdade, por município e período, é feita pelos trabalhadores (Fase 2).
"""

import argparse
import os
import unicodedata

import geopandas as gpd
import pandas as pd

from ingestao import baixar_focos, baixar_malha, colunas, manifesto

PASTA_PROCESSADOS = os.path.join("dados", "processados")
PASTA_MEDICOES = os.path.join("docs", "medicoes")


# ---------- leitura do CSV ----------

def normalizar_texto(texto):
    """'SÃO DOMINGOS DO CAPIM' -> 'sao domingos do capim' (sem acento, minúsculas).

    Hífens, apóstrofos e espaços repetidos viram um espaço só, porque as duas
    fontes nem sempre escrevem igual ("Pau-d'Arco" e "PAU D'ARCO").
    """
    if not isinstance(texto, str):
        return ""
    sem_acento = unicodedata.normalize("NFKD", texto)
    sem_acento = "".join(c for c in sem_acento if not unicodedata.combining(c))
    trocado = "".join(c if c.isalnum() else " " for c in sem_acento.lower())
    return " ".join(trocado.split())


def ler_focos_csv(caminho_csv, filtrar_para):
    """Lê o CSV do INPE e devolve (focos no esquema C-10, descartes por motivo)."""
    codificacao = baixar_focos.detectar_codificacao(caminho_csv)
    with open(caminho_csv, encoding=codificacao, newline="") as arquivo:
        separador = baixar_focos.detectar_separador(arquivo.readline())

    # Tudo como texto: nós decidimos como converter cada coluna.
    bruto = pd.read_csv(caminho_csv, sep=separador, encoding=codificacao, dtype=str,
                        keep_default_na=False)
    bruto.columns = [nome.strip() for nome in bruto.columns]
    bruto = bruto.apply(lambda coluna: coluna.str.strip())

    mapeamento = dict(colunas.MAPEAMENTO)
    if "foco_id" not in bruto.columns and colunas.COLUNA_ID_RESERVA in bruto.columns:
        del mapeamento["foco_id"]
        mapeamento[colunas.COLUNA_ID_RESERVA] = "foco_id"
    necessarias = list(mapeamento) + ([colunas.COLUNA_ESTADO] if filtrar_para else [])
    faltando = [nome for nome in necessarias if nome not in bruto.columns]
    if faltando:
        raise SystemExit(
            f"Coluna(s) {faltando} não existe(m) em {caminho_csv}. Colunas do arquivo: "
            f"{list(bruto.columns)}. Confira o cabeçalho e atualize ingestao/colunas.py."
        )

    descartes = {}
    total_lido = len(bruto)

    if filtrar_para:
        e_para = bruto[colunas.COLUNA_ESTADO].map(normalizar_texto) == colunas.ESTADO_PARA_NORMALIZADO
        bruto = bruto[e_para]
        descartes["outro estado (filtro do Pará)"] = int((~e_para).sum())

    focos = bruto[list(mapeamento)].rename(columns=mapeamento)

    # Coordenadas: texto -> número. O que não for número vira NaN e é descartado.
    focos["lat"] = pd.to_numeric(focos["lat"], errors="coerce").astype("float64")
    focos["lon"] = pd.to_numeric(focos["lon"], errors="coerce").astype("float64")
    nao_numerica = focos["lat"].isna() | focos["lon"].isna()
    descartes["lat/lon não numérica"] = int(nao_numerica.sum())
    focos = focos[~nao_numerica]

    fora = ~(focos["lat"].between(colunas.LAT_MIN, colunas.LAT_MAX)
             & focos["lon"].between(colunas.LON_MIN, colunas.LON_MAX))
    descartes["lat/lon fora do Brasil"] = int(fora.sum())
    focos = focos[~fora]

    # Datas: data_pas é UTC sem fuso no texto; marcamos como UTC e convertemos
    # para Belém pela base de fusos (sem somar -3 h à mão).
    data = pd.to_datetime(focos["data_utc"], format=colunas.FORMATO_DATA_PAS, errors="coerce")
    descartes["data_pas inválida"] = int(data.isna().sum())
    focos = focos[data.notna()].copy()
    focos["data_utc"] = data[data.notna()].dt.tz_localize("UTC")
    focos["data_local"] = focos["data_utc"].dt.tz_convert(colunas.FUSO_LOCAL).dt.tz_localize(None)

    focos["bioma"] = focos["bioma"].replace("", None)

    # Ordem estável por foco_id: rodar de novo gera o mesmo Parquet (RNF-1.1).
    focos = focos.sort_values("foco_id", kind="stable").reset_index(drop=True)
    focos = focos[colunas.COLUNAS_PARQUET]
    return focos, descartes, total_lido


# ---------- ponto em polígono ----------

def atribuir_municipios(focos, malha):
    """Devolve (código IBGE de cada foco, ou NaN se nenhum município o cobre; focos em borda).

    Regra de pertencimento da Fase 2 (RF-2.2): o foco pertence ao município cujo
    polígono o cobre, com a borda incluída ("covered_by" = o ponto está dentro
    ou na borda). Se dois municípios cobrem o mesmo foco (foco exatamente na
    divisa), ele fica só com o de MENOR código IBGE. Assim nenhum foco conta
    duas vezes e nenhum foco de divisa se perde.
    """
    pontos = gpd.GeoDataFrame(
        index=focos.index,
        geometry=gpd.points_from_xy(focos["lon"], focos["lat"]),
        crs=4326,
    )
    pares = gpd.sjoin(pontos, malha[["cod_ibge", "geometry"]], how="inner",
                      predicate="covered_by")
    # Focos que aparecem em mais de um par estão exatamente na divisa.
    em_borda = int(pares.index[pares.index.duplicated()].nunique())
    # Ordena por (foco, código) e fica com a primeira linha de cada foco: o menor código.
    pares = pares.reset_index().sort_values(["index", "cod_ibge"])
    pares = pares.drop_duplicates(subset="index", keep="first").set_index("index")
    return pares["cod_ibge"].reindex(focos.index), em_borda


# ---------- relatório ----------

def _n(numero):
    """56070 -> '56.070' (separador de milhar brasileiro)."""
    return f"{numero:,}".replace(",", ".")


def validar(focos, malha):
    """Calcula os números do relatório de validação (RF-1.7)."""
    cod_ibge, em_borda = atribuir_municipios(focos, malha)
    nome_ibge = cod_ibge.map(malha.set_index("cod_ibge")["nome"])
    com_municipio = cod_ibge.notna()

    iguais = (nome_ibge[com_municipio].map(normalizar_texto)
              == focos.loc[com_municipio, "municipio_inpe"].map(normalizar_texto))
    discordancias = (
        pd.DataFrame({"inpe": focos.loc[com_municipio, "municipio_inpe"][~iguais],
                      "ibge": nome_ibge[com_municipio][~iguais]})
        .value_counts().head(10)
    )

    contagem = cod_ibge[com_municipio].value_counts()
    ranking = (pd.DataFrame({"cod_ibge": contagem.index, "focos": contagem.values})
               .assign(nome=lambda t: t["cod_ibge"].map(malha.set_index("cod_ibge")["nome"]))
               .sort_values(["focos", "cod_ibge"], ascending=[False, True]))

    return {
        "focos_validos": len(focos),
        "com_municipio": int(com_municipio.sum()),
        "sem_municipio": int((~com_municipio).sum()),
        "focos_sem_municipio": focos.loc[~com_municipio,
                                         ["foco_id", "lat", "lon", "data_utc", "municipio_inpe"]],
        "em_borda": em_borda,
        "concordantes": int(iguais.sum()),
        "concordancia_pct": 100 * iguais.mean() if len(iguais) else 0.0,
        "discordancias": discordancias,
        "top10": ranking.head(10),
        "municipios_com_focos": len(contagem),
        "municipios_sem_focos": sorted(set(malha["cod_ibge"]) - set(contagem.index)),
        "nomes": malha.set_index("cod_ibge")["nome"],
    }


def escrever_relatorio(caminho, ano, fonte, origem, total_lido, descartes, focos, malha,
                       corrigidas, resultado, sha_parquet):
    r = resultado
    linhas = [
        f"# Validação dos dados — focos do Pará {ano}",
        "",
        f"Gerado por `ingestao/preparar.py --ano {ano} --fonte {fonte}`. "
        "Os dados ficam fora do Git; este relatório é a prova de que fazem sentido (RF-1.7).",
        "",
        "## Origem",
        "",
        "| Arquivo | SHA-256 | URL |",
        "| --- | --- | --- |",
    ]
    for entrada in origem:
        linhas.append(f"| `{entrada['arquivo']}` | `{entrada['sha256'][:16]}…` | {entrada['url']} |")
    linhas += [
        "",
        f"Parquet gerado: `{sha_parquet}` (SHA-256; o mesmo em toda execução, RNF-1.1).",
        "",
        "## Focos",
        "",
        "| Item | Quantidade |",
        "| --- | ---: |",
        f"| Linhas lidas do CSV | {_n(total_lido)} |",
    ]
    for motivo, quantidade in descartes.items():
        linhas.append(f"| Descartadas: {motivo} | {_n(quantidade)} |")
    linhas += [
        f"| **Focos válidos (no Parquet)** | **{_n(r['focos_validos'])}** |",
        f"| Focos dentro de algum município do Pará | {_n(r['com_municipio'])} |",
        f"| Focos sem município (fora do Pará pela malha do IBGE) | {_n(r['sem_municipio'])} |",
        f"| Focos na divisa entre municípios (ficaram com o menor código) | {_n(r['em_borda'])} |",
        "",
        "## Período encontrado",
        "",
        f"- UTC: {focos['data_utc'].min():%Y-%m-%d %H:%M} a {focos['data_utc'].max():%Y-%m-%d %H:%M}",
        f"- Belém (America/Belem): {focos['data_local'].min():%Y-%m-%d %H:%M} a "
        f"{focos['data_local'].max():%Y-%m-%d %H:%M}",
        "",
        "## Malha municipal",
        "",
        f"- Municípios: {len(malha)} (esperado: 144)",
        f"- Geometrias corrigidas com `make_valid`: {corrigidas}",
        f"- CRS: EPSG:{malha.crs.to_epsg()}",
        f"- Municípios com pelo menos 1 foco: {r['municipios_com_focos']}; sem foco: "
        f"{len(r['municipios_sem_focos'])}"
        + (" (" + ", ".join(f"{c} {r['nomes'][c]}" for c in r["municipios_sem_focos"]) + ")"
           if r["municipios_sem_focos"] else ""),
        "",
        "## Concordância com a coluna `municipio` do INPE",
        "",
        "Compara o município achado pela geometria (malha do IBGE) com o nome que o INPE "
        "escreveu, sem acento e em minúsculas. Só para focos que caíram em algum município.",
        "",
        "- Concordantes: " + _n(r["concordantes"]) + " de " + _n(r["com_municipio"])
        + " (**" + f"{r['concordancia_pct']:.2f}".replace(".", ",") + "%**)",
        "",
    ]
    if 0 < r["sem_municipio"] <= 20:
        linhas += [
            "Focos que o INPE atribui ao Pará mas que não caem em nenhum polígono da malha "
            "(em geral, no litoral ou na divisa com outro estado):",
            "",
            "| foco_id | lat | lon | data (UTC) | Município no INPE |",
            "| --- | ---: | ---: | --- | --- |",
        ]
        for _, foco in r["focos_sem_municipio"].iterrows():
            linhas.append(f"| `{foco['foco_id']}` | {foco['lat']:.5f} | {foco['lon']:.5f} | "
                          f"{foco['data_utc']:%Y-%m-%d %H:%M} | {foco['municipio_inpe']} |")
        linhas.append("")
    if len(r["discordancias"]):
        linhas += [
            "Pares mais frequentes de discordância:",
            "",
            "| Município no INPE | Município pela geometria (IBGE) | Focos |",
            "| --- | --- | ---: |",
        ]
        for (inpe, ibge), quantidade in r["discordancias"].items():
            linhas.append(f"| {inpe} | {ibge} | {_n(quantidade)} |")
        linhas.append("")
    linhas += [
        "## 10 municípios com mais focos",
        "",
        "| # | Código IBGE | Município | Focos |",
        "| ---: | --- | --- | ---: |",
    ]
    for posicao, (_, linha) in enumerate(r["top10"].iterrows(), start=1):
        linhas.append(f"| {posicao} | {linha['cod_ibge']} | {linha['nome']} | {_n(linha['focos'])} |")
    linhas += [
        "",
        "## Para a equipe",
        "",
        "- [ ] Relatório lido (CA-1.6). Concordância acima de 95% ou diferença explicada no pull request.",
        "",
    ]
    with open(caminho, "w", encoding="utf-8") as arquivo:
        arquivo.write("\n".join(linhas))


# ---------- programa ----------

def caminho_csv_da_fonte(ano, fonte):
    url = baixar_focos.url_de(ano, fonte)
    caminho_zip = os.path.join(manifesto.PASTA_BRUTOS, url.rsplit("/", 1)[1])
    caminho_csv = caminho_zip[:-4] + ".csv"
    if not os.path.exists(caminho_csv):
        if not os.path.exists(caminho_zip):
            raise SystemExit(f"Falta {caminho_zip}. Rode antes: "
                             f".venv/bin/python -m ingestao.baixar_focos --ano {ano} --fonte {fonte}")
        caminho_csv = baixar_focos.extrair_csv(caminho_zip)
    return caminho_zip, caminho_csv


def escolher_fonte(ano):
    """'estado' se o zip do Pará daquele ano foi baixado; senão 'brasil'."""
    zip_estado = os.path.join(manifesto.PASTA_BRUTOS,
                              baixar_focos.url_de(ano, "estado").rsplit("/", 1)[1])
    return "estado" if os.path.exists(zip_estado) else "brasil"


def main():
    parser = argparse.ArgumentParser(description="Gera Parquet, GeoJSON e relatório de validação.")
    parser.add_argument("--ano", type=int, required=True)
    parser.add_argument("--fonte", choices=["auto", "estado", "brasil"], default="auto")
    args = parser.parse_args()

    fonte = escolher_fonte(args.ano) if args.fonte == "auto" else args.fonte
    caminho_zip, caminho_csv = caminho_csv_da_fonte(args.ano, fonte)

    print(f"Lendo {caminho_csv} (fonte {fonte})")
    focos, descartes, total_lido = ler_focos_csv(caminho_csv, filtrar_para=fonte != "estado")

    if not os.path.exists(baixar_malha.ARQUIVO_MALHA):
        raise SystemExit("Falta a malha. Rode antes: .venv/bin/python -m ingestao.baixar_malha")
    malha, corrigidas = baixar_malha.montar_malha()

    os.makedirs(PASTA_PROCESSADOS, exist_ok=True)
    caminho_parquet = os.path.join(PASTA_PROCESSADOS, f"focos_pa_{args.ano}.parquet")
    focos.to_parquet(caminho_parquet, index=False)
    caminho_malha = os.path.join(PASTA_PROCESSADOS, "municipios_pa.geojson")
    malha.to_file(caminho_malha, driver="GeoJSON")
    sha_parquet = manifesto.sha256_de(caminho_parquet)
    print(f"Gravado {caminho_parquet} ({len(focos)} focos, SHA-256 {sha_parquet})")
    print(f"Gravado {caminho_malha} ({len(malha)} municípios)")

    print("Atribuindo cada foco a um município (só para validar)...")
    resultado = validar(focos, malha)

    registros = manifesto.ler()
    origem = [registros[os.path.basename(c)] for c in
              (caminho_zip, baixar_malha.ARQUIVO_MALHA, baixar_malha.ARQUIVO_LOCALIDADES)
              if os.path.basename(c) in registros]
    os.makedirs(PASTA_MEDICOES, exist_ok=True)
    caminho_relatorio = os.path.join(PASTA_MEDICOES, f"validacao_dados_{args.ano}.md")
    escrever_relatorio(caminho_relatorio, args.ano, fonte, origem, total_lido, descartes,
                       focos, malha, corrigidas, resultado, sha_parquet)
    print(f"Gravado {caminho_relatorio}")
    print(f"Concordância com o INPE: {resultado['concordancia_pct']:.2f}% · "
          f"sem município: {resultado['sem_municipio']} · na divisa: {resultado['em_borda']}")


if __name__ == "__main__":
    main()
