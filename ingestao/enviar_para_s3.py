"""Envia os dados preparados para o bucket de processamento (RF-3.3, chaves de C-5).

    dados/processados/focos_pa_<ano>.parquet  ->  s3://<bucket>/dados/focos/focos_pa_<ano>.parquet
    dados/processados/municipios_pa.geojson   ->  s3://<bucket>/dados/malha/municipios_pa.geojson
    dados/brutos/manifesto.json               ->  s3://<bucket>/dados/manifesto.json

Uso (na raiz, depois de scripts/implantar_dados.sh):
    set -a; source .env.local; set +a
    python -m ingestao.enviar_para_s3          ou   make enviar-dados

Não reenvia arquivo que já está no S3 com o mesmo conteúdo: compara o MD5 do
arquivo local com o ETag do objeto. Isso vale porque cada arquivo vai numa
única chamada PutObject; em envio multipart o ETag não seria o MD5.
"""

import glob
import hashlib
import os
import sys

from botocore.exceptions import ClientError

from comum import aws, config
from ingestao import manifesto

PASTA_PROCESSADOS = os.path.join("dados", "processados")

TIPOS = {
    ".parquet": "application/vnd.apache.parquet",
    ".geojson": "application/geo+json",
    ".json": "application/json",
}


def arquivos_para_enviar(pasta_processados=PASTA_PROCESSADOS,
                         caminho_manifesto=manifesto.CAMINHO_MANIFESTO):
    """Lista (caminho local, chave no S3) de tudo o que vai para dados/."""
    pares = []
    for caminho in sorted(glob.glob(os.path.join(pasta_processados, "focos_pa_*.parquet"))):
        pares.append((caminho, "dados/focos/" + os.path.basename(caminho)))
    malha = os.path.join(pasta_processados, "municipios_pa.geojson")
    if os.path.exists(malha):
        pares.append((malha, "dados/malha/municipios_pa.geojson"))
    if os.path.exists(caminho_manifesto):
        pares.append((caminho_manifesto, "dados/manifesto.json"))
    return pares


def md5_de(caminho):
    hash_md5 = hashlib.md5()
    with open(caminho, "rb") as arquivo:
        for pedaco in iter(lambda: arquivo.read(1024 * 1024), b""):
            hash_md5.update(pedaco)
    return hash_md5.hexdigest()


def etag_no_s3(s3, bucket, chave):
    """ETag do objeto (sem aspas) ou None se a chave não existe."""
    try:
        resposta = s3.head_object(Bucket=bucket, Key=chave)
    except ClientError as erro:
        if erro.response["Error"]["Code"] in ("404", "NoSuchKey", "NotFound"):
            return None
        raise
    return resposta["ETag"].strip('"')


def enviar(s3, bucket, pares):
    """Envia os arquivos que mudaram. Devolve (enviados, iguais)."""
    enviados, iguais = 0, 0
    for caminho, chave in pares:
        md5 = md5_de(caminho)
        if etag_no_s3(s3, bucket, chave) == md5:
            print(f"  igual   s3://{bucket}/{chave}")
            iguais += 1
            continue
        extensao = os.path.splitext(caminho)[1]
        with open(caminho, "rb") as arquivo:
            # Chave fixa: reenviar o mesmo arquivo é seguro (C-5).
            s3.put_object(
                Bucket=bucket,
                Key=chave,
                Body=arquivo,
                ContentType=TIPOS.get(extensao, "application/octet-stream"),
            )
        tamanho_mb = os.path.getsize(caminho) / 1024 / 1024
        print(f"  enviado s3://{bucket}/{chave} ({tamanho_mb:.1f} MB)")
        enviados += 1
    return enviados, iguais


def main():
    cfg = config.carregar()
    if not cfg.bucket_processamento:
        print("ERRO: BUCKET_PROCESSAMENTO vazio. Rode scripts/implantar_dados.sh e depois "
              "'set -a; source .env.local; set +a'.", file=sys.stderr)
        return 1

    pares = arquivos_para_enviar()
    if not any(chave == "dados/malha/municipios_pa.geojson" for _, chave in pares):
        print("ERRO: falta dados/processados/municipios_pa.geojson. Rode make ingestao antes.",
              file=sys.stderr)
        return 1

    print(f"Enviando {len(pares)} arquivos para s3://{cfg.bucket_processamento}/dados/")
    enviados, iguais = enviar(aws.cliente("s3"), cfg.bucket_processamento, pares)
    print(f"Pronto: {enviados} enviados, {iguais} já estavam iguais no S3.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
