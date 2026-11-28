"""Serviço de entrada: API REST de pedidos (FastAPI, contrato C-6).

Rodar localmente contra a stack de dados real (Fase 3):
    set -a; source .env.local; set +a
    python -m uvicorn servico_entrada.app:app --port 8000 --no-access-log
    (ou: make api)

Endpoints: POST /relatorios, GET /relatorios/{id}, GET /relatorios/{id}/resultado,
GET /relatorios/{id}/mapa, GET /relatorios, GET /mapa-publico e GET /saude, e o
build do front-end em / (servico_entrada/front.py, C-6.9). Os eventos do processamento são
tratados por outro processo, servico_entrada/consumidor_eventos.py (Fase 4).

Ao iniciar, a API carrega a configuração e lê do S3 a lista dos 144
municípios (RF-3.6). Se algo faltar, ela não sobe: melhor falhar na hora do
que aceitar pedidos que não podem ser processados.

As funções dos endpoints são `def` (e não `async def`): a FastAPI roda cada
uma numa thread separada, então uma chamada lenta ao DynamoDB não trava as
outras requisições, nem o /saude que o ALB consulta.
"""

import time
from contextlib import asynccontextmanager

from fastapi import Body, FastAPI, Header, Query, Request
from fastapi.responses import JSONResponse

from comum import aws, config, logs
from servico_entrada import front, mapa_publico, pedidos, publicacao, resultado
from servico_entrada.erros import ErroDaApi, registrar_tratadores


@asynccontextmanager
async def ciclo_de_vida(app: FastAPI):
    cfg = config.carregar()
    faltando = [nome for nome, valor in (("FILA_TAREFAS_URL", cfg.fila_tarefas_url),
                                         ("BUCKET_PROCESSAMENTO", cfg.bucket_processamento))
                if not valor]
    if faltando:
        raise config.ErroDeConfiguracao(
            f"Faltam {', '.join(faltando)}. Rode scripts/implantar_dados.sh e "
            "'set -a; source .env.local; set +a' antes de subir a API."
        )
    app.state.cfg = cfg
    app.state.codigos = publicacao.ler_codigos_da_malha(aws.cliente("s3"), cfg.bucket_processamento)
    logs.registrar("api_iniciada", instancia_id=cfg.instancia_id, az=cfg.az,
                   municipios=len(app.state.codigos), anos=f"{min(cfg.anos_disponiveis)}-{max(cfg.anos_disponiveis)}")
    yield
    logs.registrar("api_encerrada", instancia_id=cfg.instancia_id)


app = FastAPI(title="Ignis — serviço de entrada", lifespan=ciclo_de_vida)
registrar_tratadores(app)


@app.middleware("http")
async def registrar_requisicao(request: Request, proxima):
    """Uma linha de log JSON por requisição (RF-3.8). Substitui o access log do uvicorn."""
    inicio = time.perf_counter()
    resposta = await proxima(request)
    campos = {
        "metodo": request.method,
        "caminho": request.url.path,
        "status": resposta.status_code,
        "duracao_ms": round((time.perf_counter() - inicio) * 1000, 1),
    }
    # Só estes dois identificadores: nenhum outro cabeçalho vai para o log.
    pedido_id = getattr(request.state, "pedido_id", None)
    if pedido_id:
        campos["pedido_id"] = pedido_id
    chave = request.headers.get("idempotency-key")
    if chave:
        campos["idempotency_key"] = chave[:128]
    logs.registrar("requisicao", **campos)
    return resposta


@app.post("/relatorios")
def criar_relatorio(
    request: Request,
    corpo: dict = Body(...),
    idempotency_key: str | None = Header(default=None),   # cabeçalho Idempotency-Key
):
    """C-6.1: cria o pedido (202) ou devolve o que já existe com essa chave (200)."""
    cfg = request.app.state.cfg
    codigos = request.app.state.codigos

    chave = pedidos.validar_chave(idempotency_key)
    periodo = pedidos.validar_corpo(corpo, cfg.anos_disponiveis)
    pedido, criado = pedidos.criar_ou_obter(
        aws.cliente("dynamodb"), aws.cliente("sqs"), cfg, codigos, chave, periodo
    )
    request.state.pedido_id = pedido["pedido_id"]

    visao = pedidos.visao_do_pedido(pedido, len(codigos))
    if criado:
        return JSONResponse(visao, status_code=202,
                            headers={"Location": f"/relatorios/{pedido['pedido_id']}"})
    return JSONResponse(visao, status_code=200)


@app.get("/relatorios/{pedido_id}")
def obter_relatorio(request: Request, pedido_id: str):
    """C-6.2: situação do pedido, com leitura forte."""
    cfg = request.app.state.cfg
    request.state.pedido_id = pedido_id
    # Id fora do formato uuid não pode existir: responde 404 sem chamar o DynamoDB.
    pedido = None
    if pedidos.PADRAO_PEDIDO_ID.fullmatch(pedido_id):
        pedido = pedidos.ler_pedido(aws.cliente("dynamodb"), cfg.tabela_pedidos, pedido_id)
    if pedido is None:
        raise ErroDaApi(404, "pedido_nao_encontrado", f"Não existe pedido {pedido_id}.")
    return pedidos.visao_do_pedido(pedido, len(request.app.state.codigos))


@app.get("/relatorios/{pedido_id}/resultado")
def obter_resultado(request: Request, pedido_id: str):
    """C-6.3: total, contagem por município e links pré-assinados (15 min)."""
    request.state.pedido_id = pedido_id
    return resultado.obter(aws.cliente("dynamodb"), aws.cliente("s3"), request.app.state.cfg, pedido_id)


@app.get("/relatorios/{pedido_id}/mapa")
def obter_mapa(request: Request, pedido_id: str):
    """C-6.5: links pré-assinados (15 min) dos GeoJSON do pedido, para o mapa do front-end."""
    request.state.pedido_id = pedido_id
    return resultado.obter_mapa(aws.cliente("dynamodb"), aws.cliente("s3"), request.app.state.cfg, pedido_id)


@app.get("/mapa-publico")
def obter_mapa_publico(request: Request):
    """C-6.7: último mapa do Pará concluído, com cache de 60 s na memória."""
    return mapa_publico.obter(aws.cliente("s3"), request.app.state.cfg)


@app.get("/relatorios")
def listar_relatorios(request: Request, limite: int = Query(20, ge=1, le=100)):
    """C-6.6: histórico, com leitura eventual."""
    cfg = request.app.state.cfg
    itens = pedidos.listar_pedidos(aws.cliente("dynamodb"), cfg.tabela_pedidos, limite)
    return {"itens": [pedidos.resumo_do_pedido(item) for item in itens], "leitura": "eventual"}


@app.get("/saude")
def saude(request: Request):
    """C-6.8: só confirma que o processo está de pé e a configuração carregou.

    NÃO chama DynamoDB, S3 nem SQS: uma oscilação de um serviço gerenciado não
    pode fazer o ALB tirar as duas instâncias do ar ao mesmo tempo.
    """
    cfg = request.app.state.cfg
    return {"status": "ok", "instancia_id": cfg.instancia_id, "az": cfg.az}


# Por último: o front-end (frontend/dist) em "/", depois de todas as rotas da API
# (C-6.9). A ordem importa: o que não for API cai aqui.
front.montar_front(app)
