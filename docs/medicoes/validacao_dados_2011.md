# Validação dos dados — focos do Pará 2011

Gerado por `ingestao/preparar.py --ano 2011 --fonte estado`. Os dados ficam fora do Git; este relatório é a prova de que fazem sentido (RF-1.7).

## Origem

| Arquivo | SHA-256 | URL |
| --- | --- | --- |
| `focos_br_pa_ref_2011.zip` | `bfcbc0e62e7a6916…` | https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/anual/EstadosBr_sat_ref/PA/focos_br_pa_ref_2011.zip |
| `ibge_malha_pa_municipios.geojson` | `e29e2713ead7c74b…` | https://servicodados.ibge.gov.br/api/v3/malhas/estados/15?formato=application/vnd.geo+json&intrarregiao=municipio&qualidade=maxima |
| `ibge_localidades_pa.json` | `734d69f1c4e123d6…` | https://servicodados.ibge.gov.br/api/v1/localidades/estados/15/municipios |

Parquet gerado: `cd34b870009cf77c5c0f36a8e999cd8cda09b7c83d8c15a7b310c73171ec66c2` (SHA-256; o mesmo em toda execução, RNF-1.1).

## Focos

| Item | Quantidade |
| --- | ---: |
| Linhas lidas do CSV | 26.563 |
| Descartadas: lat/lon não numérica | 0 |
| Descartadas: lat/lon fora do Brasil | 0 |
| Descartadas: data_pas inválida | 0 |
| **Focos válidos (no Parquet)** | **26.563** |
| Focos dentro de algum município do Pará | 26.558 |
| Focos sem município (fora do Pará pela malha do IBGE) | 5 |
| Focos na divisa entre municípios (ficaram com o menor código) | 0 |

## Período encontrado

- UTC: 2011-01-01 16:48 a 2011-12-31 17:13
- Belém (America/Belem): 2011-01-01 13:48 a 2011-12-31 14:13

## Malha municipal

- Municípios: 144 (esperado: 144)
- Geometrias corrigidas com `make_valid`: 0
- CRS: EPSG:4326
- Municípios com pelo menos 1 foco: 143; sem foco: 1 (1504422 Marituba)

## Concordância com a coluna `municipio` do INPE

Compara o município achado pela geometria (malha do IBGE) com o nome que o INPE escreveu, sem acento e em minúsculas. Só para focos que caíram em algum município.

- Concordantes: 26.543 de 26.558 (**99,94%**)

Focos que o INPE atribui ao Pará mas que não caem em nenhum polígono da malha (em geral, no litoral ou na divisa com outro estado):

| foco_id | lat | lon | data (UTC) | Município no INPE |
| --- | ---: | ---: | --- | --- |
| `839951f1-5aba-11e8-911c-28924ad12c5c` | -1.66500 | -46.15400 | 2011-12-07 16:23 | VISEU |
| `839afeaa-5aba-11e8-911c-28924ad12c5c` | -2.10900 | -46.26800 | 2011-12-15 17:12 | CACHOEIRA DO PIRIÁ |
| `839b0195-5aba-11e8-911c-28924ad12c5c` | -2.14200 | -46.28700 | 2011-12-19 16:47 | CACHOEIRA DO PIRIÁ |
| `839c2c43-5aba-11e8-911c-28924ad12c5c` | -2.05600 | -46.26300 | 2011-12-30 16:29 | CACHOEIRA DO PIRIÁ |
| `869dc7fb-5aba-11e8-911c-28924ad12c5c` | -2.80600 | -46.62600 | 2011-10-18 16:35 | PARAGOMINAS |

Pares mais frequentes de discordância:

| Município no INPE | Município pela geometria (IBGE) | Focos |
| --- | --- | ---: |
| BUJARU | Concórdia do Pará | 7 |
| CAPITÃO POÇO | Garrafão do Norte | 2 |
| SÃO DOMINGOS DO CAPIM | Irituia | 1 |
| SÃO CAETANO DE ODIVELAS | São João da Ponta | 1 |
| BAIÃO | Moju | 1 |
| SÃO MIGUEL DO GUAMÁ | Irituia | 1 |
| IRITUIA | São Miguel do Guamá | 1 |
| TRACUATEUA | Capanema | 1 |

## 10 municípios com mais focos

| # | Código IBGE | Município | Focos |
| ---: | --- | --- | ---: |
| 1 | 1507300 | São Félix do Xingu | 1.503 |
| 2 | 1500602 | Altamira | 1.448 |
| 3 | 1503606 | Itaituba | 934 |
| 4 | 1504703 | Moju | 713 |
| 5 | 1504208 | Marabá | 684 |
| 6 | 1505064 | Novo Repartimento | 664 |
| 7 | 1505031 | Novo Progresso | 656 |
| 8 | 1500206 | Acará | 612 |
| 9 | 1508159 | Uruará | 612 |
| 10 | 1505650 | Placas | 607 |

## Para a equipe

- [ ] Relatório lido (CA-1.6). Concordância acima de 95% ou diferença explicada no pull request.
