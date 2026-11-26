# Validação dos dados — focos do Pará 2009

Gerado por `ingestao/preparar.py --ano 2009 --fonte estado`. Os dados ficam fora do Git; este relatório é a prova de que fazem sentido (RF-1.7).

## Origem

| Arquivo | SHA-256 | URL |
| --- | --- | --- |
| `focos_br_pa_ref_2009.zip` | `5e512026456d70be…` | https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/anual/EstadosBr_sat_ref/PA/focos_br_pa_ref_2009.zip |
| `ibge_malha_pa_municipios.geojson` | `e29e2713ead7c74b…` | https://servicodados.ibge.gov.br/api/v3/malhas/estados/15?formato=application/vnd.geo+json&intrarregiao=municipio&qualidade=maxima |
| `ibge_localidades_pa.json` | `734d69f1c4e123d6…` | https://servicodados.ibge.gov.br/api/v1/localidades/estados/15/municipios |

Parquet gerado: `91f4195715b565eb358bada51225ba47b9e0732058bfd20b6e7c1db07994e8ce` (SHA-256; o mesmo em toda execução, RNF-1.1).

## Focos

| Item | Quantidade |
| --- | ---: |
| Linhas lidas do CSV | 41.664 |
| Descartadas: lat/lon não numérica | 0 |
| Descartadas: lat/lon fora do Brasil | 0 |
| Descartadas: data_pas inválida | 0 |
| **Focos válidos (no Parquet)** | **41.664** |
| Focos dentro de algum município do Pará | 41.662 |
| Focos sem município (fora do Pará pela malha do IBGE) | 2 |
| Focos na divisa entre municípios (ficaram com o menor código) | 0 |

## Período encontrado

- UTC: 2009-01-02 16:56 a 2009-12-31 16:38
- Belém (America/Belem): 2009-01-02 13:56 a 2009-12-31 13:38

## Malha municipal

- Municípios: 144 (esperado: 144)
- Geometrias corrigidas com `make_valid`: 0
- CRS: EPSG:4326
- Municípios com pelo menos 1 foco: 143; sem foco: 1 (1504422 Marituba)

## Concordância com a coluna `municipio` do INPE

Compara o município achado pela geometria (malha do IBGE) com o nome que o INPE escreveu, sem acento e em minúsculas. Só para focos que caíram em algum município.

- Concordantes: 41.652 de 41.662 (**99,98%**)

Focos que o INPE atribui ao Pará mas que não caem em nenhum polígono da malha (em geral, no litoral ou na divisa com outro estado):

| foco_id | lat | lon | data (UTC) | Município no INPE |
| --- | ---: | ---: | --- | --- |
| `82fac7c7-5aba-11e8-911c-28924ad12c5c` | -1.82800 | -46.21100 | 2009-11-08 16:20 | CACHOEIRA DO PIRIÁ |
| `83026f44-5aba-11e8-911c-28924ad12c5c` | -2.64400 | -46.58700 | 2009-12-08 16:32 | PARAGOMINAS |

Pares mais frequentes de discordância:

| Município no INPE | Município pela geometria (IBGE) | Focos |
| --- | --- | ---: |
| BUJARU | Concórdia do Pará | 4 |
| MOJU | Igarapé-Miri | 1 |
| SÃO MIGUEL DO GUAMÁ | Irituia | 1 |
| ITAITUBA | Jacareacanga | 1 |
| BUJARU | Acará | 1 |
| CURIONÓPOLIS | Eldorado do Carajás | 1 |
| MARABÁ | Itupiranga | 1 |

## 10 municípios com mais focos

| # | Código IBGE | Município | Focos |
| ---: | --- | --- | ---: |
| 1 | 1507300 | São Félix do Xingu | 2.757 |
| 2 | 1500602 | Altamira | 1.937 |
| 3 | 1505064 | Novo Repartimento | 1.781 |
| 4 | 1503606 | Itaituba | 1.634 |
| 5 | 1505486 | Pacajá | 1.535 |
| 6 | 1504703 | Moju | 1.341 |
| 7 | 1505106 | Óbidos | 1.111 |
| 8 | 1500206 | Acará | 958 |
| 9 | 1506195 | Rurópolis | 875 |
| 10 | 1505031 | Novo Progresso | 860 |

## Para a equipe

- [ ] Relatório lido (CA-1.6). Concordância acima de 95% ou diferença explicada no pull request.
