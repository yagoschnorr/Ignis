"""Tarefa `consolidar`: junta os 144 resultados de um pedido (RF-4.5).

1. Query FORTE em resultados (C-9): vê inclusive o último item gravado.
2. Menos itens que municípios na malha? Levanta ResultadosIncompletos: a
   mensagem não é apagada e volta depois de 30 s. No 5º recebimento, o
   consumidor avisa a entrada com `consolidacao_falhou` (RF-4.4).
3. Com todos: grava resumo.json (C-6.4), resumo.csv, mapa_para.png e, para o
   mapa do front-end (4B.2), municipios_contagem.geojson e focos.geojson;
   copia o mapa para publico/ e envia `pedido_consolidado` com as chaves.

As chaves são fixas por pedido: consolidar duas vezes regrava os mesmos objetos.
"""

import csv
import io
import json

import numpy as np
from matplotlib import colormaps
from matplotlib.cm import ScalarMappable
from matplotlib.colors import PowerNorm
from matplotlib.figure import Figure
from matplotlib.patches import PathPatch

from comum import logs
from comum.dynamo import de_dynamo, para_dynamo, para_json
from comum.tempo import instante_utc
from servico_processamento import geojson
from servico_processamento.processamento import (
    CREDITO,
    _caminho_do_poligono,
    _formatar_data,
    _limites_do_periodo,
)


class ResultadosIncompletos(Exception):
    """Ainda faltam municípios do pedido na tabela de resultados."""


def ler_resultados_do_pedido(ctx, pedido_id):
    """Query com leitura forte de todos os itens do pedido (paginada)."""
    itens = []
    argumentos = {
        "TableName": ctx.cfg.tabela_resultados,
        "KeyConditionExpression": "pedido_id = :p",
        "ExpressionAttributeValues": para_dynamo({":p": pedido_id}),
        "ConsistentRead": True,
    }
    while True:
        resposta = ctx.dynamodb.query(**argumentos)
        itens.extend(para_json(de_dynamo(item)) for item in resposta.get("Items", []))
        if "LastEvaluatedKey" not in resposta:
            return itens
        argumentos["ExclusiveStartKey"] = resposta["LastEvaluatedKey"]


def montar_resumo(tarefa, itens, gerado_em):
    """resumo.json (C-6.4). Municípios do que tem mais focos para o que tem menos."""
    municipios = sorted(
        ({"cod_ibge": i["cod_ibge"], "nome": i["nome"], "total_focos": i["total_focos"],
          "focos_por_mes": i["focos_por_mes"], "png_chave": i["png_chave"]} for i in itens),
        key=lambda m: (-m["total_focos"], m["cod_ibge"]),
    )
    return {
        "versao": 1,
        "pedido_id": tarefa["pedido_id"],
        "data_inicio": tarefa["data_inicio"],
        "data_fim": tarefa["data_fim"],
        "satelite": tarefa["satelite"],
        "gerado_em": gerado_em,
        "total_focos": sum(m["total_focos"] for m in municipios),
        "municipios_com_focos": sum(1 for m in municipios if m["total_focos"] > 0),
        "focos_sem_municipio": 0,   # a consolidação só soma municípios (C-6.4)
        "municipios": municipios,
    }


def montar_csv(resumo):
    """resumo.csv (C-5): cod_ibge,nome,total_focos, ordenado por total decrescente."""
    saida = io.StringIO()
    escritor = csv.writer(saida, lineterminator="\n")
    escritor.writerow(["cod_ibge", "nome", "total_focos"])
    for municipio in resumo["municipios"]:
        escritor.writerow([municipio["cod_ibge"], municipio["nome"], municipio["total_focos"]])
    return saida.getvalue().encode("utf-8")


def desenhar_mapa_para(malha, totais, data_inicio, data_fim, total, dpi):
    """Mapa coroplético do Pará: cada município pintado pelo número de focos."""
    figura = Figure(figsize=(8, 8))
    eixo = figura.add_subplot()
    cores = colormaps["YlOrRd"]
    # Escala de raiz quadrada (gamma 0,5): sem ela, poucos municípios com muitos
    # focos ficariam vermelhos e todo o resto quase branco.
    maximo = max(max(totais.values(), default=0), 1)
    escala = PowerNorm(gamma=0.5, vmin=0, vmax=maximo)

    for linha in malha.itertuples():
        quantidade = totais.get(linha.cod_ibge, 0)
        cor = "#f2efe9" if quantidade == 0 else cores(escala(quantidade))
        eixo.add_patch(PathPatch(_caminho_do_poligono(linha.geometry), facecolor=cor,
                                 edgecolor="#555555", linewidth=0.3))

    xmin, ymin, xmax, ymax = malha.total_bounds
    margem = 0.03 * max(xmax - xmin, ymax - ymin)
    eixo.set_xlim(xmin - margem, xmax + margem)
    eixo.set_ylim(ymin - margem, ymax + margem)
    eixo.set_aspect("equal")
    eixo.set_xticks([])
    eixo.set_yticks([])

    barra = figura.colorbar(ScalarMappable(norm=escala, cmap=cores), ax=eixo, shrink=0.6)
    barra.set_label("Focos no município")
    barra.set_ticks(np.unique(np.round(np.linspace(0, 1, 5) ** 2 * maximo)).astype(int))

    rotulo = f"{total:,} focos".replace(",", ".")
    eixo.set_title(f"Focos de queimada no Pará\n{_formatar_data(data_inicio)} a "
                   f"{_formatar_data(data_fim)} · {rotulo}", fontsize=12)
    figura.text(0.01, 0.01, CREDITO, fontsize=7, color="#666666")

    saida = io.BytesIO()
    figura.savefig(saida, format="png", dpi=dpi)
    return saida.getvalue()


def focos_do_pedido(ctx, tarefa):
    """Focos do período com o código do município (só os que caem no Pará).

    Mesma seleção da contagem: data_local em [início, fim + 1 dia) e a regra da
    divisa de RF-2.2. Por isso a contagem por município deste arquivo bate com
    os totais de `resultados`.
    """
    focos = ctx.dados.focos_do_periodo(tarefa["data_inicio"], tarefa["data_fim"])
    inicio, fim_exclusivo = _limites_do_periodo(tarefa["data_inicio"], tarefa["data_fim"])
    no_periodo = focos[(focos["data_local"] >= inicio) & (focos["data_local"] < fim_exclusivo)]
    codigos = geojson.atribuir_municipios(no_periodo, ctx.dados.malha)
    dentro = codigos.notna()
    return no_periodo[dentro], codigos[dentro]


def gravar_geojson(ctx, chave, dicionario):
    """GeoJSON comprimido com gzip: o navegador descomprime sozinho (Content-Encoding)."""
    ctx.s3.put_object(Bucket=ctx.cfg.bucket_processamento, Key=chave, Body=geojson.comprimido(dicionario),
                      ContentType="application/geo+json", ContentEncoding="gzip")


def consolidar(ctx, tarefa, enviar_evento):
    """Tarefa `consolidar`. Devolve True quando terminou (a mensagem pode ser apagada)."""
    pedido_id = tarefa["pedido_id"]
    esperado = len(ctx.dados.malha)
    itens = ler_resultados_do_pedido(ctx, pedido_id)
    if len(itens) < esperado:
        raise ResultadosIncompletos(f"faltam {esperado - len(itens)} resultados")

    bucket = ctx.cfg.bucket_processamento
    prefixo = f"resultados/{pedido_id}"
    chaves = {
        "resumo_json": f"{prefixo}/resumo.json",
        "resumo_csv": f"{prefixo}/resumo.csv",
        "mapa_para": f"{prefixo}/mapa_para.png",
        "municipios_geojson": f"{prefixo}/municipios_contagem.geojson",   # 4B.2
        "focos_geojson": f"{prefixo}/focos.geojson",                     # 4B.2
    }
    concluido_em = instante_utc()
    resumo = montar_resumo(tarefa, itens, concluido_em)
    mapa = desenhar_mapa_para(ctx.dados.malha, {m["cod_ibge"]: m["total_focos"] for m in resumo["municipios"]},
                              tarefa["data_inicio"], tarefa["data_fim"], resumo["total_focos"],
                              ctx.cfg.dpi_mapa)

    ctx.s3.put_object(Bucket=bucket, Key=chaves["resumo_json"], ContentType="application/json",
                      Body=json.dumps(resumo, ensure_ascii=False, indent=2).encode("utf-8"))
    ctx.s3.put_object(Bucket=bucket, Key=chaves["resumo_csv"], Body=montar_csv(resumo),
                      ContentType="text/csv; charset=utf-8")
    ctx.s3.put_object(Bucket=bucket, Key=chaves["mapa_para"], Body=mapa, ContentType="image/png")

    # GeoJSON do mapa do front-end (RF-4B2.2).
    totais = {m["cod_ibge"]: m["total_focos"] for m in resumo["municipios"]}
    gravar_geojson(ctx, chaves["municipios_geojson"], geojson.malha_geojson(ctx.dados.malha_simplificada(), totais))
    focos, codigos = focos_do_pedido(ctx, tarefa)
    if len(focos) != resumo["total_focos"]:
        # Não deveria acontecer: a regra é a mesma da contagem. Fica no log para conferência.
        logs.registrar("focos_geojson_diverge", nivel="warning", pedido_id=pedido_id,
                       focos_geojson=len(focos), total_focos=resumo["total_focos"])
    gravar_geojson(ctx, chaves["focos_geojson"], geojson.focos_geojson(focos, codigos))

    # Mapa público (C-5): primeiro o PNG, depois o JSON que aponta para ele.
    ctx.s3.put_object(Bucket=bucket, Key="publico/mapa_atual.png", Body=mapa, ContentType="image/png")
    publico = {"versao": 1, "pedido_id": pedido_id, "data_inicio": tarefa["data_inicio"],
               "data_fim": tarefa["data_fim"], "concluido_em": concluido_em,
               # Para o cartão da tela 1 (C-6.7), sem a API precisar abrir o resumo.
               "total_focos": resumo["total_focos"],
               "municipios_com_focos": resumo["municipios_com_focos"],
               "chaves": chaves}
    ctx.s3.put_object(Bucket=bucket, Key="publico/mapa_atual.json", ContentType="application/json",
                      Body=json.dumps(publico, ensure_ascii=False).encode("utf-8"))

    enviar_evento(ctx, {
        "versao": 1,
        "tipo": "pedido_consolidado",
        "pedido_id": pedido_id,
        "total_focos": resumo["total_focos"],
        "municipios_com_focos": resumo["municipios_com_focos"],
        "concluido_em": concluido_em,
        "chaves": chaves,
    })
    logs.registrar("consolidado", pedido_id=pedido_id, total_focos=resumo["total_focos"],
                   municipios=len(itens), instancia_id=ctx.cfg.instancia_id, pid=ctx.pid)
    return True
