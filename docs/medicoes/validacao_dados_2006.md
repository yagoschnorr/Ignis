# Validação dos dados — focos do Pará 2006

Gerado por `ingestao/preparar.py --ano 2006 --fonte estado`. Os dados ficam fora do Git; este relatório é a prova de que fazem sentido (RF-1.7).

## Origem

| Arquivo | SHA-256 | URL |
| --- | --- | --- |
| `focos_br_pa_ref_2006.zip` | `f3cd208232f45579…` | https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/anual/EstadosBr_sat_ref/PA/focos_br_pa_ref_2006.zip |
| `ibge_malha_pa_municipios.geojson` | `e29e2713ead7c74b…` | https://servicodados.ibge.gov.br/api/v3/malhas/estados/15?formato=application/vnd.geo+json&intrarregiao=municipio&qualidade=maxima |
| `ibge_localidades_pa.json` | `734d69f1c4e123d6…` | https://servicodados.ibge.gov.br/api/v1/localidades/estados/15/municipios |

Parquet gerado: `fe378944d07e4e2f9ad5014ce8eb66d32fbbe7d807263b42cb1f1afed2c1ae82` (SHA-256; o mesmo em toda execução, RNF-1.1).

## Focos

| Item | Quantidade |
| --- | ---: |
| Linhas lidas do CSV | 55.840 |
| Descartadas: lat/lon não numérica | 0 |
| Descartadas: lat/lon fora do Brasil | 0 |
| Descartadas: data_pas inválida | 0 |
| **Focos válidos (no Parquet)** | **55.840** |
| Focos dentro de algum município do Pará | 55.835 |
| Focos sem município (fora do Pará pela malha do IBGE) | 5 |
| Focos na divisa entre municípios (ficaram com o menor código) | 0 |

## Período encontrado

- UTC: 2006-01-01 16:56 a 2006-12-31 17:25
- Belém (America/Belem): 2006-01-01 13:56 a 2006-12-31 14:25

## Malha municipal

- Municípios: 144 (esperado: 144)
- Geometrias corrigidas com `make_valid`: 0
- CRS: EPSG:4326
- Municípios com pelo menos 1 foco: 144; sem foco: 0

## Concordância com a coluna `municipio` do INPE

Compara o município achado pela geometria (malha do IBGE) com o nome que o INPE escreveu, sem acento e em minúsculas. Só para focos que caíram em algum município.

- Concordantes: 55.826 de 55.835 (**99,98%**)

Focos que o INPE atribui ao Pará mas que não caem em nenhum polígono da malha (em geral, no litoral ou na divisa com outro estado):

| foco_id | lat | lon | data (UTC) | Município no INPE |
| --- | ---: | ---: | --- | --- |
| `824cb854-5aba-11e8-911c-28924ad12c5c` | -1.37400 | -46.12500 | 2006-12-01 17:12 | VISEU |
| `824f8712-5aba-11e8-911c-28924ad12c5c` | -1.48400 | -46.16100 | 2006-12-11 16:11 | VISEU |
| `824f8735-5aba-11e8-911c-28924ad12c5c` | -1.47900 | -46.16700 | 2006-12-11 16:11 | VISEU |
| `86082848-5aba-11e8-911c-28924ad12c5c` | -2.15700 | -46.27700 | 2006-12-03 17:00 | CACHOEIRA DO PIRIÁ |
| `884eeca7-5aba-11e8-911c-28924ad12c5c` | -1.29000 | -46.15000 | 2006-10-07 17:06 | VISEU |

Pares mais frequentes de discordância:

| Município no INPE | Município pela geometria (IBGE) | Focos |
| --- | --- | ---: |
| BUJARU | Concórdia do Pará | 3 |
| ORIXIMINÁ | Óbidos | 1 |
| CAPITÃO POÇO | Garrafão do Norte | 1 |
| CANAÃ DOS CARAJÁS | Água Azul do Norte | 1 |
| ÁGUA AZUL DO NORTE | Canaã dos Carajás | 1 |
| PACAJÁ | Baião | 1 |
| MOJU | Igarapé-Miri | 1 |

## 10 municípios com mais focos

| # | Código IBGE | Município | Focos |
| ---: | --- | --- | ---: |
| 1 | 1507300 | São Félix do Xingu | 7.563 |
| 2 | 1505031 | Novo Progresso | 3.180 |
| 3 | 1500602 | Altamira | 2.883 |
| 4 | 1505064 | Novo Repartimento | 1.956 |
| 5 | 1503606 | Itaituba | 1.889 |
| 6 | 1504208 | Marabá | 1.860 |
| 7 | 1502764 | Cumaru do Norte | 1.501 |
| 8 | 1505106 | Óbidos | 1.169 |
| 9 | 1505486 | Pacajá | 1.169 |
| 10 | 1506708 | Santana do Araguaia | 1.114 |

## Para a equipe

- [ ] Relatório lido (CA-1.6). Concordância acima de 95% ou diferença explicada no pull request.
