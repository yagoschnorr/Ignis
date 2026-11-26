# Validação dos dados — focos do Pará 2007

Gerado por `ingestao/preparar.py --ano 2007 --fonte estado`. Os dados ficam fora do Git; este relatório é a prova de que fazem sentido (RF-1.7).

## Origem

| Arquivo | SHA-256 | URL |
| --- | --- | --- |
| `focos_br_pa_ref_2007.zip` | `1714376ccdb7a599…` | https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/anual/EstadosBr_sat_ref/PA/focos_br_pa_ref_2007.zip |
| `ibge_malha_pa_municipios.geojson` | `e29e2713ead7c74b…` | https://servicodados.ibge.gov.br/api/v3/malhas/estados/15?formato=application/vnd.geo+json&intrarregiao=municipio&qualidade=maxima |
| `ibge_localidades_pa.json` | `734d69f1c4e123d6…` | https://servicodados.ibge.gov.br/api/v1/localidades/estados/15/municipios |

Parquet gerado: `0f65fa62eb60629b9ff37977e98b2329f5a22b9c1bdad4ad609a42c165b83e12` (SHA-256; o mesmo em toda execução, RNF-1.1).

## Focos

| Item | Quantidade |
| --- | ---: |
| Linhas lidas do CSV | 68.491 |
| Descartadas: lat/lon não numérica | 0 |
| Descartadas: lat/lon fora do Brasil | 0 |
| Descartadas: data_pas inválida | 0 |
| **Focos válidos (no Parquet)** | **68.491** |
| Focos dentro de algum município do Pará | 68.487 |
| Focos sem município (fora do Pará pela malha do IBGE) | 4 |
| Focos na divisa entre municípios (ficaram com o menor código) | 0 |

## Período encontrado

- UTC: 2007-01-01 16:29 a 2007-12-31 16:53
- Belém (America/Belem): 2007-01-01 13:29 a 2007-12-31 13:53

## Malha municipal

- Municípios: 144 (esperado: 144)
- Geometrias corrigidas com `make_valid`: 0
- CRS: EPSG:4326
- Municípios com pelo menos 1 foco: 143; sem foco: 1 (1504422 Marituba)

## Concordância com a coluna `municipio` do INPE

Compara o município achado pela geometria (malha do IBGE) com o nome que o INPE escreveu, sem acento e em minúsculas. Só para focos que caíram em algum município.

- Concordantes: 68.471 de 68.487 (**99,98%**)

Focos que o INPE atribui ao Pará mas que não caem em nenhum polígono da malha (em geral, no litoral ou na divisa com outro estado):

| foco_id | lat | lon | data (UTC) | Município no INPE |
| --- | ---: | ---: | --- | --- |
| `82a3df9c-5aba-11e8-911c-28924ad12c5c` | -1.42000 | -57.91700 | 2007-10-15 17:24 | FARO |
| `82ae542f-5aba-11e8-911c-28924ad12c5c` | -2.09800 | -46.26400 | 2007-11-20 16:59 | CACHOEIRA DO PIRIÁ |
| `86419890-5aba-11e8-911c-28924ad12c5c` | -1.42700 | -57.90100 | 2007-11-04 17:00 | FARO |
| `8856d458-5aba-11e8-911c-28924ad12c5c` | -1.80000 | -46.23700 | 2007-05-25 16:30 | CACHOEIRA DO PIRIÁ |

Pares mais frequentes de discordância:

| Município no INPE | Município pela geometria (IBGE) | Focos |
| --- | --- | ---: |
| BUJARU | Concórdia do Pará | 5 |
| NOVO PROGRESSO | Itaituba | 2 |
| SANTA LUZIA DO PARÁ | Capitão Poço | 1 |
| SÃO FÉLIX DO XINGU | Cumaru do Norte | 1 |
| REDENÇÃO | Santa Maria das Barreiras | 1 |
| URUARÁ | Medicilândia | 1 |
| ÓBIDOS | Oriximiná | 1 |
| TUCUMÃ | Ourilândia do Norte | 1 |
| MARABÁ | Itupiranga | 1 |
| SÃO MIGUEL DO GUAMÁ | Bonito | 1 |

## 10 municípios com mais focos

| # | Código IBGE | Município | Focos |
| ---: | --- | --- | ---: |
| 1 | 1507300 | São Félix do Xingu | 10.580 |
| 2 | 1505031 | Novo Progresso | 3.758 |
| 3 | 1502764 | Cumaru do Norte | 3.527 |
| 4 | 1500602 | Altamira | 3.395 |
| 5 | 1506708 | Santana do Araguaia | 3.254 |
| 6 | 1506583 | Santa Maria das Barreiras | 2.894 |
| 7 | 1504208 | Marabá | 2.153 |
| 8 | 1505064 | Novo Repartimento | 2.090 |
| 9 | 1503606 | Itaituba | 1.513 |
| 10 | 1503705 | Itupiranga | 1.243 |

## Para a equipe

- [ ] Relatório lido (CA-1.6). Concordância acima de 95% ou diferença explicada no pull request.
