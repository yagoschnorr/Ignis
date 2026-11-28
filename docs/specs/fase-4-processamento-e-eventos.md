# Spec — Fase 4: serviço de processamento, eventos e consolidação

> Depende de: Fase 3 · Plano: `docs/PLANO.md`, seção 2 e Fase 4 · Contratos: C-1 a C-9

## 1. Objetivo

Um pedido completo de ponta a ponta, com a API e dois trabalhadores rodando no Ubuntu contra a AWS real, sem perder nem duplicar resultado quando um trabalhador morre no meio.

## 2. Escopo

- **Dentro:** supervisor e consumidores, ordem de gravação, renovação de visibilidade, consolidação, consumidor de eventos na entrada, heartbeat, falha de tarefa, `GET /relatorios/{id}/resultado`, `GET /mapa-publico`.
- **Fora:** GeoJSON para o front-end e progresso por zona (4B.2 e 4B.3); EC2 (Fase 5).

## 3. Requisitos funcionais

### Serviço de processamento

- **RF-4.1 Supervisor.** `servico_processamento/main.py` inicia `NUM_PROCESSOS` consumidores com `multiprocessing` (contexto `spawn`), reinicia em até 5 s o que morrer e, ao receber `SIGTERM`, para de receber mensagens, deixa cada consumidor terminar a tarefa atual (até 60 s) e sai.
- **RF-4.2 Recebimento.** Cada consumidor faz `ReceiveMessage` com `MaxNumberOfMessages=1`, `WaitTimeSeconds=20` e `AttributeNames=["ApproximateReceiveCount"]`. Uma thread do próprio consumidor chama `ChangeMessageVisibility(30)` a cada 10 s enquanto a tarefa roda e para quando ela termina.
- **RF-4.3 Ordem obrigatória para `processar_municipio`:**
  1. `GetItem` forte em `resultados`. Se existir, ir para o passo 4.
  2. `processar_municipio` (Fase 2) e `PutObject` do PNG na chave fixa (C-5).
  3. `PutItem` condicional em `resultados` (C-3). Falha da condição: seguir.
  4. Enviar `municipio_concluido` com os dados do item gravado (não do cálculo, se o item já existia).
  5. `DeleteMessage`.

  Qualquer exceção antes do passo 5 deixa a mensagem na fila: ela volta depois do visibility timeout.
- **RF-4.4 Falha de tarefa.** Se o cálculo levantar exceção e `ApproximateReceiveCount` ≥ 5, o consumidor envia `municipio_falhou` e **não** apaga a mensagem, que vai para a DLQ no recebimento seguinte. Com menos de 5, só registra o erro no log.
- **RF-4.5 Consolidação.** Para `consolidar`: `Query` forte de `resultados` do pedido; com menos de 144 itens, não apaga a mensagem (tenta de novo depois do visibility timeout) e, no 5º recebimento, envia `consolidacao_falhou`. Com 144: grava `resumo.json` (C-6.4), `resumo.csv` e `mapa_para.png`, copia para `publico/`, envia `pedido_consolidado` com as chaves e apaga a mensagem. Repetir a consolidação regrava os mesmos objetos.
- **RF-4.6 Dados de entrada.** Focos e malha são baixados do S3 na partida de cada consumidor para `/tmp/queimadas/`, com reuso se o `ETag` não mudou. Cada tarefa lê os Parquets dos anos do período **e do ano seguinte**, porque um foco das primeiras horas de 1º de janeiro (UTC) ainda é 31 de dezembro em Belém e está no arquivo do ano seguinte (D-4.3).
- **RF-4.7 Heartbeat.** Uma thread do supervisor grava `trabalhadores` (C-3) a cada 10 s com as tarefas em andamento informadas pelos consumidores. `instancia_id` e `az` vêm das variáveis `INSTANCIA_ID` e `AZ` (C-7), que o user data da Fase 5 preenche a partir do IMDSv2 (RF-5.3); fora da AWS, `local-…` e `local` (D-0.3, D-4.1). O supervisor exporta `INSTANCIA_ID` antes de criar os consumidores, para todos usarem o mesmo valor.

### Serviço de entrada

- **RF-4.8 Consumidor de eventos.** `servico_entrada/consumidor_eventos.py` roda como processo separado da API e trata a fila `eventos`:
  - `municipio_concluido`: `UpdateItem` com `ADD municipios_concluidos :cod`, `SET status = PROCESSANDO` (condição: status em `RECEBIDO` ou `PROCESSANDO`), `processando_em` se ausente, `ReturnValues=ALL_NEW`. Se o conjunto tem 144 códigos e `consolidacao_enviada` não existe: envia `consolidar` e **depois** faz `SET consolidacao_enviada = true, status = CONSOLIDANDO` com `attribute_not_exists(consolidacao_enviada) AND status = PROCESSANDO` (o status de origem, como pede C-2; D-4.6).
  - `pedido_consolidado`: `SET status = CONCLUIDO, chaves_resultado, total_focos, concluido_em` (condição: status em `PROCESSANDO` ou `CONSOLIDANDO`).
  - `municipio_falhou` e `consolidacao_falhou`: `SET status = FALHOU, erro` (condição: status não final).
  - Toda condição inclui `attribute_exists(pedido_id)`: sem ela, o `UpdateItem` de um evento de pedido desconhecido criaria um item novo (D-4.6).
  - Apaga o evento só depois do `UpdateItem` (inclusive quando a condição falhou por evento repetido ou atrasado).
- **RF-4.9** `GET /relatorios/{id}/resultado` (C-6.3) e `GET /mapa-publico` (C-6.7).

## 4. Requisitos não funcionais

- **RNF-4.1** Cada processo cria seus próprios clientes boto3 depois de iniciado.
- **RNF-4.2** Logs em JSON de uma linha com `pedido_id`, `cod_ibge`, `instancia_id`, `pid`, `receive_count` e a etapa (1 a 5 de RF-4.3).
- **RNF-4.3** Nenhuma das ordens de RF-4.3 e RF-4.8 pode ser trocada sem atualizar esta spec: elas são a prova de "sem perda e sem duplicação".

## 5. Artefatos

`servico_processamento/{main,consumidor,consolidacao,heartbeat,dados_s3}.py`, `servico_entrada/{consumidor_eventos,resultado,mapa_publico}.py`, `comum/dynamo.py` (conversão de itens, usada pelos dois serviços), `tests/test_processamento_fila.py`, `tests/test_eventos.py`, `tests/integracao/test_kill_consumidor.py` (marcador `aws`, fora do `make test`), alvos do `Makefile` (`eventos`, `trabalhador`, `teste-integracao`), `docs/aws/02-servicos-contra-a-aws.md`. Não há `metadados.py`: o IMDSv2 é lido pelo user data (D-4.1).

## 6. Critérios de aceitação

| ID | Critério | Como verificar |
| --- | --- | --- |
| CA-4.1 | Pedido de 2024 termina em `CONCLUIDO` com 2 trabalhadores locais | Cliente `acompanhar` |
| CA-4.2 | `resultados` tem exatamente 144 itens do pedido | `aws dynamodb query --select COUNT` |
| CA-4.3 | `resumo.json`, `resumo.csv`, `mapa_para.png` e `publico/` gravados | `aws s3 ls` |
| CA-4.4 | Soma de `resumo.csv` = `total_focos` do pedido | Script ou teste |
| CA-4.5 | Mensagem de tarefa entregue duas vezes não muda `resultados` nem o progresso | Teste com moto |
| CA-4.6 | Evento `municipio_concluido` repetido não muda o progresso nem dispara 2 consolidações com efeito diferente | Teste |
| CA-4.7 | `kill -9` num trabalhador no meio: o outro termina em até 30 s + tempo das tarefas restantes, com 144 itens e DLQ vazia | Teste de integração marcado `aws` + saída |
| CA-4.8 | Tarefa que sempre falha leva o pedido a `FALHOU` e a mensagem à DLQ | Teste com moto (município inexistente) |
| CA-4.9 | `servico_entrada/` não cita `resultados` nem `trabalhadores`; `servico_processamento/` não cita `pedidos` | `grep` no pull request |
| CA-4.10 | `GET /mapa-publico` repetido em menos de 60 s não lê o S3 de novo | Teste com contador de chamadas |
| CA-4.11 | Links de `GET /relatorios/{id}/resultado` abrem o PNG e o CSV | Navegador |

## 7. Testes exigidos

Unitários com `moto`: as cinco etapas de RF-4.3 com falha simulada em cada uma; mensagem duplicada; evento duplicado e fora de ordem (`pedido_consolidado` antes do último `municipio_concluido` repetido); consolidação com 143 itens; falha após 5 recebimentos. Integração (marcado, roda contra a AWS): `kill -9` no meio da tarefa.

## 8. Rastreabilidade

R1 (cada serviço só nas próprias tabelas; comunicação por SQS), R2 (N processos por instância), R3 (consumidor idempotente), R4 (leituras fortes de C-9), R5 (mensagem não apagada volta para outro trabalhador).

## 9. Pontos em aberto

- RF-4.4 e os eventos `municipio_falhou` e `consolidacao_falhou` são acréscimo da spec ao plano, para o estado `FALHOU` ter uma causa definida: resolvido, mantidos pela equipe (D-4.2).
- Origem de `instancia_id` e `az` (IMDSv2 no Python ou no user data): resolvido, user data (D-4.1).
- Prazo de 60 s para terminar a tarefa no `SIGTERM`: conferir com o tempo médio medido na Fase 2.
