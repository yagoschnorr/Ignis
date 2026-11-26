# Validação dos dados — focos do Pará 2004

Gerado por `ingestao/preparar.py --ano 2004 --fonte estado`. Os dados ficam fora do Git; este relatório é a prova de que fazem sentido (RF-1.7).

## Origem

| Arquivo | SHA-256 | URL |
| --- | --- | --- |
| `focos_br_pa_ref_2004.zip` | `d6ae8a09cfd1f5dd…` | https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/anual/EstadosBr_sat_ref/PA/focos_br_pa_ref_2004.zip |
| `ibge_malha_pa_municipios.geojson` | `e29e2713ead7c74b…` | https://servicodados.ibge.gov.br/api/v3/malhas/estados/15?formato=application/vnd.geo+json&intrarregiao=municipio&qualidade=maxima |
| `ibge_localidades_pa.json` | `734d69f1c4e123d6…` | https://servicodados.ibge.gov.br/api/v1/localidades/estados/15/municipios |

Parquet gerado: `d549d9e693eb817187fd10d9cbea514397dab8fd205b7acbc2575bfcdef23aef` (SHA-256; o mesmo em toda execução, RNF-1.1).

## Focos

| Item | Quantidade |
| --- | ---: |
| Linhas lidas do CSV | 74.214 |
| Descartadas: lat/lon não numérica | 0 |
| Descartadas: lat/lon fora do Brasil | 0 |
| Descartadas: data_pas inválida | 0 |
| **Focos válidos (no Parquet)** | **74.214** |
| Focos dentro de algum município do Pará | 74.207 |
| Focos sem município (fora do Pará pela malha do IBGE) | 7 |
| Focos na divisa entre municípios (ficaram com o menor código) | 0 |

## Período encontrado

- UTC: 2004-01-01 17:14 a 2004-12-31 16:46
- Belém (America/Belem): 2004-01-01 14:14 a 2004-12-31 13:46

## Malha municipal

- Municípios: 144 (esperado: 144)
- Geometrias corrigidas com `make_valid`: 0
- CRS: EPSG:4326
- Municípios com pelo menos 1 foco: 142; sem foco: 2 (1500800 Ananindeua, 1504422 Marituba)

## Concordância com a coluna `municipio` do INPE

Compara o município achado pela geometria (malha do IBGE) com o nome que o INPE escreveu, sem acento e em minúsculas. Só para focos que caíram em algum município.

- Concordantes: 74.187 de 74.207 (**99,97%**)

Focos que o INPE atribui ao Pará mas que não caem em nenhum polígono da malha (em geral, no litoral ou na divisa com outro estado):

| foco_id | lat | lon | data (UTC) | Município no INPE |
| --- | ---: | ---: | --- | --- |
| `85a933bb-5aba-11e8-911c-28924ad12c5c` | -2.12400 | -46.26500 | 2004-12-05 16:09 | CACHOEIRA DO PIRIÁ |
| `878a1e29-5aba-11e8-911c-28924ad12c5c` | -1.80600 | -46.22400 | 2004-01-07 16:39 | CACHOEIRA DO PIRIÁ |
| `87de5347-5aba-11e8-911c-28924ad12c5c` | -2.36300 | -46.41000 | 2004-11-13 16:45 | CACHOEIRA DO PIRIÁ |
| `87de546c-5aba-11e8-911c-28924ad12c5c` | -1.67300 | -46.15300 | 2004-11-13 16:46 | VISEU |
| `87ea913a-5aba-11e8-911c-28924ad12c5c` | -1.47600 | -46.16600 | 2004-12-11 17:10 | VISEU |
| `87ea92fe-5aba-11e8-911c-28924ad12c5c` | -2.25400 | -46.38100 | 2004-12-12 16:15 | CACHOEIRA DO PIRIÁ |
| `87eb194a-5aba-11e8-911c-28924ad12c5c` | -1.64200 | -46.16100 | 2004-12-13 16:58 | VISEU |

Pares mais frequentes de discordância:

| Município no INPE | Município pela geometria (IBGE) | Focos |
| --- | --- | ---: |
| BUJARU | Concórdia do Pará | 6 |
| CAPITÃO POÇO | Garrafão do Norte | 5 |
| SANTA LUZIA DO PARÁ | Capitão Poço | 1 |
| IRITUIA | São Domingos do Capim | 1 |
| BANNACH | Cumaru do Norte | 1 |
| RIO MARIA | Pau D'Arco | 1 |
| CURIONÓPOLIS | Marabá | 1 |
| SÃO MIGUEL DO GUAMÁ | Irituia | 1 |
| SÃO MIGUEL DO GUAMÁ | Bonito | 1 |
| CAPITÃO POÇO | Santa Luzia do Pará | 1 |

## 10 municípios com mais focos

| # | Código IBGE | Município | Focos |
| ---: | --- | --- | ---: |
| 1 | 1507300 | São Félix do Xingu | 9.347 |
| 2 | 1505031 | Novo Progresso | 4.928 |
| 3 | 1500602 | Altamira | 4.169 |
| 4 | 1506708 | Santana do Araguaia | 2.811 |
| 5 | 1502764 | Cumaru do Norte | 2.580 |
| 6 | 1503606 | Itaituba | 2.060 |
| 7 | 1504208 | Marabá | 1.882 |
| 8 | 1505064 | Novo Repartimento | 1.800 |
| 9 | 1506583 | Santa Maria das Barreiras | 1.754 |
| 10 | 1505486 | Pacajá | 1.565 |

## Para a equipe

- [ ] Relatório lido (CA-1.6). Concordância acima de 95% ou diferença explicada no pull request.
