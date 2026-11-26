# Validação dos dados — focos do Pará 2013

Gerado por `ingestao/preparar.py --ano 2013 --fonte estado`. Os dados ficam fora do Git; este relatório é a prova de que fazem sentido (RF-1.7).

## Origem

| Arquivo | SHA-256 | URL |
| --- | --- | --- |
| `focos_br_pa_ref_2013.zip` | `3839d4cb38b6398f…` | https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/anual/EstadosBr_sat_ref/PA/focos_br_pa_ref_2013.zip |
| `ibge_malha_pa_municipios.geojson` | `e29e2713ead7c74b…` | https://servicodados.ibge.gov.br/api/v3/malhas/estados/15?formato=application/vnd.geo+json&intrarregiao=municipio&qualidade=maxima |
| `ibge_localidades_pa.json` | `734d69f1c4e123d6…` | https://servicodados.ibge.gov.br/api/v1/localidades/estados/15/municipios |

Parquet gerado: `90b49ddcc55cc6f2a90ce2ba609325550758cea3e28a48b96eeef0502090f051` (SHA-256; o mesmo em toda execução, RNF-1.1).

## Focos

| Item | Quantidade |
| --- | ---: |
| Linhas lidas do CSV | 24.046 |
| Descartadas: lat/lon não numérica | 0 |
| Descartadas: lat/lon fora do Brasil | 0 |
| Descartadas: data_pas inválida | 0 |
| **Focos válidos (no Parquet)** | **24.046** |
| Focos dentro de algum município do Pará | 24.044 |
| Focos sem município (fora do Pará pela malha do IBGE) | 2 |
| Focos na divisa entre municípios (ficaram com o menor código) | 1 |

## Período encontrado

- UTC: 2013-01-01 16:30 a 2013-12-31 16:55
- Belém (America/Belem): 2013-01-01 13:30 a 2013-12-31 13:55

## Malha municipal

- Municípios: 144 (esperado: 144)
- Geometrias corrigidas com `make_valid`: 0
- CRS: EPSG:4326
- Municípios com pelo menos 1 foco: 141; sem foco: 3 (1500800 Ananindeua, 1501402 Belém, 1504422 Marituba)

## Concordância com a coluna `municipio` do INPE

Compara o município achado pela geometria (malha do IBGE) com o nome que o INPE escreveu, sem acento e em minúsculas. Só para focos que caíram em algum município.

- Concordantes: 24.037 de 24.044 (**99,97%**)

Focos que o INPE atribui ao Pará mas que não caem em nenhum polígono da malha (em geral, no litoral ou na divisa com outro estado):

| foco_id | lat | lon | data (UTC) | Município no INPE |
| --- | ---: | ---: | --- | --- |
| `83fcdba8-5aba-11e8-911c-28924ad12c5c` | -2.48100 | -46.43900 | 2013-11-15 16:42 | PARAGOMINAS |
| `840014d4-5aba-11e8-911c-28924ad12c5c` | -2.02000 | -46.25100 | 2013-12-05 16:18 | CACHOEIRA DO PIRIÁ |

Pares mais frequentes de discordância:

| Município no INPE | Município pela geometria (IBGE) | Focos |
| --- | --- | ---: |
| SÃO MIGUEL DO GUAMÁ | Irituia | 2 |
| BUJARU | Concórdia do Pará | 2 |
| CONCÓRDIA DO PARÁ | Bujaru | 1 |
| SANTA LUZIA DO PARÁ | Capitão Poço | 1 |
| NOVA ESPERANÇA DO PIRIÁ | Garrafão do Norte | 1 |

## 10 municípios com mais focos

| # | Código IBGE | Município | Focos |
| ---: | --- | --- | ---: |
| 1 | 1507300 | São Félix do Xingu | 953 |
| 2 | 1500602 | Altamira | 947 |
| 3 | 1504703 | Moju | 760 |
| 4 | 1503606 | Itaituba | 702 |
| 5 | 1506807 | Santarém | 648 |
| 6 | 1500206 | Acará | 634 |
| 7 | 1505809 | Portel | 589 |
| 8 | 1505486 | Pacajá | 585 |
| 9 | 1505031 | Novo Progresso | 581 |
| 10 | 1505106 | Óbidos | 574 |

## Para a equipe

- [ ] Relatório lido (CA-1.6). Concordância acima de 95% ou diferença explicada no pull request.
