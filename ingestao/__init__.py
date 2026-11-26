"""Ingestão: focos do INPE e malha do IBGE para Parquet e GeoJSON (Fase 1).

Rodar da raiz do repositório, como módulo:
    .venv/bin/python -m ingestao.baixar_focos --ano 2024 --fonte estado
    .venv/bin/python -m ingestao.baixar_malha
    .venv/bin/python -m ingestao.preparar --ano 2024
ou simplesmente: make ingestao
"""
