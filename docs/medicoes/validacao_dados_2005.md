# Validação dos dados — focos do Pará 2005

Gerado por `ingestao/preparar.py --ano 2005 --fonte estado`. Os dados ficam fora do Git; este relatório é a prova de que fazem sentido (RF-1.7).

## Origem

| Arquivo | SHA-256 | URL |
| --- | --- | --- |
| `focos_br_pa_ref_2005.zip` | `505a9d8bfb794906…` | https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/anual/EstadosBr_sat_ref/PA/focos_br_pa_ref_2005.zip |
| `ibge_malha_pa_municipios.geojson` | `e29e2713ead7c74b…` | https://servicodados.ibge.gov.br/api/v3/malhas/estados/15?formato=application/vnd.geo+json&intrarregiao=municipio&qualidade=maxima |
| `ibge_localidades_pa.json` | `734d69f1c4e123d6…` | https://servicodados.ibge.gov.br/api/v1/localidades/estados/15/municipios |

Parquet gerado: `8f8ef8cbfd68b86ee3e0ea883f414c57253203e4cc0c774a5d5d32c943fbd80c` (SHA-256; o mesmo em toda execução, RNF-1.1).

## Focos

| Item | Quantidade |
| --- | ---: |
| Linhas lidas do CSV | 71.477 |
| Descartadas: lat/lon não numérica | 0 |
| Descartadas: lat/lon fora do Brasil | 0 |
| Descartadas: data_pas inválida | 0 |
| **Focos válidos (no Parquet)** | **71.477** |
| Focos dentro de algum município do Pará | 71.472 |
| Focos sem município (fora do Pará pela malha do IBGE) | 5 |
| Focos na divisa entre municípios (ficaram com o menor código) | 2 |

## Período encontrado

- UTC: 2005-01-01 17:28 a 2005-12-31 16:14
- Belém (America/Belem): 2005-01-01 14:28 a 2005-12-31 13:14

## Malha municipal

- Municípios: 144 (esperado: 144)
- Geometrias corrigidas com `make_valid`: 0
- CRS: EPSG:4326
- Municípios com pelo menos 1 foco: 142; sem foco: 2 (1504422 Marituba, 1506351 Santa Bárbara do Pará)

## Concordância com a coluna `municipio` do INPE

Compara o município achado pela geometria (malha do IBGE) com o nome que o INPE escreveu, sem acento e em minúsculas. Só para focos que caíram em algum município.

- Concordantes: 71.461 de 71.472 (**99,98%**)

Focos que o INPE atribui ao Pará mas que não caem em nenhum polígono da malha (em geral, no litoral ou na divisa com outro estado):

| foco_id | lat | lon | data (UTC) | Município no INPE |
| --- | ---: | ---: | --- | --- |
| `85e720be-5aba-11e8-911c-28924ad12c5c` | -1.47900 | -46.16600 | 2005-12-11 16:38 | VISEU |
| `883da006-5aba-11e8-911c-28924ad12c5c` | -1.11100 | -58.05600 | 2005-11-30 16:57 | FARO |
| `883ec290-5aba-11e8-911c-28924ad12c5c` | -3.15700 | -46.72100 | 2005-11-11 16:25 | PARAGOMINAS |
| `8840fc4a-5aba-11e8-911c-28924ad12c5c` | -2.27400 | -46.41400 | 2005-11-21 17:02 | CACHOEIRA DO PIRIÁ |
| `88421d15-5aba-11e8-911c-28924ad12c5c` | -2.22100 | -46.34100 | 2005-11-25 16:38 | CACHOEIRA DO PIRIÁ |

Pares mais frequentes de discordância:

| Município no INPE | Município pela geometria (IBGE) | Focos |
| --- | --- | ---: |
| BUJARU | Concórdia do Pará | 2 |
| CAPITÃO POÇO | Garrafão do Norte | 2 |
| REDENÇÃO | Pau D'Arco | 1 |
| GARRAFÃO DO NORTE | Capitão Poço | 1 |
| SÃO DOMINGOS DO CAPIM | Aurora do Pará | 1 |
| MARABÁ | Curionópolis | 1 |
| OURILÂNDIA DO NORTE | Água Azul do Norte | 1 |
| SÃO MIGUEL DO GUAMÁ | Irituia | 1 |
| TERRA ALTA | Castanhal | 1 |

## 10 municípios com mais focos

| # | Código IBGE | Município | Focos |
| ---: | --- | --- | ---: |
| 1 | 1507300 | São Félix do Xingu | 13.079 |
| 2 | 1500602 | Altamira | 4.543 |
| 3 | 1505031 | Novo Progresso | 3.578 |
| 4 | 1504208 | Marabá | 3.330 |
| 5 | 1506708 | Santana do Araguaia | 2.703 |
| 6 | 1505064 | Novo Repartimento | 2.541 |
| 7 | 1502764 | Cumaru do Norte | 2.062 |
| 8 | 1503606 | Itaituba | 1.965 |
| 9 | 1506583 | Santa Maria das Barreiras | 1.839 |
| 10 | 1503705 | Itupiranga | 1.777 |

## Para a equipe

- [ ] Relatório lido (CA-1.6). Concordância acima de 95% ou diferença explicada no pull request.
