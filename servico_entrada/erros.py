"""Erros da API no formato do contrato C-6: {"codigo": "...", "detalhe": "..."}.

Todo erro sai nesse formato, inclusive os que a FastAPI geraria sozinha
(validação de parâmetro, rota inexistente). Os códigos estão em C-6.
"""

from botocore.exceptions import BotoCoreError, ClientError
from fastapi import Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from comum import logs
from servico_entrada.publicacao import ErroDePublicacao


class ErroDaApi(Exception):
    """Erro previsto: vira a resposta HTTP `status` com `codigo` e `detalhe`."""

    def __init__(self, status, codigo, detalhe):
        super().__init__(detalhe)
        self.status = status
        self.codigo = codigo
        self.detalhe = detalhe


def resposta_de_erro(status, codigo, detalhe):
    return JSONResponse(status_code=status, content={"codigo": codigo, "detalhe": detalhe})


def registrar_tratadores(app):
    """Liga cada tipo de exceção a uma resposta no formato de C-6."""

    @app.exception_handler(ErroDaApi)
    async def erro_da_api(request: Request, erro: ErroDaApi):
        return resposta_de_erro(erro.status, erro.codigo, erro.detalhe)

    # Substitui o tratador padrão da FastAPI (que devolveria {"detail": [...]}).
    @app.exception_handler(RequestValidationError)
    async def erro_de_validacao(request: Request, erro: RequestValidationError):
        primeiro = erro.errors()[0]
        onde = ".".join(str(parte) for parte in primeiro.get("loc", []))
        if primeiro.get("loc", [""])[0] == "body":
            codigo = "corpo_invalido"
        else:
            codigo = "parametro_invalido"
        return resposta_de_erro(422, codigo, f"{onde}: {primeiro.get('msg', 'inválido')}")

    # Rota inexistente (404) e método errado (405) também seguem o formato.
    @app.exception_handler(StarletteHTTPException)
    async def erro_http(request: Request, erro: StarletteHTTPException):
        codigos = {404: "rota_nao_encontrada", 405: "metodo_nao_permitido"}
        return resposta_de_erro(erro.status_code, codigos.get(erro.status_code, "erro_http"),
                                str(erro.detail))

    # DynamoDB ou SQS falharam mesmo depois das tentativas do botocore (C-8).
    @app.exception_handler(BotoCoreError)
    @app.exception_handler(ClientError)
    @app.exception_handler(ErroDePublicacao)
    async def dependencia_indisponivel(request: Request, erro: Exception):
        # Só o tipo e a mensagem do erro: nada de cabeçalhos nem credenciais.
        logs.registrar("dependencia_indisponivel", nivel="error",
                       caminho=request.url.path, erro=f"{type(erro).__name__}: {erro}")
        return resposta_de_erro(503, "dependencia_indisponivel",
                                "DynamoDB ou SQS não responderam. Tente de novo com a mesma Idempotency-Key.")
