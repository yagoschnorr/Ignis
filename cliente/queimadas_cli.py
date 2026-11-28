"""Cliente de linha de comando da API Ignis (RF-3.9).

Uso:
    export QUEIMADAS_URL=http://localhost:8000      # padrão; na Fase 5, o DNS do ALB
    python -m cliente.queimadas_cli enviar --inicio 2024-01-01 --fim 2024-12-31
    python -m cliente.queimadas_cli enviar --inicio 2024-01-01 --fim 2024-12-31 --repetir 3
    python -m cliente.queimadas_cli acompanhar <pedido_id>
    python -m cliente.queimadas_cli baixar <pedido_id> --destino resultados/

Prazos e tentativas (C-8): conexão 3 s, leitura 10 s; 4 tentativas no total,
com espera de 0,5 s, 1 s e 2 s mais uma variação aleatória de até 50%.
Repete só em erro de rede, timeout, 5xx e 429. Nunca em outro 4xx: um 409 ou
422 vai dar a mesma resposta de novo.

A Idempotency-Key é gerada uma vez por envio e é a MESMA em todas as
tentativas e em todas as repetições de --repetir: o servidor cria um pedido só.
"""

import argparse
import os
import random
import sys
import time
import uuid

import httpx

URL_PADRAO = "http://localhost:8000"
PRAZOS = httpx.Timeout(connect=3.0, read=10.0, write=10.0, pool=3.0)
TENTATIVAS = 4
ESPERAS_S = (0.5, 1.0, 2.0)   # antes da 2ª, 3ª e 4ª tentativa
STATUS_FINAIS = ("CONCLUIDO", "FALHOU")


def deve_repetir(resposta):
    return resposta.status_code >= 500 or resposta.status_code == 429


def requisitar(http, metodo, url, dormir=time.sleep, sortear=random.random, **argumentos):
    """Faz a requisição com até 4 tentativas. Devolve a última resposta.

    Se a última tentativa também der erro de rede, a exceção do httpx sobe.
    `dormir` e `sortear` existem para os testes não esperarem de verdade.
    """
    for tentativa in range(1, TENTATIVAS + 1):
        try:
            resposta = http.request(metodo, url, **argumentos)
        except httpx.TransportError as erro:   # conexão recusada, timeout, DNS...
            if tentativa == TENTATIVAS:
                raise
            motivo = type(erro).__name__
        else:
            if not deve_repetir(resposta) or tentativa == TENTATIVAS:
                return resposta
            motivo = f"HTTP {resposta.status_code}"

        # Variação aleatória: vários clientes não repetem todos no mesmo instante.
        espera = ESPERAS_S[tentativa - 1] * (1 + 0.5 * sortear())
        print(f"  tentativa {tentativa} falhou ({motivo}); nova tentativa em {espera:.2f} s",
              file=sys.stderr)
        dormir(espera)


def _erro(resposta):
    """Texto do erro no formato de C-6 ({"codigo", "detalhe"})."""
    try:
        corpo = resposta.json()
        return f"{corpo.get('codigo')}: {corpo.get('detalhe')}"
    except ValueError:
        return resposta.text[:200]


def enviar(http, inicio, fim, satelite, repetir, chave=None, dormir=time.sleep):
    """Envia o pedido `repetir` vezes com a mesma chave. Devolve 0 se todas deram 2xx."""
    chave = chave or str(uuid.uuid4())
    corpo = {"data_inicio": inicio, "data_fim": fim, "satelite": satelite}
    print(f"Idempotency-Key: {chave}")
    codigo_saida = 0
    for vez in range(1, repetir + 1):
        resposta = requisitar(http, "POST", "/relatorios", json=corpo,
                              headers={"Idempotency-Key": chave}, dormir=dormir)
        if resposta.status_code in (200, 202):
            pedido = resposta.json()
            print(f"envio {vez}: HTTP {resposta.status_code} pedido_id={pedido['pedido_id']} "
                  f"status={pedido['status']}")
        else:
            print(f"envio {vez}: HTTP {resposta.status_code} {_erro(resposta)}")
            codigo_saida = 1
    return codigo_saida


def acompanhar(http, pedido_id, intervalo_s=2.0, max_espera_s=600.0, dormir=time.sleep):
    """Consulta a situação até o pedido terminar (CONCLUIDO ou FALHOU)."""
    limite = time.monotonic() + max_espera_s
    ultimo = None
    while True:
        resposta = requisitar(http, "GET", f"/relatorios/{pedido_id}", dormir=dormir)
        if resposta.status_code != 200:
            print(f"HTTP {resposta.status_code} {_erro(resposta)}")
            return 1
        pedido = resposta.json()
        progresso = pedido["progresso"]
        linha = f"{pedido['status']}: {progresso['concluidos']}/{progresso['total']} municípios"
        if linha != ultimo:   # imprime só quando muda
            print(linha)
            ultimo = linha
        if pedido["status"] in STATUS_FINAIS:
            if pedido.get("duracao_s") is not None:
                print(f"Duração: {pedido['duracao_s']} s")
            return 0 if pedido["status"] == "CONCLUIDO" else 1
        if time.monotonic() > limite:
            print(f"Desisti depois de {max_espera_s:.0f} s; o pedido continua no servidor.")
            return 1
        dormir(intervalo_s)


def _baixar_arquivo(http, url, caminho, dormir):
    resposta = requisitar(http, "GET", url, dormir=dormir)
    resposta.raise_for_status()
    os.makedirs(os.path.dirname(caminho) or ".", exist_ok=True)
    with open(caminho, "wb") as arquivo:
        arquivo.write(resposta.content)
    print(f"  {caminho}")


def baixar(http, pedido_id, destino, dormir=time.sleep):
    """Baixa o resultado (C-6.3): CSV, JSON, mapa do Pará e mapas dos municípios."""
    resposta = requisitar(http, "GET", f"/relatorios/{pedido_id}/resultado", dormir=dormir)
    if resposta.status_code != 200:
        print(f"HTTP {resposta.status_code} {_erro(resposta)}")
        return 1
    resultado = resposta.json()
    pasta = os.path.join(destino, pedido_id)
    print(f"Baixando em {pasta}/ (links valem até {resultado['links_expiram_em']}):")
    links = resultado["links"]
    _baixar_arquivo(http, links["csv"], os.path.join(pasta, "resumo.csv"), dormir)
    _baixar_arquivo(http, links["json"], os.path.join(pasta, "resumo.json"), dormir)
    _baixar_arquivo(http, links["mapa_para"], os.path.join(pasta, "mapa_para.png"), dormir)
    for municipio in resultado["municipios"]:
        _baixar_arquivo(http, municipio["mapa_url"],
                        os.path.join(pasta, "municipios", f"{municipio['cod_ibge']}.png"), dormir)
    print(f"Total de focos: {resultado['total_focos']}")
    return 0


def main(argv=None):
    parser = argparse.ArgumentParser(description="Cliente da API Ignis (focos de queimada no Pará).")
    comandos = parser.add_subparsers(dest="comando", required=True)

    p_enviar = comandos.add_parser("enviar", help="cria um pedido de relatório")
    p_enviar.add_argument("--inicio", required=True, help="data inicial AAAA-MM-DD (horário de Belém)")
    p_enviar.add_argument("--fim", required=True, help="data final AAAA-MM-DD, inclusiva")
    p_enviar.add_argument("--satelite", default="referencia")
    p_enviar.add_argument("--repetir", type=int, default=1,
                          help="reenvia N vezes com a MESMA Idempotency-Key")
    p_enviar.add_argument("--chave", help="usa esta Idempotency-Key em vez de gerar uma")

    p_acompanhar = comandos.add_parser("acompanhar", help="mostra o progresso até o fim")
    p_acompanhar.add_argument("pedido_id")
    p_acompanhar.add_argument("--intervalo", type=float, default=2.0, help="segundos entre consultas")
    p_acompanhar.add_argument("--max-espera", type=float, default=600.0, help="desiste depois de N s")

    p_baixar = comandos.add_parser("baixar", help="baixa os arquivos de um pedido concluído")
    p_baixar.add_argument("pedido_id")
    p_baixar.add_argument("--destino", default="resultados")

    args = parser.parse_args(argv)
    url_base = os.environ.get("QUEIMADAS_URL", URL_PADRAO)

    try:
        with httpx.Client(base_url=url_base, timeout=PRAZOS) as http:
            if args.comando == "enviar":
                if args.repetir < 1:
                    parser.error("--repetir precisa ser 1 ou mais")
                return enviar(http, args.inicio, args.fim, args.satelite, args.repetir, args.chave)
            if args.comando == "acompanhar":
                return acompanhar(http, args.pedido_id, args.intervalo, args.max_espera)
            return baixar(http, args.pedido_id, args.destino)
    except httpx.TransportError as erro:
        print(f"ERRO: a API em {url_base} não respondeu depois de {TENTATIVAS} tentativas "
              f"({type(erro).__name__}).", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
