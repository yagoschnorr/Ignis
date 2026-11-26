# Spec — Fase 2: núcleo do processamento paralelo (local)

> Depende de: Fase 1 · Plano: `docs/PLANO.md`, seções 2 e 5 e Fase 2 · Contratos: C-3 (`resultados`), C-10

## 1. Objetivo

A função que processa um município, pura e testada, e a medição de quanto ela custa com 1, 2 e 4 processos. É o trecho mais cobrado na arguição.

## 2. Escopo

- **Dentro:** `processar_municipio`, regra de borda, mapa PNG, camada opcional de densidade, bench local, explicação de processos × threads.
- **Fora:** SQS, S3, DynamoDB (Fase 4).

## 3. Requisitos funcionais

- **RF-2.1** `servico_processamento/processamento.py` define `processar_municipio(cod_ibge, data_inicio, data_fim, focos, malha, dpi=150, densidade=False) -> dict` sem acesso a rede, disco fora de `/tmp` ou AWS. Retorno: `cod_ibge`, `nome`, `total_focos`, `focos_por_mes`, `focos_por_bioma`, `png` (bytes), `duracao_ms`.
- **RF-2.2 Regra de pertencimento.** Um foco pertence ao município cujo polígono o cobre (`covers`, borda incluída). Se o foco está exatamente na borda e outro município com código IBGE menor também o cobre, ele conta só para o de menor código. Resultado: nenhum foco é contado duas vezes e nenhum foco na borda se perde.
- **RF-2.3** Contagem em duas etapas: filtro por período em `data_local` (início 00:00 até fim 23:59:59.999 em Belém) e pelo retângulo envolvente; depois ponto em polígono vetorizado (`shapely`).
- **RF-2.4** `scripts/bench_local.py` processa os 144 municípios de 2024 em sequência e com `ProcessPoolExecutor` (contexto `spawn`) com 1, 2 e 4 processos, 3 repetições cada, e grava `docs/medicoes/bench_local.csv` com colunas `modo,processos,repeticao,segundos` e um resumo com média, desvio-padrão e tempo médio por município.
- **RF-2.5** Mapa: `matplotlib` com backend `Agg`; contorno do município, pontos dos focos, título com nome, período e total, crédito "Dados: Programa Queimadas/INPE"; município sem foco gera mapa com o texto "Nenhum foco no período". `densidade=True` acrescenta a camada KDE (trabalho real para calibrar a duração).

## 4. Requisitos não funcionais

- **RNF-2.1** Nenhum `sleep` ou espera artificial para aumentar a duração.
- **RNF-2.2** O mesmo município e período geram o mesmo `total_focos` em qualquer processo e qualquer ordem.
- **RNF-2.3** Meta de custo por tarefa no EC2: pelo menos 0,83 s (144 tarefas ÷ 4 processos = 36 por processo; 30 s ÷ 36 ≈ 0,83 s). Se o tempo local for muito menor, a equipe ajusta DPI ou densidade e registra.

## 5. Artefatos

`servico_processamento/processamento.py`, `scripts/bench_local.py`, `docs/medicoes/bench_local.csv`, `tests/test_processamento.py`, texto sobre GIL em `docs/decisoes.md`.

## 6. Critérios de aceitação

| ID | Critério | Como verificar |
| --- | --- | --- |
| CA-2.1 | Ponto dentro conta, fora não conta | Teste com polígonos sintéticos |
| CA-2.2 | Ponto na borda comum entre dois quadrados conta 1 vez, no de menor código | Teste |
| CA-2.3 | Soma dos 144 `total_focos` = focos cobertos por algum município na validação da Fase 1 | Teste com os dados reais (marcado `dados`) |
| CA-2.4 | `processar_municipio` não importa `boto3` nem abre conexão | Teste que bloqueia `socket` |
| CA-2.5 | Três mapas (grande, pequeno, sem focos) conferidos visualmente | Comentário no pull request com os nomes |
| CA-2.6 | `bench_local.csv` mostra ganho de 1 para 2 processos | Arquivo |
| CA-2.7 | Tempo médio por município anotado e comparado com 0,83 s | `docs/decisoes.md` |
| CA-2.8 | Explicação de processos × threads (GIL do CPython) em `docs/decisoes.md` | Revisão |

## 7. Testes exigidos

Dentro, fora e borda; período com início e fim no mesmo dia; município sem focos (PNG válido, total 0); `focos_por_mes` soma igual a `total_focos`.

## 8. Rastreabilidade

R2 (paralelismo por processos), tema F ("agrupar e contar os focos, um município por processo").

## 9. Pontos em aberto

- DPI e uso da densidade são calibrados aqui e de novo na Fase 6, com instâncias reais.
