# Validação dos dados — focos do Pará 2012

Gerado por `ingestao/preparar.py --ano 2012 --fonte estado`. Os dados ficam fora do Git; este relatório é a prova de que fazem sentido (RF-1.7).

## Origem

| Arquivo | SHA-256 | URL |
| --- | --- | --- |
| `focos_br_pa_ref_2012.zip` | `3c0e22f657b94c2a…` | https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/anual/EstadosBr_sat_ref/PA/focos_br_pa_ref_2012.zip |
| `ibge_malha_pa_municipios.geojson` | `e29e2713ead7c74b…` | https://servicodados.ibge.gov.br/api/v3/malhas/estados/15?formato=application/vnd.geo+json&intrarregiao=municipio&qualidade=maxima |
| `ibge_localidades_pa.json` | `734d69f1c4e123d6…` | https://servicodados.ibge.gov.br/api/v1/localidades/estados/15/municipios |

Parquet gerado: `1e941b53e495f29bce648a155b29f451e82efe9cee9cb7b42261387461aeaa61` (SHA-256; o mesmo em toda execução, RNF-1.1).

## Focos

| Item | Quantidade |
| --- | ---: |
| Linhas lidas do CSV | 37.221 |
| Descartadas: lat/lon não numérica | 0 |
| Descartadas: lat/lon fora do Brasil | 0 |
| Descartadas: data_pas inválida | 0 |
| **Focos válidos (no Parquet)** | **37.221** |
| Focos dentro de algum município do Pará | 37.215 |
| Focos sem município (fora do Pará pela malha do IBGE) | 6 |
| Focos na divisa entre municípios (ficaram com o menor código) | 0 |

## Período encontrado

- UTC: 2012-01-02 16:59 a 2012-12-31 17:24
- Belém (America/Belem): 2012-01-02 13:59 a 2012-12-31 14:24

## Malha municipal

- Municípios: 144 (esperado: 144)
- Geometrias corrigidas com `make_valid`: 0
- CRS: EPSG:4326
- Municípios com pelo menos 1 foco: 143; sem foco: 1 (1500800 Ananindeua)

## Concordância com a coluna `municipio` do INPE

Compara o município achado pela geometria (malha do IBGE) com o nome que o INPE escreveu, sem acento e em minúsculas. Só para focos que caíram em algum município.

- Concordantes: 37.205 de 37.215 (**99,97%**)

Focos que o INPE atribui ao Pará mas que não caem em nenhum polígono da malha (em geral, no litoral ou na divisa com outro estado):

| foco_id | lat | lon | data (UTC) | Município no INPE |
| --- | ---: | ---: | --- | --- |
| `83d0f9f8-5aba-11e8-911c-28924ad12c5c` | -2.00400 | -46.24700 | 2012-10-24 16:11 | CACHOEIRA DO PIRIÁ |
| `83d0f9fd-5aba-11e8-911c-28924ad12c5c` | -2.00700 | -46.24100 | 2012-10-24 16:11 | CACHOEIRA DO PIRIÁ |
| `83d8c4d6-5aba-11e8-911c-28924ad12c5c` | -2.06100 | -46.27000 | 2012-11-28 16:41 | CACHOEIRA DO PIRIÁ |
| `83d9593c-5aba-11e8-911c-28924ad12c5c` | -1.99300 | -46.24800 | 2012-12-05 16:48 | CACHOEIRA DO PIRIÁ |
| `83d95970-5aba-11e8-911c-28924ad12c5c` | -1.29500 | -46.14300 | 2012-12-05 16:48 | VISEU |
| `83db90ec-5aba-11e8-911c-28924ad12c5c` | -1.55500 | -46.13700 | 2012-12-18 16:17 | VISEU |

Pares mais frequentes de discordância:

| Município no INPE | Município pela geometria (IBGE) | Focos |
| --- | --- | ---: |
| BUJARU | Concórdia do Pará | 5 |
| CAPITÃO POÇO | Garrafão do Norte | 2 |
| BUJARU | Acará | 1 |
| TAILÂNDIA | Acará | 1 |
| CAPITÃO POÇO | Santa Luzia do Pará | 1 |

## 10 municípios com mais focos

| # | Código IBGE | Município | Focos |
| ---: | --- | --- | ---: |
| 1 | 1507300 | São Félix do Xingu | 3.476 |
| 2 | 1500602 | Altamira | 2.884 |
| 3 | 1505031 | Novo Progresso | 1.730 |
| 4 | 1503606 | Itaituba | 1.479 |
| 5 | 1504703 | Moju | 968 |
| 6 | 1506583 | Santa Maria das Barreiras | 807 |
| 7 | 1505064 | Novo Repartimento | 797 |
| 8 | 1505486 | Pacajá | 791 |
| 9 | 1502764 | Cumaru do Norte | 752 |
| 10 | 1505106 | Óbidos | 749 |

## Para a equipe

- [ ] Relatório lido (CA-1.6). Concordância acima de 95% ou diferença explicada no pull request.
