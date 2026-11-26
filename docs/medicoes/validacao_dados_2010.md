# Validação dos dados — focos do Pará 2010

Gerado por `ingestao/preparar.py --ano 2010 --fonte estado`. Os dados ficam fora do Git; este relatório é a prova de que fazem sentido (RF-1.7).

## Origem

| Arquivo | SHA-256 | URL |
| --- | --- | --- |
| `focos_br_pa_ref_2010.zip` | `23a8f96b0facd3c4…` | https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/anual/EstadosBr_sat_ref/PA/focos_br_pa_ref_2010.zip |
| `ibge_malha_pa_municipios.geojson` | `e29e2713ead7c74b…` | https://servicodados.ibge.gov.br/api/v3/malhas/estados/15?formato=application/vnd.geo+json&intrarregiao=municipio&qualidade=maxima |
| `ibge_localidades_pa.json` | `734d69f1c4e123d6…` | https://servicodados.ibge.gov.br/api/v1/localidades/estados/15/municipios |

Parquet gerado: `ff073636653cf16fbb6941f5a0a25273b74b765f6323fe8442d6ee32fedcab2a` (SHA-256; o mesmo em toda execução, RNF-1.1).

## Focos

| Item | Quantidade |
| --- | ---: |
| Linhas lidas do CSV | 57.196 |
| Descartadas: lat/lon não numérica | 0 |
| Descartadas: lat/lon fora do Brasil | 0 |
| Descartadas: data_pas inválida | 0 |
| **Focos válidos (no Parquet)** | **57.196** |
| Focos dentro de algum município do Pará | 57.193 |
| Focos sem município (fora do Pará pela malha do IBGE) | 3 |
| Focos na divisa entre municípios (ficaram com o menor código) | 1 |

## Período encontrado

- UTC: 2010-01-03 17:09 a 2010-12-30 17:02
- Belém (America/Belem): 2010-01-03 14:09 a 2010-12-30 14:02

## Malha municipal

- Municípios: 144 (esperado: 144)
- Geometrias corrigidas com `make_valid`: 0
- CRS: EPSG:4326
- Municípios com pelo menos 1 foco: 143; sem foco: 1 (1500800 Ananindeua)

## Concordância com a coluna `municipio` do INPE

Compara o município achado pela geometria (malha do IBGE) com o nome que o INPE escreveu, sem acento e em minúsculas. Só para focos que caíram em algum município.

- Concordantes: 57.185 de 57.193 (**99,99%**)

Focos que o INPE atribui ao Pará mas que não caem em nenhum polígono da malha (em geral, no litoral ou na divisa com outro estado):

| foco_id | lat | lon | data (UTC) | Município no INPE |
| --- | ---: | ---: | --- | --- |
| `834afa19-5aba-11e8-911c-28924ad12c5c` | -1.47900 | -46.16300 | 2010-09-20 16:42 | VISEU |
| `83656340-5aba-11e8-911c-28924ad12c5c` | -2.22100 | -46.33900 | 2010-11-07 16:42 | CACHOEIRA DO PIRIÁ |
| `8738ba68-5aba-11e8-911c-28924ad12c5c` | -2.22000 | -46.34100 | 2010-10-28 16:05 | CACHOEIRA DO PIRIÁ |

Pares mais frequentes de discordância:

| Município no INPE | Município pela geometria (IBGE) | Focos |
| --- | --- | ---: |
| BUJARU | Concórdia do Pará | 2 |
| CAPITÃO POÇO | Garrafão do Norte | 2 |
| OURILÂNDIA DO NORTE | São Félix do Xingu | 1 |
| SANTANA DO ARAGUAIA | Santa Maria das Barreiras | 1 |
| SANTA MARIA DAS BARREIRAS | Santana do Araguaia | 1 |
| SANTA LUZIA DO PARÁ | Capitão Poço | 1 |

## 10 municípios com mais focos

| # | Código IBGE | Município | Focos |
| ---: | --- | --- | ---: |
| 1 | 1507300 | São Félix do Xingu | 10.054 |
| 2 | 1502764 | Cumaru do Norte | 4.543 |
| 3 | 1500602 | Altamira | 3.781 |
| 4 | 1506583 | Santa Maria das Barreiras | 2.674 |
| 5 | 1506708 | Santana do Araguaia | 2.667 |
| 6 | 1505031 | Novo Progresso | 2.531 |
| 7 | 1505064 | Novo Repartimento | 1.589 |
| 8 | 1503606 | Itaituba | 1.505 |
| 9 | 1504208 | Marabá | 1.477 |
| 10 | 1502707 | Conceição do Araguaia | 1.018 |

## Para a equipe

- [ ] Relatório lido (CA-1.6). Concordância acima de 95% ou diferença explicada no pull request.
