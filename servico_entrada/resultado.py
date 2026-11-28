"""GET /relatorios/{id}/resultado (C-6.3) e GET /relatorios/{id}/mapa (C-6.5).

A API lê do S3 só o resumo.json cuja chave recebeu no evento pedido_consolidado
(campo chaves_resultado do pedido, C-1). Os arquivos chegam ao usuário por links
pré-assinados: o bucket continua privado e cada link vale LINK_EXPIRA_S (900 s).

Gerar um link pré-assinado não chama a AWS: o boto3 assina a URL localmente
com as credenciais do papel. Por isso os 144 links saem rápido.
"""

import json
from datetime import datetime, timedelta, timezone

from comum.dynamo import para_json
from comum.tempo import instante_utc, ler_instante
from servico_entrada import pedidos
from servico_entrada.erros import ErroDaApi


def link(s3, bucket, chave, validade_s, nome_arquivo=None):
    """Link pré-assinado de leitura. Com `nome_arquivo`, o navegador baixa com esse
    nome (ResponseContentDisposition: o S3 devolve o cabeçalho Content-Disposition)."""
    parametros = {"Bucket": bucket, "Key": chave}
    if nome_arquivo:
        parametros["ResponseContentDisposition"] = f'attachment; filename="{nome_arquivo}"'
    return s3.generate_presigned_url("get_object", Params=parametros, ExpiresIn=validade_s)


def montar_resultado(s3, cfg, pedido):
    """Resposta de C-6.3 para um pedido CONCLUIDO."""
    if pedido["status"] != "CONCLUIDO":
        raise ErroDaApi(409, "pedido_nao_concluido",
                        f"O pedido está em {pedido['status']}; o resultado sai quando estiver CONCLUIDO.")

    chaves = pedido["chaves_resultado"]
    objeto = s3.get_object(Bucket=cfg.bucket_processamento, Key=chaves["resumo_json"])
    resumo = json.loads(objeto["Body"].read())

    validade = cfg.link_expira_s
    expira_em = instante_utc(datetime.now(timezone.utc) + timedelta(seconds=validade))
    duracao_s = round((ler_instante(pedido["concluido_em"])
                       - ler_instante(pedido["criado_em"])).total_seconds(), 1)

    # Nomes dos arquivos baixados (handoff 5.3): ignis-<id curto>-<início>-<fim>.csv etc.
    base = f"ignis-{pedido['pedido_id'][:4]}"
    bucket = cfg.bucket_processamento
    return {
        "pedido_id": pedido["pedido_id"],
        "data_inicio": pedido["data_inicio"],
        "data_fim": pedido["data_fim"],
        "duracao_s": duracao_s,
        "total_focos": resumo["total_focos"],
        "municipios_com_focos": resumo["municipios_com_focos"],
        # O resumo já vem do que tem mais focos para o que tem menos (C-6.4).
        "municipios": [
            {"cod_ibge": m["cod_ibge"], "nome": m["nome"], "total_focos": m["total_focos"],
             "focos_por_mes": m["focos_por_mes"],
             "mapa_url": link(s3, bucket, m["png_chave"], validade, f"{base}-{m['cod_ibge']}.png")}
            for m in resumo["municipios"]
        ],
        "links": {
            "csv": link(s3, bucket, chaves["resumo_csv"], validade,
                        f"{base}-{pedido['data_inicio']}-{pedido['data_fim']}.csv"),
            "json": link(s3, bucket, chaves["resumo_json"], validade, f"{base}-resumo.json"),
            "mapa_para": link(s3, bucket, chaves["mapa_para"], validade, f"{base}-para.png"),
        },
        "links_expiram_em": expira_em,
    }


def obter(dynamodb, s3, cfg, pedido_id):
    pedido = None
    if pedidos.PADRAO_PEDIDO_ID.fullmatch(pedido_id):
        pedido = pedidos.ler_pedido(dynamodb, cfg.tabela_pedidos, pedido_id)   # leitura forte
    if pedido is None:
        raise ErroDaApi(404, "pedido_nao_encontrado", f"Não existe pedido {pedido_id}.")
    return montar_resultado(s3, cfg, para_json(pedido))


def montar_mapa(s3, cfg, pedido):
    """Resposta de C-6.5: links dos dois GeoJSON gravados na consolidação (4B.2)."""
    if pedido["status"] != "CONCLUIDO":
        raise ErroDaApi(409, "pedido_nao_concluido",
                        f"O pedido está em {pedido['status']}; o mapa sai quando estiver CONCLUIDO.")
    chaves = pedido["chaves_resultado"]
    if "municipios_geojson" not in chaves or "focos_geojson" not in chaves:
        # Pedido consolidado antes da 4B.2: não tem os GeoJSON.
        raise ErroDaApi(404, "mapa_indisponivel",
                        "Este pedido foi consolidado sem os arquivos do mapa. Gere um pedido novo.")
    validade = cfg.link_expira_s
    return {
        "pedido_id": pedido["pedido_id"],
        "municipios_geojson_url": link(s3, cfg.bucket_processamento, chaves["municipios_geojson"], validade),
        "focos_geojson_url": link(s3, cfg.bucket_processamento, chaves["focos_geojson"], validade),
        "links_expiram_em": instante_utc(datetime.now(timezone.utc) + timedelta(seconds=validade)),
    }


def obter_mapa(dynamodb, s3, cfg, pedido_id):
    pedido = None
    if pedidos.PADRAO_PEDIDO_ID.fullmatch(pedido_id):
        pedido = pedidos.ler_pedido(dynamodb, cfg.tabela_pedidos, pedido_id)   # leitura forte
    if pedido is None:
        raise ErroDaApi(404, "pedido_nao_encontrado", f"Não existe pedido {pedido_id}.")
    return montar_mapa(s3, cfg, para_json(pedido))
