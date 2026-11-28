"""Núcleo do processamento: conta os focos de UM município e desenha o mapa (Fase 2).

processar_municipio é uma função "pura": recebe os dados prontos (focos e malha já
carregados na memória) e devolve um dicionário. Não acessa rede, AWS nem disco.
Por isso pode rodar em qualquer processo, em qualquer ordem, e sempre dá o mesmo
total para o mesmo município e período (RNF-2.2).

Regra de pertencimento (RF-2.2): o foco pertence ao município cujo polígono o
cobre, com a borda incluída. Se o foco está exatamente na divisa e um município
com código IBGE MENOR também o cobre, ele conta só para o de menor código.
Assim nenhum foco é contado duas vezes e nenhum foco de divisa se perde.
"""

import io
import time
from datetime import datetime

import matplotlib

matplotlib.use("Agg")  # desenha só em memória, sem janela (servidor não tem tela)

import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402
import shapely  # noqa: E402
from matplotlib.figure import Figure  # noqa: E402
from matplotlib.patches import PathPatch  # noqa: E402
from matplotlib.path import Path  # noqa: E402
from shapely.geometry.polygon import orient  # noqa: E402

CREDITO = "Dados: Programa Queimadas/INPE · Malha: IBGE"
TAMANHO_FIGURA_POL = (6, 6)  # polegadas; pixels = polegadas × DPI
PONTOS_GRADE_DENSIDADE = 200  # a grade da densidade tem 200 × 200 células
# A densidade é calculada em blocos para não estourar a memória. Cada bloco cria
# várias matrizes de 40.000 células × FOCOS_POR_BLOCO números. Com 500, o pico
# passava de 700 MB por processo e a t3.small (2 GB) matava consumidores. Com
# 100, o pico fica perto de 250 MB, a conta é a mesma e ainda é mais rápida
# (matrizes menores cabem no cache do processador). Medição em D-5.5.
FOCOS_POR_BLOCO = 100


# ---------- contagem ----------

def _limites_do_periodo(data_inicio, data_fim):
    """'2024-01-01', '2024-01-31' -> [2024-01-01 00:00, 2024-02-01 00:00) no horário de Belém.

    Usar "menor que o dia seguinte" é o mesmo que "até 23:59:59.999 do último dia"
    (RF-2.3), sem depender de quantas casas decimais o horário tem.
    """
    inicio = pd.Timestamp(data_inicio)
    fim_exclusivo = pd.Timestamp(data_fim) + pd.Timedelta(days=1)
    return inicio, fim_exclusivo


def selecionar_focos(cod_ibge, data_inicio, data_fim, focos, malha):
    """Devolve só os focos do município e do período (as linhas de `focos` que contam)."""
    municipio = malha.loc[malha["cod_ibge"] == cod_ibge]
    if len(municipio) != 1:
        raise ValueError(f"município {cod_ibge} não está na malha")
    poligono = municipio.geometry.iloc[0]

    # Etapa 1 (barata): período em data_local e retângulo envolvente do município.
    inicio, fim_exclusivo = _limites_do_periodo(data_inicio, data_fim)
    xmin, ymin, xmax, ymax = poligono.bounds
    candidatos = focos[
        (focos["data_local"] >= inicio) & (focos["data_local"] < fim_exclusivo)
        & focos["lon"].between(xmin, xmax) & focos["lat"].between(ymin, ymax)
    ]
    if candidatos.empty:
        return candidatos

    # Etapa 2 (cara): ponto em polígono vetorizado. "covers" inclui a borda.
    pontos = shapely.points(candidatos["lon"].to_numpy(), candidatos["lat"].to_numpy())
    shapely.prepare(poligono)  # índice interno: acelera muitos testes no mesmo polígono
    dentro = shapely.covers(poligono, pontos)

    # Regra da divisa: foco exatamente na borda fica com o MENOR código que o cobre.
    na_borda = dentro & shapely.intersects(poligono.boundary, pontos)
    if na_borda.any():
        menores = malha[malha["cod_ibge"] < cod_ibge]
        for posicao in np.flatnonzero(na_borda):
            if menores.geometry.covers(pontos[posicao]).any():
                dentro[posicao] = False  # um município de código menor fica com ele

    return candidatos[dentro]


def _meses_do_periodo(data_inicio, data_fim):
    """Todos os meses do período, em ordem: '2024-01', '2024-02', ..."""
    meses = pd.period_range(pd.Timestamp(data_inicio), pd.Timestamp(data_fim), freq="M")
    return [str(mes) for mes in meses]


# ---------- mapa ----------

def _densidade(lon, lat, limites):
    """Densidade de focos (KDE gaussiana) numa grade sobre o município.

    É trabalho de CPU de verdade (soma de uma gaussiana por foco em cada célula),
    usado para calibrar a duração da tarefa (RF-2.5). Largura de banda pela regra de Scott.
    """
    xmin, ymin, xmax, ymax = limites
    gx, gy = np.meshgrid(np.linspace(xmin, xmax, PONTOS_GRADE_DENSIDADE),
                         np.linspace(ymin, ymax, PONTOS_GRADE_DENSIDADE))
    grade = np.column_stack([gx.ravel(), gy.ravel()])
    n = len(lon)
    banda = n ** (-1 / 6)  # regra de Scott para 2 dimensões
    sx = max(np.std(lon) * banda, 1e-3)
    sy = max(np.std(lat) * banda, 1e-3)

    soma = np.zeros(len(grade))
    for inicio in range(0, n, FOCOS_POR_BLOCO):
        bx = lon[inicio:inicio + FOCOS_POR_BLOCO]
        by = lat[inicio:inicio + FOCOS_POR_BLOCO]
        dx = (grade[:, 0:1] - bx) / sx
        dy = (grade[:, 1:2] - by) / sy
        soma += np.exp(-0.5 * (dx * dx + dy * dy)).sum(axis=1)
    return gx, gy, soma.reshape(gx.shape)


def _formatar_data(texto):
    return datetime.strptime(texto, "%Y-%m-%d").strftime("%d/%m/%Y")


def _caminho_do_poligono(poligono):
    """Converte o polígono (ou multipolígono, com furos) num único caminho do matplotlib.

    orient() deixa o contorno externo no sentido anti-horário e os furos no horário,
    para o matplotlib saber o que é furo na hora de pintar.
    """
    aneis = []
    for parte in getattr(poligono, "geoms", [poligono]):  # Polygon ou MultiPolygon
        parte = orient(parte)
        for anel in [parte.exterior, *parte.interiors]:
            aneis.append(Path(np.asarray(anel.coords)[:, :2], closed=True))
    return Path.make_compound_path(*aneis)


def desenhar_mapa(poligono, nome, data_inicio, data_fim, lon, lat, dpi, densidade):
    """Devolve os bytes do PNG do município (RF-2.5)."""
    # Figure direto (sem pyplot): não há estado global, então é seguro em qualquer processo.
    figura = Figure(figsize=TAMANHO_FIGURA_POL)
    eixo = figura.add_subplot()

    contorno = PathPatch(_caminho_do_poligono(poligono), facecolor="#f2efe9",
                         edgecolor="#333333", linewidth=0.8, zorder=1)
    eixo.add_patch(contorno)
    xmin, ymin, xmax, ymax = poligono.bounds
    margem = 0.03 * max(xmax - xmin, ymax - ymin)  # 3% de folga para o contorno não encostar
    eixo.set_xlim(xmin - margem, xmax + margem)
    eixo.set_ylim(ymin - margem, ymax + margem)

    if densidade and len(lon) >= 2:
        gx, gy, z = _densidade(lon, lat, poligono.bounds)
        # Níveis a partir de 5% do máximo: abaixo disso fica transparente.
        niveis = np.linspace(0.05 * z.max(), z.max(), 10)
        manchas = eixo.contourf(gx, gy, z, levels=niveis, cmap="YlOrRd", alpha=0.6, zorder=2)
        manchas.set_clip_path(contorno)  # só dentro do município

    total = len(lon)
    if total:
        eixo.scatter(lon, lat, s=4, color="#d62d20", alpha=0.7, linewidths=0, zorder=3)
    else:
        eixo.text(0.5, 0.5, "Nenhum foco no período", transform=eixo.transAxes,
                  ha="center", va="center", fontsize=12, color="#555555", zorder=4,
                  bbox={"facecolor": "white", "edgecolor": "#999999", "boxstyle": "round"})

    eixo.set_aspect("equal")
    eixo.set_xticks([])
    eixo.set_yticks([])
    rotulo_focos = "1 foco" if total == 1 else f"{total:,} focos".replace(",", ".")
    eixo.set_title(f"{nome}\n{_formatar_data(data_inicio)} a {_formatar_data(data_fim)}"
                   f" · {rotulo_focos}", fontsize=11)
    figura.text(0.01, 0.01, CREDITO, fontsize=7, color="#666666")

    saida = io.BytesIO()
    figura.savefig(saida, format="png", dpi=dpi)
    return saida.getvalue()


# ---------- função principal ----------

def processar_municipio(cod_ibge, data_inicio, data_fim, focos, malha, dpi=150, densidade=False):
    """Conta os focos de um município num período e desenha o mapa (RF-2.1).

    cod_ibge     texto de 7 dígitos, ex.: "1507300"
    data_inicio  "AAAA-MM-DD", horário de Belém, inclusiva
    data_fim     "AAAA-MM-DD", horário de Belém, inclusiva
    focos        DataFrame no esquema C-10 (colunas lat, lon, data_local, bioma)
    malha        GeoDataFrame com cod_ibge, nome e geometry (EPSG:4326)
    dpi          resolução do PNG (DPI_MAPA, C-7)
    densidade    True desenha a camada KDE (CAMADA_DENSIDADE, C-7)
    """
    comeco = time.perf_counter()

    selecionados = selecionar_focos(cod_ibge, data_inicio, data_fim, focos, malha)
    municipio = malha.loc[malha["cod_ibge"] == cod_ibge].iloc[0]

    por_mes = dict.fromkeys(_meses_do_periodo(data_inicio, data_fim), 0)
    for mes, quantidade in selecionados["data_local"].dt.strftime("%Y-%m").value_counts().items():
        por_mes[mes] = int(quantidade)

    por_bioma = {str(bioma): int(quantidade)
                 for bioma, quantidade in selecionados["bioma"].dropna().value_counts().items()}

    png = desenhar_mapa(municipio.geometry, municipio["nome"], data_inicio, data_fim,
                        selecionados["lon"].to_numpy(), selecionados["lat"].to_numpy(),
                        dpi, densidade)

    return {
        "cod_ibge": cod_ibge,
        "nome": municipio["nome"],
        "total_focos": len(selecionados),
        "focos_por_mes": por_mes,
        "focos_por_bioma": dict(sorted(por_bioma.items())),
        "png": png,
        "duracao_ms": int((time.perf_counter() - comeco) * 1000),
    }
