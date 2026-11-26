# Validação dos dados — focos do Pará 2017

Gerado por `ingestao/preparar.py --ano 2017 --fonte estado`. Os dados ficam fora do Git; este relatório é a prova de que fazem sentido (RF-1.7).

## Origem

| Arquivo | SHA-256 | URL |
| --- | --- | --- |
| `focos_br_pa_ref_2017.zip` | `199548fe85783181…` | https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/anual/EstadosBr_sat_ref/PA/focos_br_pa_ref_2017.zip |
| `ibge_malha_pa_municipios.geojson` | `e29e2713ead7c74b…` | https://servicodados.ibge.gov.br/api/v3/malhas/estados/15?formato=application/vnd.geo+json&intrarregiao=municipio&qualidade=maxima |
| `ibge_localidades_pa.json` | `734d69f1c4e123d6…` | https://servicodados.ibge.gov.br/api/v1/localidades/estados/15/municipios |

Parquet gerado: `6ded3a6485744eec3b09c1d66c5aba80a7985b06840294bc957770264a59c232` (SHA-256; o mesmo em toda execução, RNF-1.1).

## Focos

| Item | Quantidade |
| --- | ---: |
| Linhas lidas do CSV | 49.770 |
| Descartadas: lat/lon não numérica | 0 |
| Descartadas: lat/lon fora do Brasil | 0 |
| Descartadas: data_pas inválida | 0 |
| **Focos válidos (no Parquet)** | **49.770** |
| Focos dentro de algum município do Pará | 49.767 |
| Focos sem município (fora do Pará pela malha do IBGE) | 3 |
| Focos na divisa entre municípios (ficaram com o menor código) | 0 |

## Período encontrado

- UTC: 2017-01-01 16:47 a 2017-12-31 17:13
- Belém (America/Belem): 2017-01-01 13:47 a 2017-12-31 14:13

## Malha municipal

- Municípios: 144 (esperado: 144)
- Geometrias corrigidas com `make_valid`: 0
- CRS: EPSG:4326
- Municípios com pelo menos 1 foco: 143; sem foco: 1 (1504422 Marituba)

## Concordância com a coluna `municipio` do INPE

Compara o município achado pela geometria (malha do IBGE) com o nome que o INPE escreveu, sem acento e em minúsculas. Só para focos que caíram em algum município.

- Concordantes: 49.755 de 49.767 (**99,98%**)

Focos que o INPE atribui ao Pará mas que não caem em nenhum polígono da malha (em geral, no litoral ou na divisa com outro estado):

| foco_id | lat | lon | data (UTC) | Município no INPE |
| --- | ---: | ---: | --- | --- |
| `84e2937b-5aba-11e8-911c-28924ad12c5c` | -1.37800 | -57.96500 | 2017-08-16 17:19 | FARO |
| `850ea379-5aba-11e8-911c-28924ad12c5c` | -2.81600 | -46.59900 | 2017-10-29 16:17 | PARAGOMINAS |
| `86e70c6e-5aba-11e8-911c-28924ad12c5c` | -2.10000 | -46.26700 | 2017-10-22 16:11 | CACHOEIRA DO PIRIÁ |

Pares mais frequentes de discordância:

| Município no INPE | Município pela geometria (IBGE) | Focos |
| --- | --- | ---: |
| BUJARU | Concórdia do Pará | 3 |
| REDENÇÃO | Pau D'Arco | 2 |
| SÃO MIGUEL DO GUAMÁ | Irituia | 2 |
| SÃO FÉLIX DO XINGU | Altamira | 1 |
| CONCÓRDIA DO PARÁ | Bujaru | 1 |
| OURILÂNDIA DO NORTE | Cumaru do Norte | 1 |
| BANNACH | Ourilândia do Norte | 1 |
| CAPITÃO POÇO | Garrafão do Norte | 1 |

## 10 municípios com mais focos

| # | Código IBGE | Município | Focos |
| ---: | --- | --- | ---: |
| 1 | 1507300 | São Félix do Xingu | 6.749 |
| 2 | 1500602 | Altamira | 4.503 |
| 3 | 1505031 | Novo Progresso | 2.205 |
| 4 | 1505809 | Portel | 1.537 |
| 5 | 1503606 | Itaituba | 1.527 |
| 6 | 1502764 | Cumaru do Norte | 1.312 |
| 7 | 1506583 | Santa Maria das Barreiras | 1.293 |
| 8 | 1505486 | Pacajá | 1.268 |
| 9 | 1506708 | Santana do Araguaia | 1.092 |
| 10 | 1504703 | Moju | 1.081 |

## Para a equipe

- [ ] Relatório lido (CA-1.6). Concordância acima de 95% ou diferença explicada no pull request.
