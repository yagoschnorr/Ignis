# Validação dos dados — focos do Pará 2021

Gerado por `ingestao/preparar.py --ano 2021 --fonte estado`. Os dados ficam fora do Git; este relatório é a prova de que fazem sentido (RF-1.7).

## Origem

| Arquivo | SHA-256 | URL |
| --- | --- | --- |
| `focos_br_pa_ref_2021.zip` | `13304c2085c42491…` | https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/anual/EstadosBr_sat_ref/PA/focos_br_pa_ref_2021.zip |
| `ibge_malha_pa_municipios.geojson` | `e29e2713ead7c74b…` | https://servicodados.ibge.gov.br/api/v3/malhas/estados/15?formato=application/vnd.geo+json&intrarregiao=municipio&qualidade=maxima |
| `ibge_localidades_pa.json` | `734d69f1c4e123d6…` | https://servicodados.ibge.gov.br/api/v1/localidades/estados/15/municipios |

Parquet gerado: `8b42bb70018fe7c5cf644276c88d2190499aeb9f8e219a3ceacc79e3b16980d5` (SHA-256; o mesmo em toda execução, RNF-1.1).

## Focos

| Item | Quantidade |
| --- | ---: |
| Linhas lidas do CSV | 22.876 |
| Descartadas: lat/lon não numérica | 0 |
| Descartadas: lat/lon fora do Brasil | 0 |
| Descartadas: data_pas inválida | 0 |
| **Focos válidos (no Parquet)** | **22.876** |
| Focos dentro de algum município do Pará | 22.873 |
| Focos sem município (fora do Pará pela malha do IBGE) | 3 |
| Focos na divisa entre municípios (ficaram com o menor código) | 0 |

## Período encontrado

- UTC: 2021-01-01 17:00 a 2021-12-30 16:49
- Belém (America/Belem): 2021-01-01 14:00 a 2021-12-30 13:49

## Malha municipal

- Municípios: 144 (esperado: 144)
- Geometrias corrigidas com `make_valid`: 0
- CRS: EPSG:4326
- Municípios com pelo menos 1 foco: 140; sem foco: 4 (1500800 Ananindeua, 1501402 Belém, 1501501 Benevides, 1504422 Marituba)

## Concordância com a coluna `municipio` do INPE

Compara o município achado pela geometria (malha do IBGE) com o nome que o INPE escreveu, sem acento e em minúsculas. Só para focos que caíram em algum município.

- Concordantes: 22.872 de 22.873 (**100,00%**)

Focos que o INPE atribui ao Pará mas que não caem em nenhum polígono da malha (em geral, no litoral ou na divisa com outro estado):

| foco_id | lat | lon | data (UTC) | Município no INPE |
| --- | ---: | ---: | --- | --- |
| `190bef59-f23a-3b2c-816b-9272b98aade3` | -2.38355 | -46.45860 | 2021-09-05 17:11 | CACHOEIRA DO PIRIÁ |
| `a08011bd-c9ff-356e-90e2-b884b252f4c1` | -2.73334 | -46.67357 | 2021-10-17 16:11 | PARAGOMINAS |
| `bf496698-11ee-3a1b-9e3d-45a530155d4b` | -1.50668 | -46.14729 | 2021-12-23 16:41 | VISEU |

Pares mais frequentes de discordância:

| Município no INPE | Município pela geometria (IBGE) | Focos |
| --- | --- | ---: |
| BUJARU | Concórdia do Pará | 1 |

## 10 municípios com mais focos

| # | Código IBGE | Município | Focos |
| ---: | --- | --- | ---: |
| 1 | 1500602 | Altamira | 2.934 |
| 2 | 1507300 | São Félix do Xingu | 2.184 |
| 3 | 1505031 | Novo Progresso | 2.000 |
| 4 | 1503606 | Itaituba | 1.133 |
| 5 | 1505809 | Portel | 736 |
| 6 | 1503754 | Jacareacanga | 696 |
| 7 | 1505486 | Pacajá | 633 |
| 8 | 1504703 | Moju | 507 |
| 9 | 1507805 | Senador José Porfírio | 395 |
| 10 | 1505064 | Novo Repartimento | 394 |

## Para a equipe

- [ ] Relatório lido (CA-1.6). Concordância acima de 95% ou diferença explicada no pull request.
