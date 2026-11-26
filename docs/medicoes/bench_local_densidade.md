# Bench local — processar_municipio (Fase 2)

Gerado por `scripts/bench_local.py` (3 repetições). 144 municípios, focos de 2024 (56.068 focos contados), DPI 150, densidade ligada.
Máquina: AMD Ryzen 5 5600X 6-Core Processor, 12 CPUs lógicas, Python 3.11.18.

| Modo | Média (s) | Desvio (s) | Média por município (s) | Ganho sobre o sequencial |
| --- | ---: | ---: | ---: | ---: |
| sequencial | 33,57 | 2,23 | 0,233 | 1,00× |
| 1 processo(s) | 32,25 | 0,06 | 0,224 | 1,04× |
| 2 processo(s) | 18,93 | 0,07 | 0,131 | 1,77× |
| 4 processo(s) | 15,34 | 0,02 | 0,107 | 2,19× |

Tempo médio por município (sequencial): **0,233 s**. Meta no EC2 (RNF-2.3): pelo menos 0,83 s por tarefa.

A criação dos processos fica fora da medição (aquecimento antes de medir). Os tempos nesta máquina não são os do EC2 (t3.small tem 2 vCPUs): a Fase 6 mede de novo.
CSV desta medição: `bench_local_densidade.csv`.
