# Validação dos dados — focos do Pará 2020

Gerado por `ingestao/preparar.py --ano 2020 --fonte estado`. Os dados ficam fora do Git; este relatório é a prova de que fazem sentido (RF-1.7).

## Origem

| Arquivo | SHA-256 | URL |
| --- | --- | --- |
| `focos_br_pa_ref_2020.zip` | `0d4e7207157c8480…` | https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/anual/EstadosBr_sat_ref/PA/focos_br_pa_ref_2020.zip |
| `ibge_malha_pa_municipios.geojson` | `e29e2713ead7c74b…` | https://servicodados.ibge.gov.br/api/v3/malhas/estados/15?formato=application/vnd.geo+json&intrarregiao=municipio&qualidade=maxima |
| `ibge_localidades_pa.json` | `734d69f1c4e123d6…` | https://servicodados.ibge.gov.br/api/v1/localidades/estados/15/municipios |

Parquet gerado: `843bfbb916ce406267d41358f281e16fcfcb9f093c79ef0017abd8c8e5cb10e1` (SHA-256; o mesmo em toda execução, RNF-1.1).

## Focos

| Item | Quantidade |
| --- | ---: |
| Linhas lidas do CSV | 38.603 |
| Descartadas: lat/lon não numérica | 0 |
| Descartadas: lat/lon fora do Brasil | 0 |
| Descartadas: data_pas inválida | 0 |
| **Focos válidos (no Parquet)** | **38.603** |
| Focos dentro de algum município do Pará | 38.603 |
| Focos sem município (fora do Pará pela malha do IBGE) | 0 |
| Focos na divisa entre municípios (ficaram com o menor código) | 0 |

## Período encontrado

- UTC: 2020-01-03 16:40 a 2020-12-31 16:20
- Belém (America/Belem): 2020-01-03 13:40 a 2020-12-31 13:20

## Malha municipal

- Municípios: 144 (esperado: 144)
- Geometrias corrigidas com `make_valid`: 0
- CRS: EPSG:4326
- Municípios com pelo menos 1 foco: 143; sem foco: 1 (1504422 Marituba)

## Concordância com a coluna `municipio` do INPE

Compara o município achado pela geometria (malha do IBGE) com o nome que o INPE escreveu, sem acento e em minúsculas. Só para focos que caíram em algum município.

- Concordantes: 38.591 de 38.603 (**99,97%**)

Pares mais frequentes de discordância:

| Município no INPE | Município pela geometria (IBGE) | Focos |
| --- | --- | ---: |
| BUJARU | Concórdia do Pará | 3 |
| BAGRE | Portel | 1 |
| SANTA LUZIA DO PARÁ | Capitão Poço | 1 |
| ÓBIDOS | Oriximiná | 1 |
| ANAPU | Pacajá | 1 |
| SÃO CAETANO DE ODIVELAS | São João da Ponta | 1 |
| AURORA DO PARÁ | Ipixuna do Pará | 1 |
| ALENQUER | Curuá | 1 |
| CAPITÃO POÇO | Santa Luzia do Pará | 1 |
| CURUÁ | Alenquer | 1 |

## 10 municípios com mais focos

| # | Código IBGE | Município | Focos |
| ---: | --- | --- | ---: |
| 1 | 1507300 | São Félix do Xingu | 5.290 |
| 2 | 1500602 | Altamira | 4.865 |
| 3 | 1505031 | Novo Progresso | 2.376 |
| 4 | 1503606 | Itaituba | 1.799 |
| 5 | 1505809 | Portel | 1.163 |
| 6 | 1505486 | Pacajá | 986 |
| 7 | 1503754 | Jacareacanga | 860 |
| 8 | 1508050 | Trairão | 788 |
| 9 | 1506195 | Rurópolis | 771 |
| 10 | 1506583 | Santa Maria das Barreiras | 749 |

## Para a equipe

- [ ] Relatório lido (CA-1.6). Concordância acima de 95% ou diferença explicada no pull request.
