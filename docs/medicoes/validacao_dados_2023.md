# Validação dos dados — focos do Pará 2023

Gerado por `ingestao/preparar.py --ano 2023 --fonte estado`. Os dados ficam fora do Git; este relatório é a prova de que fazem sentido (RF-1.7).

## Origem

| Arquivo | SHA-256 | URL |
| --- | --- | --- |
| `focos_br_pa_ref_2023.zip` | `520628c786082e58…` | https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/anual/EstadosBr_sat_ref/PA/focos_br_pa_ref_2023.zip |
| `ibge_malha_pa_municipios.geojson` | `e29e2713ead7c74b…` | https://servicodados.ibge.gov.br/api/v3/malhas/estados/15?formato=application/vnd.geo+json&intrarregiao=municipio&qualidade=maxima |
| `ibge_localidades_pa.json` | `734d69f1c4e123d6…` | https://servicodados.ibge.gov.br/api/v1/localidades/estados/15/municipios |

Parquet gerado: `e495fa1fee0adcbc74af29f9c83566b25556ee00f945edb1fff5a93d9bf0d6ce` (SHA-256; o mesmo em toda execução, RNF-1.1).

## Focos

| Item | Quantidade |
| --- | ---: |
| Linhas lidas do CSV | 41.715 |
| Descartadas: lat/lon não numérica | 0 |
| Descartadas: lat/lon fora do Brasil | 0 |
| Descartadas: data_pas inválida | 0 |
| **Focos válidos (no Parquet)** | **41.715** |
| Focos dentro de algum município do Pará | 41.713 |
| Focos sem município (fora do Pará pela malha do IBGE) | 2 |
| Focos na divisa entre municípios (ficaram com o menor código) | 0 |

## Período encontrado

- UTC: 2023-01-01 16:32 a 2023-12-31 17:24
- Belém (America/Belem): 2023-01-01 13:32 a 2023-12-31 14:24

## Malha municipal

- Municípios: 144 (esperado: 144)
- Geometrias corrigidas com `make_valid`: 0
- CRS: EPSG:4326
- Municípios com pelo menos 1 foco: 144; sem foco: 0

## Concordância com a coluna `municipio` do INPE

Compara o município achado pela geometria (malha do IBGE) com o nome que o INPE escreveu, sem acento e em minúsculas. Só para focos que caíram em algum município.

- Concordantes: 41.707 de 41.713 (**99,99%**)

Focos que o INPE atribui ao Pará mas que não caem em nenhum polígono da malha (em geral, no litoral ou na divisa com outro estado):

| foco_id | lat | lon | data (UTC) | Município no INPE |
| --- | ---: | ---: | --- | --- |
| `5b0b521d-6ac3-3e7c-9b6b-1789c31ac292` | -2.07624 | -46.26602 | 2023-11-25 17:04 | CACHOEIRA DO PIRIÁ |
| `e9bf3b26-43aa-399b-b441-5cd0b8edc3e3` | -1.48478 | -46.16230 | 2023-11-30 17:17 | VISEU |

Pares mais frequentes de discordância:

| Município no INPE | Município pela geometria (IBGE) | Focos |
| --- | --- | ---: |
| SANTARÉM | Mojuí dos Campos | 2 |
| BUJARU | Concórdia do Pará | 1 |
| ACARÁ | Bujaru | 1 |
| GARRAFÃO DO NORTE | Capitão Poço | 1 |
| BUJARU | Acará | 1 |

## 10 municípios com mais focos

| # | Código IBGE | Município | Focos |
| ---: | --- | --- | ---: |
| 1 | 1500602 | Altamira | 3.553 |
| 2 | 1507300 | São Félix do Xingu | 2.898 |
| 3 | 1505809 | Portel | 2.011 |
| 4 | 1508159 | Uruará | 1.306 |
| 5 | 1503606 | Itaituba | 1.279 |
| 6 | 1504703 | Moju | 1.258 |
| 7 | 1505106 | Óbidos | 1.249 |
| 8 | 1505486 | Pacajá | 1.191 |
| 9 | 1505650 | Placas | 1.140 |
| 10 | 1505031 | Novo Progresso | 1.136 |

## Para a equipe

- [ ] Relatório lido (CA-1.6). Concordância acima de 95% ou diferença explicada no pull request.
