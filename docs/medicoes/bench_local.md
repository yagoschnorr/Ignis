# Bench local — processar_municipio (Fase 2)

Gerado por `scripts/bench_local.py` (3 repetições). 144 municípios, focos de 2024 (56.068 focos contados), DPI 150, densidade desligada.
Máquina: AMD Ryzen 5 5600X 6-Core Processor, 12 CPUs lógicas, Python 3.11.18.

| Modo | Média (s) | Desvio (s) | Média por município (s) | Ganho sobre o sequencial |
| --- | ---: | ---: | ---: | ---: |
| sequencial | 8,71 | 0,05 | 0,060 | 1,00× |
| 1 processo(s) | 8,85 | 0,08 | 0,061 | 0,98× |
| 2 processo(s) | 4,51 | 0,03 | 0,031 | 1,93× |
| 4 processo(s) | 2,33 | 0,02 | 0,016 | 3,74× |

Tempo médio por município (sequencial): **0,060 s**. Meta no EC2 (RNF-2.3): pelo menos 0,83 s por tarefa.

A criação dos processos fica fora da medição (aquecimento antes de medir). Os tempos nesta máquina não são os do EC2 (t3.small tem 2 vCPUs): a Fase 6 mede de novo.
CSV desta medição: `bench_local.csv`.
