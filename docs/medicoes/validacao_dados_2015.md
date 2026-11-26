# Validação dos dados — focos do Pará 2015

Gerado por `ingestao/preparar.py --ano 2015 --fonte estado`. Os dados ficam fora do Git; este relatório é a prova de que fazem sentido (RF-1.7).

## Origem

| Arquivo | SHA-256 | URL |
| --- | --- | --- |
| `focos_br_pa_ref_2015.zip` | `4d5ce93374bc75c0…` | https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/anual/EstadosBr_sat_ref/PA/focos_br_pa_ref_2015.zip |
| `ibge_malha_pa_municipios.geojson` | `e29e2713ead7c74b…` | https://servicodados.ibge.gov.br/api/v3/malhas/estados/15?formato=application/vnd.geo+json&intrarregiao=municipio&qualidade=maxima |
| `ibge_localidades_pa.json` | `734d69f1c4e123d6…` | https://servicodados.ibge.gov.br/api/v1/localidades/estados/15/municipios |

Parquet gerado: `66e97a85aff0291b98087a212b1ca63e8f350b8b40f040aeb26f6b7e361a347a` (SHA-256; o mesmo em toda execução, RNF-1.1).

## Focos

| Item | Quantidade |
| --- | ---: |
| Linhas lidas do CSV | 43.164 |
| Descartadas: lat/lon não numérica | 0 |
| Descartadas: lat/lon fora do Brasil | 0 |
| Descartadas: data_pas inválida | 0 |
| **Focos válidos (no Parquet)** | **43.164** |
| Focos dentro de algum município do Pará | 43.161 |
| Focos sem município (fora do Pará pela malha do IBGE) | 3 |
| Focos na divisa entre municípios (ficaram com o menor código) | 0 |

## Período encontrado

- UTC: 2015-01-01 17:05 a 2015-12-31 17:31
- Belém (America/Belem): 2015-01-01 14:05 a 2015-12-31 14:31

## Malha municipal

- Municípios: 144 (esperado: 144)
- Geometrias corrigidas com `make_valid`: 0
- CRS: EPSG:4326
- Municípios com pelo menos 1 foco: 143; sem foco: 1 (1504422 Marituba)

## Concordância com a coluna `municipio` do INPE

Compara o município achado pela geometria (malha do IBGE) com o nome que o INPE escreveu, sem acento e em minúsculas. Só para focos que caíram em algum município.

- Concordantes: 43.153 de 43.161 (**99,98%**)

Focos que o INPE atribui ao Pará mas que não caem em nenhum polígono da malha (em geral, no litoral ou na divisa com outro estado):

| foco_id | lat | lon | data (UTC) | Município no INPE |
| --- | ---: | ---: | --- | --- |
| `847b655b-5aba-11e8-911c-28924ad12c5c` | -1.38500 | -57.95600 | 2015-10-18 16:54 | FARO |
| `847e19a0-5aba-11e8-911c-28924ad12c5c` | -1.42700 | -57.85900 | 2015-10-23 17:13 | FARO |
| `848c1c24-5aba-11e8-911c-28924ad12c5c` | -2.26100 | -46.41600 | 2015-12-02 16:23 | CACHOEIRA DO PIRIÁ |

Pares mais frequentes de discordância:

| Município no INPE | Município pela geometria (IBGE) | Focos |
| --- | --- | ---: |
| CAPITÃO POÇO | Garrafão do Norte | 2 |
| BUJARU | Concórdia do Pará | 2 |
| REDENÇÃO | Pau D'Arco | 1 |
| SÃO MIGUEL DO GUAMÁ | Irituia | 1 |
| SÃO FRANCISCO DO PARÁ | Igarapé-Açu | 1 |
| SANTA LUZIA DO PARÁ | Capitão Poço | 1 |

## 10 municípios com mais focos

| # | Código IBGE | Município | Focos |
| ---: | --- | --- | ---: |
| 1 | 1507300 | São Félix do Xingu | 3.925 |
| 2 | 1500602 | Altamira | 3.036 |
| 3 | 1505031 | Novo Progresso | 1.896 |
| 4 | 1503606 | Itaituba | 1.621 |
| 5 | 1505486 | Pacajá | 1.200 |
| 6 | 1505809 | Portel | 1.006 |
| 7 | 1505650 | Placas | 983 |
| 8 | 1504208 | Marabá | 877 |
| 9 | 1505502 | Paragominas | 849 |
| 10 | 1504703 | Moju | 823 |

## Para a equipe

- [ ] Relatório lido (CA-1.6). Concordância acima de 95% ou diferença explicada no pull request.
