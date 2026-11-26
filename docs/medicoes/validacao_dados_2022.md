# Validação dos dados — focos do Pará 2022

Gerado por `ingestao/preparar.py --ano 2022 --fonte estado`. Os dados ficam fora do Git; este relatório é a prova de que fazem sentido (RF-1.7).

## Origem

| Arquivo | SHA-256 | URL |
| --- | --- | --- |
| `focos_br_pa_ref_2022.zip` | `0d4b73c7b27bcc0d…` | https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/anual/EstadosBr_sat_ref/PA/focos_br_pa_ref_2022.zip |
| `ibge_malha_pa_municipios.geojson` | `e29e2713ead7c74b…` | https://servicodados.ibge.gov.br/api/v3/malhas/estados/15?formato=application/vnd.geo+json&intrarregiao=municipio&qualidade=maxima |
| `ibge_localidades_pa.json` | `734d69f1c4e123d6…` | https://servicodados.ibge.gov.br/api/v1/localidades/estados/15/municipios |

Parquet gerado: `733f02444f0dbe2555e1611cb42ed19366729a38347d32574b85d5f28a8d74f6` (SHA-256; o mesmo em toda execução, RNF-1.1).

## Focos

| Item | Quantidade |
| --- | ---: |
| Linhas lidas do CSV | 41.421 |
| Descartadas: lat/lon não numérica | 0 |
| Descartadas: lat/lon fora do Brasil | 0 |
| Descartadas: data_pas inválida | 0 |
| **Focos válidos (no Parquet)** | **41.421** |
| Focos dentro de algum município do Pará | 41.419 |
| Focos sem município (fora do Pará pela malha do IBGE) | 2 |
| Focos na divisa entre municípios (ficaram com o menor código) | 0 |

## Período encontrado

- UTC: 2022-01-04 17:06 a 2022-12-31 17:28
- Belém (America/Belem): 2022-01-04 14:06 a 2022-12-31 14:28

## Malha municipal

- Municípios: 144 (esperado: 144)
- Geometrias corrigidas com `make_valid`: 0
- CRS: EPSG:4326
- Municípios com pelo menos 1 foco: 141; sem foco: 3 (1500305 Afuá, 1500800 Ananindeua, 1504422 Marituba)

## Concordância com a coluna `municipio` do INPE

Compara o município achado pela geometria (malha do IBGE) com o nome que o INPE escreveu, sem acento e em minúsculas. Só para focos que caíram em algum município.

- Concordantes: 41.413 de 41.419 (**99,99%**)

Focos que o INPE atribui ao Pará mas que não caem em nenhum polígono da malha (em geral, no litoral ou na divisa com outro estado):

| foco_id | lat | lon | data (UTC) | Município no INPE |
| --- | ---: | ---: | --- | --- |
| `c29d04a0-9432-3984-a799-9e848087d9dd` | -1.37893 | -57.96124 | 2022-11-21 16:54 | FARO |
| `f8b605a1-1bc2-3aed-a001-bcdf8129f661` | -1.82466 | -46.21299 | 2022-11-30 16:45 | CACHOEIRA DO PIRIÁ |

Pares mais frequentes de discordância:

| Município no INPE | Município pela geometria (IBGE) | Focos |
| --- | --- | ---: |
| BUJARU | Concórdia do Pará | 2 |
| SANTA LUZIA DO PARÁ | Capitão Poço | 1 |
| CAPITÃO POÇO | Garrafão do Norte | 1 |
| ITAITUBA | Trairão | 1 |
| ALTAMIRA | Itaituba | 1 |

## 10 municípios com mais focos

| # | Código IBGE | Município | Focos |
| ---: | --- | --- | ---: |
| 1 | 1507300 | São Félix do Xingu | 5.249 |
| 2 | 1500602 | Altamira | 5.040 |
| 3 | 1505031 | Novo Progresso | 3.174 |
| 4 | 1503606 | Itaituba | 2.044 |
| 5 | 1505486 | Pacajá | 1.569 |
| 6 | 1505809 | Portel | 1.538 |
| 7 | 1504703 | Moju | 914 |
| 8 | 1508159 | Uruará | 886 |
| 9 | 1503754 | Jacareacanga | 880 |
| 10 | 1505650 | Placas | 773 |

## Para a equipe

- [ ] Relatório lido (CA-1.6). Concordância acima de 95% ou diferença explicada no pull request.
