"""Gera mapas de exemplo para a conferência visual da Fase 2 (CA-2.5).

    .venv/bin/python scripts/mapas_exemplo.py
    .venv/bin/python scripts/mapas_exemplo.py --densidade --dpi 200

Grava em dados/mapas_exemplo/ (fora do Git) o mapa de três municípios de 2024:
um grande com muitos focos, um pequeno com poucos e um sem focos.
"""

import argparse
import os
import sys

import geopandas as gpd
import pandas as pd

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))  # raiz do repo
from servico_processamento.processamento import processar_municipio  # noqa: E402

EXEMPLOS = {
    "1507300": "grande, muitos focos (São Félix do Xingu)",
    "1501402": "pequeno, poucos focos (Belém)",
    "1500800": "sem focos em 2024 (Ananindeua)",
}
PASTA = os.path.join("dados", "mapas_exemplo")


def main():
    parser = argparse.ArgumentParser(description="Mapas de exemplo para conferência visual.")
    parser.add_argument("--dpi", type=int, default=150)
    parser.add_argument("--densidade", action="store_true")
    args = parser.parse_args()

    focos = pd.read_parquet(os.path.join("dados", "processados", "focos_pa_2024.parquet"))
    malha = gpd.read_file(os.path.join("dados", "processados", "municipios_pa.geojson"))
    os.makedirs(PASTA, exist_ok=True)
    sufixo = "_densidade" if args.densidade else ""
    for cod_ibge, descricao in EXEMPLOS.items():
        resultado = processar_municipio(cod_ibge, "2024-01-01", "2024-12-31", focos, malha,
                                        dpi=args.dpi, densidade=args.densidade)
        caminho = os.path.join(PASTA, f"{cod_ibge}{sufixo}.png")
        with open(caminho, "wb") as arquivo:
            arquivo.write(resultado["png"])
        print(f"{caminho}: {descricao}, {resultado['total_focos']} focos, "
              f"{resultado['duracao_ms']} ms")


if __name__ == "__main__":
    main()
