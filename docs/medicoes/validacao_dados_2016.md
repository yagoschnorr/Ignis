# Validação dos dados — focos do Pará 2016

Gerado por `ingestao/preparar.py --ano 2016 --fonte estado`. Os dados ficam fora do Git; este relatório é a prova de que fazem sentido (RF-1.7).

## Origem

| Arquivo | SHA-256 | URL |
| --- | --- | --- |
| `focos_br_pa_ref_2016.zip` | `e3b3210e9b7731e6…` | https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/anual/EstadosBr_sat_ref/PA/focos_br_pa_ref_2016.zip |
| `ibge_malha_pa_municipios.geojson` | `e29e2713ead7c74b…` | https://servicodados.ibge.gov.br/api/v3/malhas/estados/15?formato=application/vnd.geo+json&intrarregiao=municipio&qualidade=maxima |
| `ibge_localidades_pa.json` | `734d69f1c4e123d6…` | https://servicodados.ibge.gov.br/api/v1/localidades/estados/15/municipios |

Parquet gerado: `d5b149ea045037a469287df17e5c8eb2ea9cf163504e5dc33fe8f823ea02d57b` (SHA-256; o mesmo em toda execução, RNF-1.1).

## Focos

| Item | Quantidade |
| --- | ---: |
| Linhas lidas do CSV | 29.724 |
| Descartadas: lat/lon não numérica | 0 |
| Descartadas: lat/lon fora do Brasil | 0 |
| Descartadas: data_pas inválida | 0 |
| **Focos válidos (no Parquet)** | **29.724** |
| Focos dentro de algum município do Pará | 29.721 |
| Focos sem município (fora do Pará pela malha do IBGE) | 3 |
| Focos na divisa entre municípios (ficaram com o menor código) | 1 |

## Período encontrado

- UTC: 2016-01-01 16:34 a 2016-12-30 17:00
- Belém (America/Belem): 2016-01-01 13:34 a 2016-12-30 14:00

## Malha municipal

- Municípios: 144 (esperado: 144)
- Geometrias corrigidas com `make_valid`: 0
- CRS: EPSG:4326
- Municípios com pelo menos 1 foco: 142; sem foco: 2 (1500800 Ananindeua, 1504422 Marituba)

## Concordância com a coluna `municipio` do INPE

Compara o município achado pela geometria (malha do IBGE) com o nome que o INPE escreveu, sem acento e em minúsculas. Só para focos que caíram em algum município.

- Concordantes: 29.715 de 29.721 (**99,98%**)

Focos que o INPE atribui ao Pará mas que não caem em nenhum polígono da malha (em geral, no litoral ou na divisa com outro estado):

| foco_id | lat | lon | data (UTC) | Município no INPE |
| --- | ---: | ---: | --- | --- |
| `84ca3004-5aba-11e8-911c-28924ad12c5c` | -2.24300 | -46.37400 | 2016-10-17 16:23 | CACHOEIRA DO PIRIÁ |
| `84d555ab-5aba-11e8-911c-28924ad12c5c` | -1.82600 | -46.21100 | 2016-12-11 16:29 | CACHOEIRA DO PIRIÁ |
| `86d2d442-5aba-11e8-911c-28924ad12c5c` | -1.81400 | -46.22100 | 2016-10-15 16:35 | CACHOEIRA DO PIRIÁ |

Pares mais frequentes de discordância:

| Município no INPE | Município pela geometria (IBGE) | Focos |
| --- | --- | ---: |
| SAPUCAIA | Curionópolis | 1 |
| CURUÇÁ | Marapanim | 1 |
| CAPITÃO POÇO | Garrafão do Norte | 1 |
| SÃO MIGUEL DO GUAMÁ | Bonito | 1 |
| NOVA ESPERANÇA DO PIRIÁ | Garrafão do Norte | 1 |
| CURUÁ | Óbidos | 1 |

## 10 municípios com mais focos

| # | Código IBGE | Município | Focos |
| ---: | --- | --- | ---: |
| 1 | 1500602 | Altamira | 1.951 |
| 2 | 1507300 | São Félix do Xingu | 1.407 |
| 3 | 1505031 | Novo Progresso | 1.355 |
| 4 | 1505809 | Portel | 1.135 |
| 5 | 1505486 | Pacajá | 957 |
| 6 | 1504703 | Moju | 876 |
| 7 | 1503606 | Itaituba | 798 |
| 8 | 1500206 | Acará | 752 |
| 9 | 1505064 | Novo Repartimento | 709 |
| 10 | 1503754 | Jacareacanga | 671 |

## Para a equipe

- [ ] Relatório lido (CA-1.6). Concordância acima de 95% ou diferença explicada no pull request.
