# Validação dos dados — focos do Pará 2008

Gerado por `ingestao/preparar.py --ano 2008 --fonte estado`. Os dados ficam fora do Git; este relatório é a prova de que fazem sentido (RF-1.7).

## Origem

| Arquivo | SHA-256 | URL |
| --- | --- | --- |
| `focos_br_pa_ref_2008.zip` | `a7d3ff91aa43395c…` | https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/anual/EstadosBr_sat_ref/PA/focos_br_pa_ref_2008.zip |
| `ibge_malha_pa_municipios.geojson` | `e29e2713ead7c74b…` | https://servicodados.ibge.gov.br/api/v3/malhas/estados/15?formato=application/vnd.geo+json&intrarregiao=municipio&qualidade=maxima |
| `ibge_localidades_pa.json` | `734d69f1c4e123d6…` | https://servicodados.ibge.gov.br/api/v1/localidades/estados/15/municipios |

Parquet gerado: `e86d7bd68f57e79494feccad12581dee2962c008c25a9fc32f8cd8c070d292c9` (SHA-256; o mesmo em toda execução, RNF-1.1).

## Focos

| Item | Quantidade |
| --- | ---: |
| Linhas lidas do CSV | 48.449 |
| Descartadas: lat/lon não numérica | 0 |
| Descartadas: lat/lon fora do Brasil | 0 |
| Descartadas: data_pas inválida | 0 |
| **Focos válidos (no Parquet)** | **48.449** |
| Focos dentro de algum município do Pará | 48.443 |
| Focos sem município (fora do Pará pela malha do IBGE) | 6 |
| Focos na divisa entre municípios (ficaram com o menor código) | 2 |

## Período encontrado

- UTC: 2008-01-02 16:41 a 2008-12-31 17:10
- Belém (America/Belem): 2008-01-02 13:41 a 2008-12-31 14:10

## Malha municipal

- Municípios: 144 (esperado: 144)
- Geometrias corrigidas com `make_valid`: 0
- CRS: EPSG:4326
- Municípios com pelo menos 1 foco: 143; sem foco: 1 (1504422 Marituba)

## Concordância com a coluna `municipio` do INPE

Compara o município achado pela geometria (malha do IBGE) com o nome que o INPE escreveu, sem acento e em minúsculas. Só para focos que caíram em algum município.

- Concordantes: 48.435 de 48.443 (**99,98%**)

Focos que o INPE atribui ao Pará mas que não caem em nenhum polígono da malha (em geral, no litoral ou na divisa com outro estado):

| foco_id | lat | lon | data (UTC) | Município no INPE |
| --- | ---: | ---: | --- | --- |
| `82b8e1fd-5aba-11e8-911c-28924ad12c5c` | -1.51300 | -46.14400 | 2008-08-10 16:12 | VISEU |
| `82d6c7cd-5aba-11e8-911c-28924ad12c5c` | -1.38000 | -57.96000 | 2008-10-17 17:27 | FARO |
| `82db49a0-5aba-11e8-911c-28924ad12c5c` | -1.43000 | -57.89600 | 2008-11-04 17:15 | FARO |
| `82e4d03c-5aba-11e8-911c-28924ad12c5c` | -2.24000 | -46.42900 | 2008-12-19 16:45 | CACHOEIRA DO PIRIÁ |
| `865f8b51-5aba-11e8-911c-28924ad12c5c` | -2.07700 | -46.26800 | 2008-11-30 16:14 | CACHOEIRA DO PIRIÁ |
| `865f8b5e-5aba-11e8-911c-28924ad12c5c` | -2.17200 | -46.30000 | 2008-11-30 16:14 | CACHOEIRA DO PIRIÁ |

Pares mais frequentes de discordância:

| Município no INPE | Município pela geometria (IBGE) | Focos |
| --- | --- | ---: |
| BUJARU | Concórdia do Pará | 2 |
| IRITUIA | Mãe do Rio | 1 |
| SANTA LUZIA DO PARÁ | Capitão Poço | 1 |
| CAPITÃO POÇO | Garrafão do Norte | 1 |
| MÃE DO RIO | Irituia | 1 |
| NOVO PROGRESSO | Altamira | 1 |
| PARAUAPEBAS | Marabá | 1 |

## 10 municípios com mais focos

| # | Código IBGE | Município | Focos |
| ---: | --- | --- | ---: |
| 1 | 1507300 | São Félix do Xingu | 6.742 |
| 2 | 1500602 | Altamira | 2.676 |
| 3 | 1505031 | Novo Progresso | 2.256 |
| 4 | 1504703 | Moju | 1.609 |
| 5 | 1505064 | Novo Repartimento | 1.588 |
| 6 | 1504208 | Marabá | 1.490 |
| 7 | 1503606 | Itaituba | 1.346 |
| 8 | 1502764 | Cumaru do Norte | 1.148 |
| 9 | 1505486 | Pacajá | 1.088 |
| 10 | 1503705 | Itupiranga | 994 |

## Para a equipe

- [ ] Relatório lido (CA-1.6). Concordância acima de 95% ou diferença explicada no pull request.
