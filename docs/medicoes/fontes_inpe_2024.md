# Fontes de focos do INPE — 2024

Gerado por `ingestao/comparar_fontes.py --ano 2024`. Servidor de arquivos do Programa Queimadas (seção 3 do plano).

| Fonte | Conteúdo | Zip (MB) | Linhas | Focos no Pará | Colunas |
| --- | --- | ---: | ---: | ---: | ---: |
| `estado` | Só o Pará, satélite de referência | 2,1 | 56.070 | 56.070 | 9 |
| `brasil` | Brasil inteiro, satélite de referência | 10,7 | 278.299 | 56.070 | 9 |
| `todos` | Brasil inteiro, todos os satélites | 117,0 | 8.144.823 | 1.824.366 | 13 |

## Cabeçalhos

- `estado` (focos_br_pa_ref_2024.zip, SHA-256 `cfc61c80fff2a365…`): `id_bdq,foco_id,lat,lon,data_pas,pais,estado,municipio,bioma`
- `brasil` (focos_br_ref_2024.zip, SHA-256 `a2cec2f67483a4a9…`): `id_bdq,foco_id,lat,lon,data_pas,pais,estado,municipio,bioma`
- `todos` (focos_br_todos-sats_2024.zip, SHA-256 `5a742d9be4224e6a…`): `latitude,longitude,data_pas,satelite,pais,estado,municipio,bioma,numero_dias_sem_chuva,precipitacao,risco_fogo,id_area_industrial,frp`

## `estado` × `brasil` filtrado

Depois do parser, a fonte `brasil` filtrada pelo Pará tem 56.070 focos e a `estado` tem 56.070. Conteúdo idêntico: **sim**.

## Focos do Pará por satélite (fonte `todos`)

| Satélite | Focos |
| --- | ---: |
| NOAA-21 | 447.299 |
| NOAA-20 | 446.393 |
| GOES-16 | 305.174 |
| NPP-375 | 224.468 |
| NPP-375D | 200.559 |
| AQUA_M-T | 56.070 |
| METOP-B | 45.428 |
| METOP-C | 38.836 |
| TERRA_M-M | 29.886 |
| TERRA_M-T | 13.872 |
| AQUA_M-M | 11.366 |
| MSG-03 | 5.015 |

O satélite **AQUA_M-T** tem exatamente 56.070 focos no Pará, o mesmo número da fonte `estado`: é o satélite de referência deste ano.

## Observações

- `estado` e `brasil` têm o mesmo cabeçalho de 9 colunas, com `foco_id` (identificador do foco).
- `todos` tem outro cabeçalho: `latitude`/`longitude` em vez de `lat`/`lon`, a coluna `satelite` e **nenhum identificador** (`foco_id` ou `id_bdq`). O sistema não usa essa fonte (decisão D-1.5 em `docs/decisoes.md`).
- O mesmo fogo é detectado por vários satélites na fonte `todos`; contar essas linhas como focos diferentes multiplica a contagem. O satélite de referência existe justamente para comparar períodos com um único satélite.
