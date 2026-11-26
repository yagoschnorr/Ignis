# Validação dos dados — focos do Pará 2014

Gerado por `ingestao/preparar.py --ano 2014 --fonte estado`. Os dados ficam fora do Git; este relatório é a prova de que fazem sentido (RF-1.7).

## Origem

| Arquivo | SHA-256 | URL |
| --- | --- | --- |
| `focos_br_pa_ref_2014.zip` | `492acc938f628c50…` | https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/anual/EstadosBr_sat_ref/PA/focos_br_pa_ref_2014.zip |
| `ibge_malha_pa_municipios.geojson` | `e29e2713ead7c74b…` | https://servicodados.ibge.gov.br/api/v3/malhas/estados/15?formato=application/vnd.geo+json&intrarregiao=municipio&qualidade=maxima |
| `ibge_localidades_pa.json` | `734d69f1c4e123d6…` | https://servicodados.ibge.gov.br/api/v1/localidades/estados/15/municipios |

Parquet gerado: `05e50a5e3025d26b5d594b405f4ebb1656d4baafd84ccaa0f24d47bbacf2313f` (SHA-256; o mesmo em toda execução, RNF-1.1).

## Focos

| Item | Quantidade |
| --- | ---: |
| Linhas lidas do CSV | 35.526 |
| Descartadas: lat/lon não numérica | 0 |
| Descartadas: lat/lon fora do Brasil | 0 |
| Descartadas: data_pas inválida | 0 |
| **Focos válidos (no Parquet)** | **35.526** |
| Focos dentro de algum município do Pará | 35.522 |
| Focos sem município (fora do Pará pela malha do IBGE) | 4 |
| Focos na divisa entre municípios (ficaram com o menor código) | 0 |

## Período encontrado

- UTC: 2014-01-01 17:38 a 2014-12-31 16:24
- Belém (America/Belem): 2014-01-01 14:38 a 2014-12-31 13:24

## Malha municipal

- Municípios: 144 (esperado: 144)
- Geometrias corrigidas com `make_valid`: 0
- CRS: EPSG:4326
- Municípios com pelo menos 1 foco: 143; sem foco: 1 (1504422 Marituba)

## Concordância com a coluna `municipio` do INPE

Compara o município achado pela geometria (malha do IBGE) com o nome que o INPE escreveu, sem acento e em minúsculas. Só para focos que caíram em algum município.

- Concordantes: 35.515 de 35.522 (**99,98%**)

Focos que o INPE atribui ao Pará mas que não caem em nenhum polígono da malha (em geral, no litoral ou na divisa com outro estado):

| foco_id | lat | lon | data (UTC) | Município no INPE |
| --- | ---: | ---: | --- | --- |
| `84378e61-5aba-11e8-911c-28924ad12c5c` | -1.42800 | -57.85500 | 2014-11-07 17:01 | FARO |
| `8438bb3a-5aba-11e8-911c-28924ad12c5c` | -1.42800 | -57.85700 | 2014-11-12 17:19 | FARO |
| `843c9f2b-5aba-11e8-911c-28924ad12c5c` | -2.31300 | -46.43100 | 2014-11-27 16:36 | CACHOEIRA DO PIRIÁ |
| `843d4d49-5aba-11e8-911c-28924ad12c5c` | -1.10900 | -58.05800 | 2014-11-30 17:07 | FARO |

Pares mais frequentes de discordância:

| Município no INPE | Município pela geometria (IBGE) | Focos |
| --- | --- | ---: |
| BUJARU | Concórdia do Pará | 3 |
| NOVA IPIXUNA | Marabá | 1 |
| CAPITÃO POÇO | Garrafão do Norte | 1 |
| IRITUIA | São Domingos do Capim | 1 |
| ALENQUER | Monte Alegre | 1 |

## 10 municípios com mais focos

| # | Código IBGE | Município | Focos |
| ---: | --- | --- | ---: |
| 1 | 1500602 | Altamira | 2.616 |
| 2 | 1507300 | São Félix do Xingu | 2.471 |
| 3 | 1505031 | Novo Progresso | 1.865 |
| 4 | 1503606 | Itaituba | 1.272 |
| 5 | 1505486 | Pacajá | 1.081 |
| 6 | 1505106 | Óbidos | 924 |
| 7 | 1505809 | Portel | 780 |
| 8 | 1504703 | Moju | 767 |
| 9 | 1506005 | Prainha | 716 |
| 10 | 1506807 | Santarém | 704 |

## Para a equipe

- [ ] Relatório lido (CA-1.6). Concordância acima de 95% ou diferença explicada no pull request.
