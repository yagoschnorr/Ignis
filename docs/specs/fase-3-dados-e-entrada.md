# Spec — Fase 3: stack de dados na AWS e serviço de entrada

> Depende de: Fases 0 a 2 · Plano: `docs/PLANO.md`, seções 2 e 4 e Fase 3 · Contratos: C-1 a C-9

## 1. Objetivo

Primeira vez na AWS: S3, DynamoDB e SQS criados e removidos por script, limites do Learner Lab testados com uma instância descartável, e a API de pedidos rodando localmente contra os recursos reais, com repetição sem efeito duplicado.

## 2. Escopo

- **Dentro:** `dados.yaml`, scripts de implantar e remover dados, envio dos dados para o S3, teste de fumaça, `POST /relatorios`, `GET /relatorios/{id}`, `GET /relatorios`, `GET /saude`, cliente CLI.
- **Fora:** consumo das tarefas e eventos (Fase 4); endpoints de resultado e mapa (Fases 4 e 4B.2); VPC, ALB e EC2 (Fase 5).

## 3. Requisitos funcionais

- **RF-3.1** `infra/cloudformation/dados.yaml` cria: bucket de processamento e bucket de artefatos (bloqueio de acesso público, SSE-S3, nome com `AccountId`); tabelas de C-3 sob demanda com TTL em `trabalhadores.expira_em`; filas `tarefas` e `eventos` Standard, cada uma com DLQ (`maxReceiveCount` 5), `ReceiveMessageWaitTimeSeconds` 20, `VisibilityTimeout` 30 em `tarefas`, retenção de 4 dias nas DLQs. Exporta nomes, ARNs e URLs. Nenhum recurso de IAM.
- **RF-3.2** `scripts/implantar_dados.sh` é idempotente (`aws cloudformation deploy`), espera o fim, imprime as saídas e grava `.env.local` só com nomes de recursos. `scripts/remover_dados.sh` pede confirmação digitada, esvazia os buckets (inclusive versões, se houver) e apaga a stack.
- **RF-3.3** `ingestao/enviar_para_s3.py` envia `dados/processados/` e o manifesto para as chaves `dados/` de C-5, sem reenviar arquivo com mesmo MD5/ETag.
- **RF-3.4** `scripts/teste_fumaca_learner_lab.sh` cria uma t3.micro Ubuntu 24.04 (AMI pelo parâmetro público do SSM) com `LabInstanceProfile`, espera `running`, confirma o Session Manager (`aws ssm describe-instance-information`), encerra a instância e escreve o resultado. Se a AMI for recusada, repete com Amazon Linux 2023. Em qualquer saída (inclusive erro), encerra a instância criada.
- **RF-3.5** `POST /relatorios` segue C-6.1: grava o pedido com `PutItem` condicional (`attribute_not_exists(pedido_id)`), publica as 144 tarefas (C-4) e marca `tarefas_publicadas`. Na corrida de duas requisições com a mesma chave, só a vencedora publica; a outra lê o pedido (leitura forte) e responde 200 ou 409.
- **RF-3.6** A lista dos 144 códigos vem da malha no S3, `s3://<BUCKET_PROCESSAMENTO>/dados/malha/municipios_pa.geojson` (C-5), lida uma vez na inicialização da API. A API falha ao iniciar se a malha não existir ou se a lista não tiver 144 códigos (decisão D-3.2).
- **RF-3.7** `GET /relatorios/{id}` (C-6.2, leitura forte), `GET /relatorios` (C-6.6, eventual) e `GET /saude` (C-6.8).
- **RF-3.8** Logs da API em JSON de uma linha, com `pedido_id` e `idempotency_key` quando houver; nunca credenciais.
- **RF-3.9** `cliente/queimadas_cli.py` com `enviar --inicio --fim [--repetir N]`, `acompanhar <id>` e `baixar <id> --destino`. Prazos e tentativas de C-8; `--repetir N` reenvia com a **mesma** chave e imprime o `pedido_id` de cada resposta. URL base pela variável `QUEIMADAS_URL`.

## 4. Requisitos não funcionais

- **RNF-3.1** Nada criado à mão no console; o guia mostra onde **conferir**, nunca onde criar.
- **RNF-3.2** A API não lê nem escreve `resultados` e `trabalhadores` (C-1).
- **RNF-3.3** O teste de fumaça não deixa instância ligada em nenhum caminho.

## 5. Artefatos

`infra/cloudformation/dados.yaml`, `scripts/{implantar_dados,remover_dados,teste_fumaca_learner_lab}.sh` (com o trecho comum `scripts/aws_comum.sh`), `ingestao/enviar_para_s3.py`, `servico_entrada/{app,pedidos,publicacao,erros}.py`, `comum/{logs,tempo}.py`, `cliente/queimadas_cli.py`, `tests/test_entrada.py` (moto), `docs/aws/01-stack-de-dados.md`, alvos do `Makefile` (`implantar`, `enviar-dados`, `teste-fumaca`, `api`, `remover-dados`), resultado do teste de fumaça em `docs/medicoes/teste_fumaca_learner_lab.md` e em `docs/decisoes.md`.

## 6. Critérios de aceitação

| ID | Critério | Como verificar |
| --- | --- | --- |
| CA-3.1 | `dados.yaml` passa em `aws cloudformation validate-template` e não tem `AWS::IAM::*` | Saída + `grep` |
| CA-3.2 | Stack de dados criada, removida e recriada pelos scripts | Aba Events com os horários |
| CA-3.3 | Teste de fumaça registra a AMI aceita e não deixa instância | `docs/decisoes.md` + `aws ec2 describe-instances` vazio |
| CA-3.4 | Focos e malha em `s3://…/dados/` | `aws s3 ls` |
| CA-3.5 | POST com corpo válido cria 1 pedido e 144 mensagens em 15 chamadas `SendMessageBatch` | Teste com moto que conta chamadas + console |
| CA-3.6 | `--repetir 3` com a mesma chave → mesmo `pedido_id` 3 vezes, 1 item em `pedidos`, 144 mensagens na fila | Saída do cliente + console |
| CA-3.7 | Lote com 2 entradas em `Failed` é reenviado e o total chega a 144 | Teste com moto |
| CA-3.8 | `GET /relatorios/{id}` usa `ConsistentRead=True` | Teste que inspeciona a chamada |
| CA-3.9 | Mesma chave com corpo diferente → 409; sem chave → 400; período fora dos anos carregados (`ANOS_DISPONIVEIS`, D-1.2) → 422 | Testes |
| CA-3.10 | Pedido com `tarefas_publicadas` falso e mais de 30 s → reenvio no POST repetido | Teste |

## 7. Testes exigidos

Com `moto`: idempotência do POST (sequencial e com duas threads disputando a mesma chave), lote parcialmente falho, validação do período, formato de erro, leitura forte. Cliente: repete em 503 e em timeout, não repete em 409 e 422, mantém a chave.

## 8. Rastreabilidade

R1 (entrada dona de `pedidos`), R3 (chave de idempotência, prazos, tentativas), R4 (DynamoDB, S3, SQS; leitura forte da situação), R6 (stack por script).

## 9. Pontos em aberto

- AMI aceita pelo Learner Lab: resolvido, Ubuntu 24.04 com Session Manager `Online` (D-3.11).
- O `moto` não simula a leitura forte do DynamoDB; CA-3.8 verifica o parâmetro enviado, não o comportamento.
- Origem da malha lida pela API (`dados/malha/` no S3 ou `dados/processados/` local): resolvido, a API lê do S3 (D-3.2).
