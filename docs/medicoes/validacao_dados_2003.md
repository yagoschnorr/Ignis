# Validação dos dados — focos do Pará 2003

Gerado por `ingestao/preparar.py --ano 2003 --fonte estado`. Os dados ficam fora do Git; este relatório é a prova de que fazem sentido (RF-1.7).

## Origem

| Arquivo | SHA-256 | URL |
| --- | --- | --- |
| `focos_br_pa_ref_2003.zip` | `a9f6b7010756cfea…` | https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/anual/EstadosBr_sat_ref/PA/focos_br_pa_ref_2003.zip |
| `ibge_malha_pa_municipios.geojson` | `e29e2713ead7c74b…` | https://servicodados.ibge.gov.br/api/v3/malhas/estados/15?formato=application/vnd.geo+json&intrarregiao=municipio&qualidade=maxima |
| `ibge_localidades_pa.json` | `734d69f1c4e123d6…` | https://servicodados.ibge.gov.br/api/v1/localidades/estados/15/municipios |

Parquet gerado: `6e1efec88a3038b2672fea16e7da76dc97576a3fe73776f4742da8a17e0caab6` (SHA-256; o mesmo em toda execução, RNF-1.1).

## Focos

| Item | Quantidade |
| --- | ---: |
| Linhas lidas do CSV | 53.040 |
| Descartadas: lat/lon não numérica | 0 |
| Descartadas: lat/lon fora do Brasil | 0 |
| Descartadas: data_pas inválida | 0 |
| **Focos válidos (no Parquet)** | **53.040** |
| Focos dentro de algum município do Pará | 53.032 |
| Focos sem município (fora do Pará pela malha do IBGE) | 8 |
| Focos na divisa entre municípios (ficaram com o menor código) | 1 |

## Período encontrado

- UTC: 2003-01-01 16:08 a 2003-12-31 16:33
- Belém (America/Belem): 2003-01-01 13:08 a 2003-12-31 13:33

## Malha municipal

- Municípios: 144 (esperado: 144)
- Geometrias corrigidas com `make_valid`: 0
- CRS: EPSG:4326
- Municípios com pelo menos 1 foco: 143; sem foco: 1 (1504422 Marituba)

## Concordância com a coluna `municipio` do INPE

Compara o município achado pela geometria (malha do IBGE) com o nome que o INPE escreveu, sem acento e em minúsculas. Só para focos que caíram em algum município.

- Concordantes: 53.016 de 53.032 (**99,97%**)

Focos que o INPE atribui ao Pará mas que não caem em nenhum polígono da malha (em geral, no litoral ou na divisa com outro estado):

| foco_id | lat | lon | data (UTC) | Município no INPE |
| --- | ---: | ---: | --- | --- |
| `854fb434-5aba-11e8-911c-28924ad12c5c` | -1.51400 | -46.14100 | 2003-08-25 16:32 | VISEU |
| `87393f65-5aba-11e8-911c-28924ad12c5c` | -1.50600 | -46.15100 | 2003-05-28 16:39 | VISEU |
| `878525f3-5aba-11e8-911c-28924ad12c5c` | -2.06700 | -46.26600 | 2003-12-03 16:08 | CACHOEIRA DO PIRIÁ |
| `8786d45e-5aba-11e8-911c-28924ad12c5c` | -1.80000 | -46.23900 | 2003-12-08 16:27 | CACHOEIRA DO PIRIÁ |
| `8786d4c5-5aba-11e8-911c-28924ad12c5c` | -2.13200 | -46.28500 | 2003-12-08 16:27 | CACHOEIRA DO PIRIÁ |
| `87887fad-5aba-11e8-911c-28924ad12c5c` | -1.53200 | -46.14100 | 2003-12-19 16:09 | VISEU |
| `878994dd-5aba-11e8-911c-28924ad12c5c` | -2.23500 | -46.41700 | 2003-12-24 16:27 | CACHOEIRA DO PIRIÁ |
| `87899566-5aba-11e8-911c-28924ad12c5c` | -2.23600 | -46.42900 | 2003-12-24 16:27 | CACHOEIRA DO PIRIÁ |

Pares mais frequentes de discordância:

| Município no INPE | Município pela geometria (IBGE) | Focos |
| --- | --- | ---: |
| CAPITÃO POÇO | Garrafão do Norte | 4 |
| BUJARU | Concórdia do Pará | 2 |
| SÃO MIGUEL DO GUAMÁ | Irituia | 2 |
| SÃO FRANCISCO DO PARÁ | Igarapé-Açu | 1 |
| NOVO REPARTIMENTO | Pacajá | 1 |
| SÃO DOMINGOS DO CAPIM | Aurora do Pará | 1 |
| ULIANÓPOLIS | Paragominas | 1 |
| ALTAMIRA | Novo Progresso | 1 |
| BUJARU | Acará | 1 |
| SÃO DOMINGOS DO CAPIM | Concórdia do Pará | 1 |

## 10 municípios com mais focos

| # | Código IBGE | Município | Focos |
| ---: | --- | --- | ---: |
| 1 | 1507300 | São Félix do Xingu | 4.984 |
| 2 | 1504208 | Marabá | 2.067 |
| 3 | 1506708 | Santana do Araguaia | 2.013 |
| 4 | 1500602 | Altamira | 2.002 |
| 5 | 1505031 | Novo Progresso | 1.995 |
| 6 | 1502764 | Cumaru do Norte | 1.697 |
| 7 | 1505064 | Novo Repartimento | 1.452 |
| 8 | 1503606 | Itaituba | 1.447 |
| 9 | 1506583 | Santa Maria das Barreiras | 1.301 |
| 10 | 1505502 | Paragominas | 1.219 |

## Para a equipe

- [ ] Relatório lido (CA-1.6). Concordância acima de 95% ou diferença explicada no pull request.
