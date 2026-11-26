# Validação dos dados — focos do Pará 2018

Gerado por `ingestao/preparar.py --ano 2018 --fonte estado`. Os dados ficam fora do Git; este relatório é a prova de que fazem sentido (RF-1.7).

## Origem

| Arquivo | SHA-256 | URL |
| --- | --- | --- |
| `focos_br_pa_ref_2018.zip` | `b387197c2eea42ea…` | https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/anual/EstadosBr_sat_ref/PA/focos_br_pa_ref_2018.zip |
| `ibge_malha_pa_municipios.geojson` | `e29e2713ead7c74b…` | https://servicodados.ibge.gov.br/api/v3/malhas/estados/15?formato=application/vnd.geo+json&intrarregiao=municipio&qualidade=maxima |
| `ibge_localidades_pa.json` | `734d69f1c4e123d6…` | https://servicodados.ibge.gov.br/api/v1/localidades/estados/15/municipios |

Parquet gerado: `183055dcb140961130810e81e8ec714265693acf7991e0c012fdf44f3e5adbe2` (SHA-256; o mesmo em toda execução, RNF-1.1).

## Focos

| Item | Quantidade |
| --- | ---: |
| Linhas lidas do CSV | 22.080 |
| Descartadas: lat/lon não numérica | 0 |
| Descartadas: lat/lon fora do Brasil | 0 |
| Descartadas: data_pas inválida | 0 |
| **Focos válidos (no Parquet)** | **22.080** |
| Focos dentro de algum município do Pará | 22.078 |
| Focos sem município (fora do Pará pela malha do IBGE) | 2 |
| Focos na divisa entre municípios (ficaram com o menor código) | 1 |

## Período encontrado

- UTC: 2018-01-01 16:15 a 2018-12-31 16:40
- Belém (America/Belem): 2018-01-01 13:15 a 2018-12-31 13:40

## Malha municipal

- Municípios: 144 (esperado: 144)
- Geometrias corrigidas com `make_valid`: 0
- CRS: EPSG:4326
- Municípios com pelo menos 1 foco: 140; sem foco: 4 (1500800 Ananindeua, 1501501 Benevides, 1502608 Colares, 1504422 Marituba)

## Concordância com a coluna `municipio` do INPE

Compara o município achado pela geometria (malha do IBGE) com o nome que o INPE escreveu, sem acento e em minúsculas. Só para focos que caíram em algum município.

- Concordantes: 22.075 de 22.078 (**99,99%**)

Focos que o INPE atribui ao Pará mas que não caem em nenhum polígono da malha (em geral, no litoral ou na divisa com outro estado):

| foco_id | lat | lon | data (UTC) | Município no INPE |
| --- | ---: | ---: | --- | --- |
| `2564d64c-4b93-304c-908f-2278a4bf403d` | -1.42900 | -57.89600 | 2018-10-17 17:00 | FARO |
| `3f7e348b-9205-3370-b11d-724bea5ea7a9` | -1.42900 | -57.89900 | 2018-10-10 16:55 | FARO |

Pares mais frequentes de discordância:

| Município no INPE | Município pela geometria (IBGE) | Focos |
| --- | --- | ---: |
| SÃO MIGUEL DO GUAMÁ | Irituia | 1 |
| SAPUCAIA | Curionópolis | 1 |
| BUJARU | Concórdia do Pará | 1 |

## 10 municípios com mais focos

| # | Código IBGE | Município | Focos |
| ---: | --- | --- | ---: |
| 1 | 1500602 | Altamira | 1.803 |
| 2 | 1507300 | São Félix do Xingu | 1.416 |
| 3 | 1505031 | Novo Progresso | 1.321 |
| 4 | 1505486 | Pacajá | 1.183 |
| 5 | 1505809 | Portel | 1.004 |
| 6 | 1503606 | Itaituba | 647 |
| 7 | 1505064 | Novo Repartimento | 560 |
| 8 | 1505106 | Óbidos | 521 |
| 9 | 1504703 | Moju | 502 |
| 10 | 1500859 | Anapu | 473 |

## Para a equipe

- [ ] Relatório lido (CA-1.6). Concordância acima de 95% ou diferença explicada no pull request.
