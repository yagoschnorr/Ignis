# Validação dos dados — focos do Pará 2025

Gerado por `ingestao/preparar.py --ano 2025 --fonte brasil`. Os dados ficam fora do Git; este relatório é a prova de que fazem sentido (RF-1.7).

## Origem

| Arquivo | SHA-256 | URL |
| --- | --- | --- |
| `focos_br_ref_2025.zip` | `63b144c47279991d…` | https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/anual/Brasil_sat_ref/focos_br_ref_2025.zip |
| `ibge_malha_pa_municipios.geojson` | `e29e2713ead7c74b…` | https://servicodados.ibge.gov.br/api/v3/malhas/estados/15?formato=application/vnd.geo+json&intrarregiao=municipio&qualidade=maxima |
| `ibge_localidades_pa.json` | `734d69f1c4e123d6…` | https://servicodados.ibge.gov.br/api/v1/localidades/estados/15/municipios |

Parquet gerado: `dac23e3b8fde6936657507fd55db4ebc8febe2466602320b99efe7ecb42ca015` (SHA-256; o mesmo em toda execução, RNF-1.1).

## Focos

| Item | Quantidade |
| --- | ---: |
| Linhas lidas do CSV | 136.393 |
| Descartadas: outro estado (filtro do Pará) | 118.026 |
| Descartadas: lat/lon não numérica | 0 |
| Descartadas: lat/lon fora do Brasil | 0 |
| Descartadas: data_pas inválida | 0 |
| **Focos válidos (no Parquet)** | **18.367** |
| Focos dentro de algum município do Pará | 18.366 |
| Focos sem município (fora do Pará pela malha do IBGE) | 1 |
| Focos na divisa entre municípios (ficaram com o menor código) | 0 |

## Período encontrado

- UTC: 2025-01-01 18:34 a 2025-12-31 18:34
- Belém (America/Belem): 2025-01-01 15:34 a 2025-12-31 15:34

## Malha municipal

- Municípios: 144 (esperado: 144)
- Geometrias corrigidas com `make_valid`: 0
- CRS: EPSG:4326
- Municípios com pelo menos 1 foco: 141; sem foco: 3 (1500800 Ananindeua, 1501402 Belém, 1501501 Benevides)

## Concordância com a coluna `municipio` do INPE

Compara o município achado pela geometria (malha do IBGE) com o nome que o INPE escreveu, sem acento e em minúsculas. Só para focos que caíram em algum município.

- Concordantes: 18.363 de 18.366 (**99,98%**)

Focos que o INPE atribui ao Pará mas que não caem em nenhum polígono da malha (em geral, no litoral ou na divisa com outro estado):

| foco_id | lat | lon | data (UTC) | Município no INPE |
| --- | ---: | ---: | --- | --- |
| `5b7a4456-2ef4-3dfc-80aa-89db064dd7f6` | -2.12902 | -46.27204 | 2025-11-17 18:17 | CACHOEIRA DO PIRIÁ |

Pares mais frequentes de discordância:

| Município no INPE | Município pela geometria (IBGE) | Focos |
| --- | --- | ---: |
| ITAITUBA | Trairão | 1 |
| PORTO DE MOZ | Portel | 1 |
| ÓBIDOS | Oriximiná | 1 |

## 10 municípios com mais focos

| # | Código IBGE | Município | Focos |
| ---: | --- | --- | ---: |
| 1 | 1507300 | São Félix do Xingu | 829 |
| 2 | 1505486 | Pacajá | 823 |
| 3 | 1500602 | Altamira | 732 |
| 4 | 1504703 | Moju | 654 |
| 5 | 1505809 | Portel | 630 |
| 6 | 1505106 | Óbidos | 530 |
| 7 | 1505064 | Novo Repartimento | 514 |
| 8 | 1506187 | Rondon do Pará | 417 |
| 9 | 1500859 | Anapu | 372 |
| 10 | 1506583 | Santa Maria das Barreiras | 370 |

## Para a equipe

- [ ] Relatório lido (CA-1.6). Concordância acima de 95% ou diferença explicada no pull request.
