# Spec — Fase 1: ingestão do BDQueimadas e da malha do IBGE (local)

> Depende de: Fase 0 · Plano: `docs/PLANO.md`, seção 3 e Fase 1 · Contratos: C-5, C-8, C-10

## 1. Objetivo

Produzir, por script e de forma reproduzível, os arquivos de entrada do processamento: os focos do Pará de 2003 a 2025 (satélite de referência, um Parquet por ano; a carga mínima da lauda é 2024) e a malha dos 144 municípios em GeoJSON, com um relatório por ano que prova que os dados fazem sentido (decisão D-1.2).

## 2. Escopo

- **Dentro:** download com prazo, tentativas e hash; leitura do CSV conferindo o cabeçalho real; conversão de fuso; malha e nomes do IBGE; validação espacial; relatório.
- **Fora:** envio para o S3 (Fase 3); malha simplificada do front-end (4B.2).

## 3. Requisitos funcionais

- **RF-1.1** `ingestao/baixar_focos.py --ano <AAAA> --fonte estado|brasil|todos` baixa o zip da URL correspondente da seção 3 do plano para `dados/brutos/`, com prazo e tentativas de C-8, e registra em `dados/brutos/manifesto.json`: URL, nome do arquivo, tamanho, SHA-256 e data do download. Se o hash do arquivo já baixado bater com o do manifesto, não baixa de novo.
- **RF-1.2** Antes de qualquer parser, o script imprime cabeçalho, separador, codificação e 5 linhas reais do CSV. O mapeamento coluna do INPE → coluna de C-10 fica numa constante comentada, com a data em que o cabeçalho foi conferido.
- **RF-1.3** `data_pas` é interpretada como UTC; `data_local` é a conversão para `America/Belem`. Linhas com lat/lon inválidas ou fora do intervalo do Brasil são descartadas e contadas.
- **RF-1.4** Com `--fonte brasil|todos`, filtra o Pará pela grafia real do campo de estado (conferida no arquivo, não suposta).
- **RF-1.5** `ingestao/baixar_malha.py` obtém a malha municipal do Pará (UF 15) pela API de malhas v3 do IBGE, com divisão por município, e os nomes pela API de localidades. Saída com `cod_ibge` (7 dígitos, texto), `nome` e geometria em EPSG:4326, corrigida com `make_valid` quando preciso.
- **RF-1.6** `ingestao/preparar.py` gera `dados/processados/focos_pa_<ano>.parquet` (C-10) e `dados/processados/municipios_pa.geojson`.
- **RF-1.7** `preparar.py` faz a atribuição ponto em polígono de todos os focos (regra de borda da Fase 2, RF-2.2) e gera `docs/medicoes/validacao_dados_<ano>.md` com: total lido, descartados e motivo, focos sem município, porcentagem de concordância entre município espacial e coluna do INPE (comparando nomes sem acento e em minúsculas), 10 municípios com mais focos, intervalo de datas encontrado em UTC e em Belém.

## 4. Requisitos não funcionais

- **RNF-1.1** Rodar a ingestão duas vezes produz arquivos com o mesmo conteúdo (mesmo SHA-256 do Parquet, com ordenação estável por `foco_id`).
- **RNF-1.2** Nenhum dado baixado vai para o Git; o relatório de validação vai.
- **RNF-1.3** Se a API de malhas falhar depois das tentativas, o erro diz qual alternativa usar (Malha Municipal Digital do IBGE em shapefile) e onde colocar o arquivo.

## 5. Artefatos

`ingestao/{baixar_focos,baixar_malha,preparar}.py`, `ingestao/colunas.py` (mapeamento), `docs/medicoes/validacao_dados_2024.md`, `tests/test_ingestao.py`, entradas em `docs/decisoes.md`.

## 6. Critérios de aceitação

| ID | Critério | Como verificar |
| --- | --- | --- |
| CA-1.1 | Manifesto com URL e SHA-256 do zip de 2024; segunda execução não baixa de novo | Saída das duas execuções |
| CA-1.2 | Cabeçalho real registrado no comentário do mapeamento | Revisão |
| CA-1.3 | Malha com exatamente 144 municípios, todos com geometria válida | Teste e relatório |
| CA-1.4 | Parquet com as colunas e tipos de C-10 | Teste que lê o arquivo |
| CA-1.5 | Um foco em `2024-01-01T01:00:00Z` tem `data_local` em 31/12/2023 | Teste |
| CA-1.6 | Relatório de validação versionado e lido pela equipe; concordância acima de 95% ou explicação da diferença | Relatório + comentário no pull request |
| CA-1.7 | Ingestão repetida gera o mesmo SHA-256 do Parquet | Saída de `sha256sum` |

## 7. Testes exigidos

Parser com um CSV de 5 linhas copiado do arquivo real (sem dados sensíveis, é dado público); conversão de fuso; descarte de coordenada inválida; filtro do Pará com grafia com e sem acento.

## 8. Rastreabilidade

Carga mínima da lauda (focos de 1 ano no Pará, BDQueimadas); R3 (prazo e tentativas no download).

## 9. Pontos em aberto

- ~~**Nomes das colunas do CSV**~~ conferidos no arquivo real e confirmados pela equipe: decisão D-1.4.
- ~~**Período em horário de Belém ou UTC**~~ horário de Belém: decisão D-1.3.
- ~~**Coluna `bioma`**~~ existe; em 2024 todos os focos do Pará são `Amazônia`: decisão D-1.4.
- ~~**Fonte `todos`**~~ tem outro cabeçalho e nenhum identificador de foco: não é usada (decisão D-1.5).
- **Satélite de referência ao longo da série e número de 2025**: conferir com o INPE (decisão D-1.9).
