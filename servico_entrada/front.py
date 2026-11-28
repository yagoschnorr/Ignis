"""Serve o build do front-end (frontend/dist) na mesma origem da API (C-6.9, RF-4B5.1).

- `GET /` devolve o index.html; `/assets/...` são os arquivos do build (JS, CSS),
  com hash no nome, e por isso o navegador pode guardá-los por um ano.
- Qualquer outro caminho que não seja arquivo do build também devolve o
  index.html: o front usa rotas por hash (#/pedidos/<id>, D-4B3.2), mas assim um
  link antigo ou digitado errado ainda abre a página em vez de dar erro.
- Caminhos da API (/relatorios, /mapa-publico, /saude) NUNCA caem no index.html:
  um endpoint inexistente da API continua dando 404 em JSON (C-6).

Mesma origem: o navegador chama /relatorios no mesmo endereço que serviu a
página, então a API não precisa de CORS.

O build é gerado por `make front` (npm run build). Sem ele, `GET /` responde 404
com uma mensagem que diz como gerar.
"""

import mimetypes
from pathlib import Path

from starlette.exceptions import HTTPException
from starlette.staticfiles import StaticFiles

PASTA_FRONT = Path(__file__).resolve().parent.parent / "frontend" / "dist"
PREFIXOS_DA_API = ("relatorios", "mapa-publico", "saude")
UM_ANO_S = 365 * 24 * 3600

# Os GeoJSON estáticos (frontend/public/dados) não são conhecidos pelo mimetypes do Python.
mimetypes.add_type("application/geo+json", ".geojson")


class ArquivosDoFront(StaticFiles):
    """StaticFiles com volta para o index.html nas rotas que não são arquivo nem API."""

    async def get_response(self, path, scope):
        if scope["method"] not in ("GET", "HEAD"):
            # Ex.: DELETE /relatorios: o caminho existe na API, o método não (405, C-6).
            raise HTTPException(status_code=405, detail="Método não aceito nesta rota.")
        primeiro = path.split("/", 1)[0]
        if primeiro in PREFIXOS_DA_API:
            raise HTTPException(status_code=404, detail="Endpoint inexistente da API.")
        try:
            resposta = await super().get_response(path, scope)
        except HTTPException as erro:
            if erro.status_code != 404:
                raise
            try:
                resposta = await super().get_response("index.html", scope)
            except HTTPException:
                raise HTTPException(
                    status_code=404,
                    detail="O build do front-end não existe. Rode 'make front' (npm run build em frontend/).",
                ) from erro
            path = "index.html"

        # Arquivos com hash no nome não mudam: cache longo. O index.html sempre é
        # conferido de novo, para o navegador pegar o build novo depois de uma implantação.
        if path.startswith("assets/"):
            resposta.headers["Cache-Control"] = f"public, max-age={UM_ANO_S}, immutable"
        else:
            resposta.headers["Cache-Control"] = "no-cache"
        return resposta


def montar_front(app, pasta=PASTA_FRONT):
    """Monta o front em "/". Chame DEPOIS de declarar todas as rotas da API."""
    # check_dir=False: a API sobe mesmo sem o build (ex.: nos testes ou antes do npm run build).
    app.mount("/", ArquivosDoFront(directory=str(pasta), html=True, check_dir=False), name="front")
