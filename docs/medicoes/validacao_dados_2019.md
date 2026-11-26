# Validação dos dados — focos do Pará 2019

Gerado por `ingestao/preparar.py --ano 2019 --fonte estado`. Os dados ficam fora do Git; este relatório é a prova de que fazem sentido (RF-1.7).

## Origem

| Arquivo | SHA-256 | URL |
| --- | --- | --- |
| `focos_br_pa_ref_2019.zip` | `e050aa25b301a41e…` | https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/anual/EstadosBr_sat_ref/PA/focos_br_pa_ref_2019.zip |
| `ibge_malha_pa_municipios.geojson` | `e29e2713ead7c74b…` | https://servicodados.ibge.gov.br/api/v3/malhas/estados/15?formato=application/vnd.geo+json&intrarregiao=municipio&qualidade=maxima |
| `ibge_localidades_pa.json` | `734d69f1c4e123d6…` | https://servicodados.ibge.gov.br/api/v1/localidades/estados/15/municipios |

Parquet gerado: `9047a687e5c5821d96e3229ff236b1d569e37394b8d01f35aeaad083d1482485` (SHA-256; o mesmo em toda execução, RNF-1.1).

## Focos

| Item | Quantidade |
| --- | ---: |
| Linhas lidas do CSV | 30.165 |
| Descartadas: lat/lon não numérica | 0 |
| Descartadas: lat/lon fora do Brasil | 0 |
| Descartadas: data_pas inválida | 0 |
| **Focos válidos (no Parquet)** | **30.165** |
| Focos dentro de algum município do Pará | 30.161 |
| Focos sem município (fora do Pará pela malha do IBGE) | 4 |
| Focos na divisa entre municípios (ficaram com o menor código) | 1 |

## Período encontrado

- UTC: 2019-01-01 17:25 a 2019-12-28 17:15
- Belém (America/Belem): 2019-01-01 14:25 a 2019-12-28 14:15

## Malha municipal

- Municípios: 144 (esperado: 144)
- Geometrias corrigidas com `make_valid`: 0
- CRS: EPSG:4326
- Municípios com pelo menos 1 foco: 142; sem foco: 2 (1500800 Ananindeua, 1504422 Marituba)

## Concordância com a coluna `municipio` do INPE

Compara o município achado pela geometria (malha do IBGE) com o nome que o INPE escreveu, sem acento e em minúsculas. Só para focos que caíram em algum município.

- Concordantes: 30.160 de 30.161 (**100,00%**)

Focos que o INPE atribui ao Pará mas que não caem em nenhum polígono da malha (em geral, no litoral ou na divisa com outro estado):

| foco_id | lat | lon | data (UTC) | Município no INPE |
| --- | ---: | ---: | --- | --- |
| `01525619-86d0-3d5a-a6a5-af1070d4f30b` | -1.11500 | -58.06300 | 2019-01-26 17:15 | FARO |
| `2d93ca1a-7c96-3ac5-b59d-3d77bf0565a4` | -2.16600 | -46.28500 | 2019-11-09 16:35 | CACHOEIRA DO PIRIÁ |
| `3e557b73-f13e-326b-b71c-930dc3219f87` | -1.82200 | -46.21400 | 2019-11-25 16:35 | CACHOEIRA DO PIRIÁ |
| `43c60896-2799-37e5-b919-4b6037b8c2ba` | -2.23400 | -46.36800 | 2019-01-05 17:00 | CACHOEIRA DO PIRIÁ |

Pares mais frequentes de discordância:

| Município no INPE | Município pela geometria (IBGE) | Focos |
| --- | --- | ---: |
| ALTAMIRA | Novo Progresso | 1 |

## 10 municípios com mais focos

| # | Código IBGE | Município | Focos |
| ---: | --- | --- | ---: |
| 1 | 1500602 | Altamira | 3.802 |
| 2 | 1507300 | São Félix do Xingu | 3.784 |
| 3 | 1505031 | Novo Progresso | 2.003 |
| 4 | 1503606 | Itaituba | 1.268 |
| 5 | 1505486 | Pacajá | 1.095 |
| 6 | 1505809 | Portel | 934 |
| 7 | 1503754 | Jacareacanga | 667 |
| 8 | 1506708 | Santana do Araguaia | 598 |
| 9 | 1508050 | Trairão | 572 |
| 10 | 1506583 | Santa Maria das Barreiras | 557 |

## Para a equipe

- [ ] Relatório lido (CA-1.6). Concordância acima de 95% ou diferença explicada no pull request.
