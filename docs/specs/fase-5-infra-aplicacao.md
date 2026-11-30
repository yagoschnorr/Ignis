# Spec — Fase 5: EC2, Auto Scaling e ALB por script

> Depende de: Fases 3, 4 e 4B · Plano: `docs/PLANO.md`, seções 2 e 4 e Fase 5 · Contratos: C-6.8, C-6.9, C-7

## 1. Objetivo

Os dois serviços em instâncias EC2, duas zonas, atrás de ALB (entrada) e consumindo a mesma fila (processamento), criados e removidos por um comando, com a rotina de sessão do Learner Lab automatizada.

## 2. Escopo

- **Dentro:** artefato do código, `app.yaml`, user data, systemd, alvos `implantar`, `religar`, `pausar`, `remover-tudo`, `status.sh`, guia da stack de aplicação.
- **Fora:** teste de falha e medições (Fase 6).

### 2.1 Divisão em duas frentes, duas pessoas, duas branches (D-5.1)

A fase é feita em paralelo por duas pessoas, cada uma na sua branch. A divisão é **por camada**: cada arquivo tem um dono só, para não haver conflito de merge.

| Frente | Branch | Dono de | Fecha |
| --- | --- | --- | --- |
| **5A: stack de aplicação** | `feature/fase-5a-stack-app` | `scripts/publicar_artefato.sh`, `infra/cloudformation/app.yaml`, `infra/user-data/{api,worker}.sh`, `docs/aws/03-stack-de-aplicacao.md` | RF-5.1, RF-5.2, RF-5.3; CA-5.2 a CA-5.6 e CA-5.8 |
| **5B: rotina de sessão e operação** | `feature/fase-5b-operacao` | `scripts/{implantar,religar,pausar,remover_tudo,status}.sh`, `Makefile`, `requirements-dev.txt` (lint), `docs/custos.md`, `docs/aws/00-learner-lab-e-cli.md` (checklists), as menções a `make implantar` em `docs/aws/01` e `02` e no README | RF-5.4, RF-5.5, testes da seção 7; CA-5.1, CA-5.7, CA-5.9, CA-5.10 |

- **Ordem dos merges:** a 5A faz merge primeiro, porque é testável sozinha (com `aws cloudformation deploy`, sem o `make`). Depois, a 5B traz a `main` para a sua branch, liga o `make implantar` ao `app.yaml` real, testa em duas sessões e faz merge.
- **Arquivos dos dois:** cada um escreve a sua seção em `docs/decisoes.md` ("Fase 5A" e "Fase 5B"). O conflito no fim do arquivo é esperado e fácil de resolver.
- **Mudança na interface (seção 3.0):** muda primeiro esta spec, na `main`, e avisa a outra pessoa. Nenhum dos dois edita arquivo do outro.

## 3. Requisitos funcionais

### 3.0 Interface entre 5A e 5B (combinada antes de dividir)

O que a 5A entrega e a 5B usa. Os nomes abaixo são fixos.

- **I-5.1 Stack.** Nome `queimadas-app`, região `us-east-1`, criada de `infra/cloudformation/app.yaml`. A stack de dados continua `queimadas-dados`. O `app.yaml` importa as saídas dela pelos nomes exportados `queimadas-dados-<Saída>` (ex.: `queimadas-dados-BucketArtefatos`, `queimadas-dados-FilaTarefasUrl`).
- **I-5.2 Parâmetros do `app.yaml`:**

  | Parâmetro | Tipo | Padrão | Quem preenche |
  | --- | --- | --- | --- |
  | `ArtefatoVersao` | String (git sha curto, 7 caracteres) | — (obrigatório) | `implantar`/`religar`, com a saída do `publicar_artefato.sh` |
  | `AdminCidr` | String (`a.b.c.d/32`) | — (obrigatório) | `religar`/`implantar`, com o IP público da equipe |
  | `AmiId` | `AWS::SSM::Parameter::Value<AWS::EC2::Image::Id>` | `/aws/service/canonical/ubuntu/server/24.04/stable/current/amd64/hvm/ebs-gp3/ami-id` (D-3.11) | ninguém (padrão) |
  | `TipoApi` | String | `t3.micro` | ninguém (padrão) |
  | `TipoTrabalhador` | String | `t3.small` | ninguém (padrão) |
  | `CreditosCpu` | `standard` ou `unlimited` | `standard` | Fase 6 (ponto em aberto) |

- **I-5.3 Saídas do `app.yaml`** (exportadas como `queimadas-app-<Saída>`):

  | Saída | Valor |
  | --- | --- |
  | `UrlAlb` | `http://<DNS do ALB>` |
  | `DnsAlb` | DNS do ALB |
  | `AsgApi` | nome do Auto Scaling group da API |
  | `AsgTrabalhadores` | nome do Auto Scaling group dos trabalhadores |
  | `TargetGroupArn` | ARN do target group da API |

- **I-5.4 Artefato.** `scripts/publicar_artefato.sh`:
  - gera `app-<sha curto>.tar.gz` e envia para a **raiz** do bucket de artefatos;
  - o pacote tem o mesmo layout de pastas do repositório: `comum/`, `servico_entrada/`, `servico_processamento/`, `frontend/dist/`, os `requirements.txt` dos dois serviços e `infra/user-data/` (os roteiros que a instância roda depois de baixar o pacote, D-5.1);
  - sai com código 0 e escreve na **última linha** do stdout `ARTEFATO_VERSAO=<sha curto>`;
  - sai com código 1 se houver alteração não commitada;
  - se a versão já existe no bucket, não reenvia, e a última linha sai igual.
- **I-5.5 Nas instâncias.**
  - **Código:** extraído em `/opt/queimadas/` (venv em `/opt/queimadas/.venv`), rodando com um usuário de sistema `queimadas`.
  - **Configuração:** `/etc/queimadas.env` (C-7, só nomes de recursos, `AMBIENTE=aws`, `INSTANCIA_ID` e `AZ` do IMDSv2).
  - **Serviços systemd:** `queimadas-api` e `queimadas-eventos` nas instâncias da API; `queimadas-worker` nos trabalhadores. O `queimadas-worker` define `MPLCONFIGDIR=/tmp/matplotlib` (D-2.5).
  - **Fim do user data:** grava a versão do artefato em `/var/log/queimadas-pronto`.
  - **Etiquetas das instâncias:** `projeto=queimadas` e `papel=api` ou `papel=trabalhador`.
- **I-5.6 Nomes no `Makefile` (5B).**
  - `make implantar` passa a ser a implantação completa: dados se faltar, artefato e app.
  - A implantação só da stack de dados (Fase 3) vira `make implantar-dados`.
  - `make lint-infra` roda `cfn-lint` e `shellcheck`.

### 3.1 Frente 5A: stack de aplicação

- **RF-5.1** `scripts/publicar_artefato.sh` roda `npm ci && npm run build` em `frontend/`, empacota o que está em I-5.4 e envia ao bucket de artefatos. Recusa empacotar se houver alteração não commitada (lê `git status`, não altera nada) e imprime a versão.
- **RF-5.2** `infra/cloudformation/app.yaml` com os parâmetros e saídas de I-5.2 e I-5.3 e as importações de I-5.1. Cria:
  - VPC, 2 sub-redes públicas em `us-east-1a` e `us-east-1b`, Internet Gateway e rotas; **sem** NAT Gateway;
  - security groups `alb` (80 de `0.0.0.0/0`), `api` (8000 só do SG `alb`; 22 só de `AdminCidr`), `worker` (nenhuma entrada exceto 22 de `AdminCidr`);
  - ALB, listener 80, target group na porta 8000 com health check em `/saude` (intervalo 10 s, timeout 5 s, 2 sucessos, 2 falhas) e deregistration delay de 30 s;
  - launch templates com `LabInstanceProfile`, chave `vockey`, IMDSv2 obrigatório (`HttpTokens: required`) e `CreditSpecification` do parâmetro;
  - ASG da API 2/2/2 com health check `ELB` e período de carência de 300 s; ASG dos trabalhadores mín 2, máx 4, desejado 2, health check `EC2`; ambos nas duas sub-redes, com rolling update.
- **RF-5.3** `infra/user-data/api.sh` e `worker.sh` fazem I-5.5:
  - instalam Python e `venv`, baixam o artefato com o papel da instância (sem credenciais) e instalam as dependências;
  - escrevem `/etc/queimadas.env`;
  - criam os serviços systemd com `Restart=always` e `EnvironmentFile=/etc/queimadas.env`: na API, `queimadas-api.service` (uvicorn na 8000, servindo também o front, C-6.9) e `queimadas-eventos.service` (consumidor de eventos); no trabalhador, `queimadas-worker.service` (supervisor), com `TimeoutStopSec=70` para caber o término da tarefa no `SIGTERM` (RF-4.1).

  Logs no journald.
- **RF-5.6** `docs/aws/03-stack-de-aplicacao.md`, detalhado:
  - o que é cada recurso do `app.yaml` e por que 2 zonas;
  - como criar e remover a stack **só com a AWS CLI** (`aws cloudformation deploy` com os parâmetros), para a 5A testar antes de a 5B existir;
  - como acompanhar a aba Events;
  - como entrar pelo Session Manager e por SSH com `labsuser.pem`;
  - como ler os logs (`journalctl -u …`);
  - como atualizar o código (artefato novo → atualização da stack);
  - erros comuns no Learner Lab.

### 3.2 Frente 5B: rotina de sessão e operação

- **RF-5.4** Alvos do `Makefile` (I-5.6), cada um idempotente e chamando scripts de `scripts/`:
  - `implantar`: stack de dados (se faltar), artefato (`publicar_artefato.sh`), stack de aplicação; imprime a URL do ALB e o horário de início e fim; grava `QUEIMADAS_URL` em `.env.local`;
  - `religar`: confere credenciais (`sts get-caller-identity`), detecta o IP público da equipe para `AdminCidr` e recria a stack de aplicação; grava a `QUEIMADAS_URL` nova;
  - `pausar`: remove só a stack de aplicação e espera terminar;
  - `remover-tudo`: remove aplicação e dados, com confirmação digitada.
- **RF-5.5** `scripts/status.sh`: instâncias por ASG com zona e estado, saúde no target group, mensagens visíveis e em voo nas filas e DLQs, heartbeats com idade em segundos.
- **RF-5.7** Rotina de sessão nos checklists do `docs/aws/00-learner-lab-e-cli.md` (início: `make religar`; fim: `make pausar`). Gasto de uma sessão em `docs/custos.md` (rascunho para a Fase 7). As menções a `make implantar` dos guias 01 e 02 e do README passam a `make implantar-dados`.

## 4. Requisitos não funcionais

- **RNF-5.1** Nenhuma credencial em user data, launch template, artefato ou `/etc/queimadas.env`; acesso à AWS só pelo papel da instância.
- **RNF-5.2** Até 6 instâncias e 12 vCPU no pior caso (2 t3.micro + 4 t3.small), abaixo do limite de 9 instâncias e 32 vCPU do Learner Lab.
- **RNF-5.3** `make implantar` a partir do zero termina em menos de 15 minutos (medir e anotar).
- **RNF-5.4 DNS do ALB.** O DNS é estável enquanto a stack de aplicação existir, mas **muda** a cada `pausar` + `religar`, porque o ALB é recriado. Por isso os scripts imprimem e gravam a URL nova; ninguém deve anotar o DNS à mão.
- **RNF-5.5 Custo durante o desenvolvimento.** Até o `make pausar` existir, quem testar remove a stack de aplicação no fim de cada sessão (`aws cloudformation delete-stack --stack-name queimadas-app`), porque o ALB cobra por hora. Cada pessoa usa a própria conta do Learner Lab, com a própria stack de dados.

## 5. Artefatos

- **5A:** `scripts/publicar_artefato.sh`, `infra/cloudformation/app.yaml`, `infra/user-data/{api,worker}.sh`, `docs/aws/03-stack-de-aplicacao.md`.
- **5B:** `scripts/{implantar,religar,pausar,remover_tudo,status}.sh`, alvos do `Makefile`, `requirements-dev.txt` (`cfn-lint`), `docs/custos.md` (rascunho), checklists em `docs/aws/00-learner-lab-e-cli.md`.

## 6. Critérios de aceitação

| ID | Frente | Critério | Como verificar |
| --- | --- | --- | --- |
| CA-5.1 | 5B | `make implantar` cria tudo do zero, sem passo no console | Aba Events com horários |
| CA-5.2 | 5A | 4 instâncias: 1 API e 1 trabalhador em cada zona; 2 alvos saudáveis | Console (e `status.sh` depois da 5B) |
| CA-5.3 | 5A | API e trabalhadores em instâncias diferentes, comunicando só por HTTP e SQS | Console + revisão do user data |
| CA-5.4 | 5A | Porta 8000 aceita só o SG do ALB; porta 22 só o `AdminCidr` | Console dos security groups |
| CA-5.5 | 5A | Pedido de 2024 enviado ao DNS do ALB conclui | Cliente (`QUEIMADAS_URL=http://<DNS>`) |
| CA-5.6 | 5A | `GET /` pelo ALB abre o front-end | Navegador |
| CA-5.7 | 5B | `pausar` e `religar` funcionam em sessões diferentes do Learner Lab | Registro com data das duas sessões |
| CA-5.8 | 5A | IMDSv2 obrigatório nos launch templates | `aws ec2 describe-launch-template-versions` |
| CA-5.9 | 5B | `status.sh` mostra instâncias por zona, saúde no target group, filas, DLQs e heartbeats | Saída do script |
| CA-5.10 | 5B | `make lint-infra` passa em `dados.yaml`, `app.yaml` e nos scripts | Saída do comando |

## 7. Testes exigidos

`cfn-lint` em `app.yaml` e `dados.yaml` e `shellcheck` nos scripts, pelo alvo `make lint-infra` (5B). Antes disso, a 5A confere o `app.yaml` com `aws cloudformation validate-template`.

## 8. Rastreabilidade

R1 (instâncias separadas), R5 (duas zonas, ALB com health check, mesma fila), R6 (tudo por CloudFormation e AWS CLI), R8 (papel da instância, porta 22 restrita).

## 9. Pontos em aberto

- **Créditos de CPU das T3.** Instâncias T3 não recebem créditos de lançamento; em modo `standard`, uma instância recém-criada começa sem saldo acumulado e só pode passar da linha de base com o que ganhar enquanto fica ligada. Como a stack de aplicação é recriada a cada sessão, isso pode limitar a CPU dos trabalhadores e distorcer as medições da Fase 6. O plano usa `standard`; a spec deixa o modo como parâmetro e a Fase 6 decide com base no `CPUCreditBalance` medido. A 5A já pode anotar o `CPUCreditBalance` no primeiro pedido pelo EC2.
- AMI efetiva: a do teste de fumaça da Fase 3 (Ubuntu 24.04, D-3.11).
