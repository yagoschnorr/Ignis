# Focos de queimada no Pará por ano (satélite de referência)

Gerado por `ingestao/resumir_anos.py` a partir dos Parquets de `dados/processados/`. Concordância = município pela geometria do IBGE igual ao nome do INPE (sem acento). Fonte `estado` = zip só do Pará; `brasil` = arquivo do Brasil filtrado pelo Pará.

| Ano | Focos | Municípios com foco | Sem município | Concordância | Município com mais focos | Fonte |
| ---: | ---: | ---: | ---: | ---: | --- | --- |
| 2003 | 53.040 | 143 | 8 | 99,97% | São Félix do Xingu (4.984) | `estado` |
| 2004 | 74.214 | 142 | 7 | 99,97% | São Félix do Xingu (9.347) | `estado` |
| 2005 | 71.477 | 142 | 5 | 99,98% | São Félix do Xingu (13.079) | `estado` |
| 2006 | 55.840 | 144 | 5 | 99,98% | São Félix do Xingu (7.563) | `estado` |
| 2007 | 68.491 | 143 | 4 | 99,98% | São Félix do Xingu (10.580) | `estado` |
| 2008 | 48.449 | 143 | 6 | 99,98% | São Félix do Xingu (6.742) | `estado` |
| 2009 | 41.664 | 143 | 2 | 99,98% | São Félix do Xingu (2.757) | `estado` |
| 2010 | 57.196 | 143 | 3 | 99,99% | São Félix do Xingu (10.054) | `estado` |
| 2011 | 26.563 | 143 | 5 | 99,94% | São Félix do Xingu (1.503) | `estado` |
| 2012 | 37.221 | 143 | 6 | 99,97% | São Félix do Xingu (3.476) | `estado` |
| 2013 | 24.046 | 141 | 2 | 99,97% | São Félix do Xingu (953) | `estado` |
| 2014 | 35.526 | 143 | 4 | 99,98% | Altamira (2.616) | `estado` |
| 2015 | 43.164 | 143 | 3 | 99,98% | São Félix do Xingu (3.925) | `estado` |
| 2016 | 29.724 | 142 | 3 | 99,98% | Altamira (1.951) | `estado` |
| 2017 | 49.770 | 143 | 3 | 99,98% | São Félix do Xingu (6.749) | `estado` |
| 2018 | 22.080 | 140 | 2 | 99,99% | Altamira (1.803) | `estado` |
| 2019 | 30.165 | 142 | 4 | 100,00% | Altamira (3.802) | `estado` |
| 2020 | 38.603 | 143 | 0 | 99,97% | São Félix do Xingu (5.290) | `estado` |
| 2021 | 22.876 | 140 | 3 | 100,00% | Altamira (2.934) | `estado` |
| 2022 | 41.421 | 141 | 2 | 99,99% | São Félix do Xingu (5.249) | `estado` |
| 2023 | 41.715 | 144 | 2 | 99,99% | Altamira (3.553) | `estado` |
| 2024 | 56.070 | 141 | 2 | 99,99% | São Félix do Xingu (7.356) | `estado` |
| 2025 | 18.367 | 141 | 1 | 99,98% | São Félix do Xingu (829) | `brasil` |

- Total de 23 anos: 987.682 focos.
- Ano com mais focos: 2004 (74.214); com menos: 2025 (18.367).
- Os números são do satélite de referência do INPE, que serve para comparar anos entre si; não são o total de detecções de todos os satélites.
