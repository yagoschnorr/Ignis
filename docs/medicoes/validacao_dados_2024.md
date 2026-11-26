# Validação dos dados — focos do Pará 2024

Gerado por `ingestao/preparar.py --ano 2024 --fonte estado`. Os dados ficam fora do Git; este relatório é a prova de que fazem sentido (RF-1.7).

## Origem

| Arquivo | SHA-256 | URL |
| --- | --- | --- |
| `focos_br_pa_ref_2024.zip` | `cfc61c80fff2a365…` | https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/anual/EstadosBr_sat_ref/PA/focos_br_pa_ref_2024.zip |
| `ibge_malha_pa_municipios.geojson` | `e29e2713ead7c74b…` | https://servicodados.ibge.gov.br/api/v3/malhas/estados/15?formato=application/vnd.geo+json&intrarregiao=municipio&qualidade=maxima |
| `ibge_localidades_pa.json` | `734d69f1c4e123d6…` | https://servicodados.ibge.gov.br/api/v1/localidades/estados/15/municipios |

Parquet gerado: `aa571f91424d29accf6aeccd78d6cea9eb16eb56951690f47d1babc6060b0aee` (SHA-256; o mesmo em toda execução, RNF-1.1).

## Focos

| Item | Quantidade |
| --- | ---: |
| Linhas lidas do CSV | 56.070 |
| Descartadas: lat/lon não numérica | 0 |
| Descartadas: lat/lon fora do Brasil | 0 |
| Descartadas: data_pas inválida | 0 |
| **Focos válidos (no Parquet)** | **56.070** |
| Focos dentro de algum município do Pará | 56.068 |
| Focos sem município (fora do Pará pela malha do IBGE) | 2 |
| Focos na divisa entre municípios (ficaram com o menor código) | 0 |

## Período encontrado

- UTC: 2024-01-01 18:04 a 2024-12-31 17:53
- Belém (America/Belem): 2024-01-01 15:04 a 2024-12-31 14:53

## Malha municipal

- Municípios: 144 (esperado: 144)
- Geometrias corrigidas com `make_valid`: 0
- CRS: EPSG:4326
- Municípios com pelo menos 1 foco: 141; sem foco: 3 (1500800 Ananindeua, 1501501 Benevides, 1504422 Marituba)

## Concordância com a coluna `municipio` do INPE

Compara o município achado pela geometria (malha do IBGE) com o nome que o INPE escreveu, sem acento e em minúsculas. Só para focos que caíram em algum município.

- Concordantes: 56.064 de 56.068 (**99,99%**)

Focos que o INPE atribui ao Pará mas que não caem em nenhum polígono da malha (em geral, no litoral ou na divisa com outro estado):

| foco_id | lat | lon | data (UTC) | Município no INPE |
| --- | ---: | ---: | --- | --- |
| `8d51d312-1729-3dcc-9915-8fa016b347ed` | -1.65632 | -46.15934 | 2024-10-04 16:48 | VISEU |
| `d5444ec6-7347-3bd9-b685-fa5522300855` | -2.17868 | -46.30852 | 2024-12-13 17:26 | CACHOEIRA DO PIRIÁ |

Pares mais frequentes de discordância:

| Município no INPE | Município pela geometria (IBGE) | Focos |
| --- | --- | ---: |
| SÃO MIGUEL DO GUAMÁ | Irituia | 2 |
| TRAIRÃO | Itaituba | 1 |
| BUJARU | Concórdia do Pará | 1 |

## 10 municípios com mais focos

| # | Código IBGE | Município | Focos |
| ---: | --- | --- | ---: |
| 1 | 1507300 | São Félix do Xingu | 7.356 |
| 2 | 1500602 | Altamira | 5.996 |
| 3 | 1505031 | Novo Progresso | 4.787 |
| 4 | 1503606 | Itaituba | 3.334 |
| 5 | 1505809 | Portel | 1.925 |
| 6 | 1503754 | Jacareacanga | 1.701 |
| 7 | 1505437 | Ourilândia do Norte | 1.625 |
| 8 | 1502764 | Cumaru do Norte | 1.347 |
| 9 | 1506708 | Santana do Araguaia | 1.222 |
| 10 | 1504703 | Moju | 1.133 |

## Para a equipe

- [ ] Relatório lido (CA-1.6). Concordância acima de 95% ou diferença explicada no pull request.
