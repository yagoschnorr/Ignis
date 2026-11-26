# Spec — Fase 5: EC2, Auto Scaling e ALB por script

> Depende de: Fases 3, 4 e 4B · Plano: `docs/PLANO.md`, seções 2 e 4 e Fase 5 · Contratos: C-6.8, C-7

## 1. Objetivo

Os dois serviços em instâncias EC2, duas zonas, atrás de ALB (entrada) e consumindo a mesma fila (processamento), criados e removidos por um comando, com a rotina de sessão do Learner Lab automatizada.

## 2. Escopo

- **Dentro:** artefato do código, `app.yaml`, user data, systemd, alvos `implantar`, `religar`, `pausar`, `remover-tudo`, `status.sh`, guia da stack de aplicação.
- **Fora:** teste de falha e medições (Fase 6).

## 3. Requisitos funcionais

- **RF-5.1** `scripts/publicar_artefato.sh` roda `npm ci && npm run build` em `frontend/`, empacota `comum/`, `servico_entrada/`, `servico_processamento/`, os `requirements.txt` e `frontend/dist` em `app-<git_sha_curto>.tar.gz` e envia ao bucket de artefatos. Recusa empacotar se houver alteração não commitada (lê `git status`, não altera nada) e imprime a versão.
- **RF-5.2** `infra/cloudformation/app.yaml` com parâmetros `ArtefatoVersao`, `AdminCidr`, `AmiId` (`AWS::SSM::Parameter::Value<AWS::EC2::Image::Id>`), `TipoApi` (padrão `t3.micro`), `TipoTrabalhador` (padrão `t3.small`), `CreditosCpu` (`standard` ou `unlimited`, padrão `standard`) e importações da stack de dados. Cria:
  - VPC, 2 sub-redes públicas em `us-east-1a` e `us-east-1b`, Internet Gateway e rotas; **sem** NAT Gateway;
  - security groups `alb` (80 de `0.0.0.0/0`), `api` (8000 só do SG `alb`; 22 só de `AdminCidr`), `worker` (nenhuma entrada exceto 22 de `AdminCidr`);
  - ALB, listener 80, target group na porta 8000 com health check em `/saude` (intervalo 10 s, timeout 5 s, 2 sucessos, 2 falhas) e deregistration delay de 30 s;
  - launch templates com `LabInstanceProfile`, chave `vockey`, IMDSv2 obrigatório (`HttpTokens: required`) e `CreditSpecification` do parâmetro;
  - ASG da API 2/2/2 com health check `ELB` e período de carência de 300 s; ASG dos trabalhadores mín 2, máx 4, desejado 2, health check `EC2`; ambos nas duas sub-redes.
  - Saídas: DNS do ALB, nomes dos ASGs, ARN do target group.
- **RF-5.3** `infra/user-data/api.sh` e `worker.sh`: instalam Python e `venv`, baixam o artefato com o papel da instância, instalam as dependências, escrevem `/etc/queimadas.env` (C-7, só nomes de recursos, `AMBIENTE=aws`, `INSTANCIA_ID` e `AZ` do IMDSv2) e criam serviços systemd com `Restart=always` e `EnvironmentFile=/etc/queimadas.env`:
  - API: `queimadas-api.service` (uvicorn na 8000) e `queimadas-eventos.service` (consumidor de eventos);
  - trabalhador: `queimadas-worker.service` (supervisor), com `TimeoutStopSec=70` para caber o término da tarefa no `SIGTERM` (RF-4.1).
  Logs no journald. O user data termina gravando `/var/log/queimadas-pronto` com a versão do artefato.
- **RF-5.4** Alvos do `Makefile`, cada um idempotente e chamando scripts de `scripts/`:
  - `implantar`: stack de dados (se faltar), artefato, stack de aplicação; imprime a URL do ALB e o horário de início e fim; grava `QUEIMADAS_URL` em `.env.local`;
  - `religar`: confere credenciais (`sts get-caller-identity`), detecta o IP público da equipe para `AdminCidr` e recria a stack de aplicação;
  - `pausar`: remove só a stack de aplicação;
  - `remover-tudo`: remove aplicação e dados, com confirmação digitada.
- **RF-5.5** `scripts/status.sh`: instâncias por ASG com zona e estado, saúde no target group, mensagens visíveis e em voo nas filas e DLQs, heartbeats com idade em segundos.

## 4. Requisitos não funcionais

- **RNF-5.1** Nenhuma credencial em user data, launch template, artefato ou `/etc/queimadas.env`; acesso à AWS só pelo papel da instância.
- **RNF-5.2** Até 6 instâncias e 12 vCPU no pior caso (2 t3.micro + 4 t3.small), abaixo do limite de 9 instâncias e 32 vCPU do Learner Lab.
- **RNF-5.3** `make implantar` a partir do zero termina em menos de 15 minutos (medir e anotar).
- **RNF-5.4 DNS do ALB.** O DNS é estável enquanto a stack de aplicação existir, mas **muda** a cada `pausar` + `religar`, porque o ALB é recriado. Por isso os scripts imprimem e gravam a URL nova; ninguém deve anotar o DNS à mão.

## 5. Artefatos

`scripts/{publicar_artefato,implantar,religar,pausar,remover_tudo,status}.sh`, `infra/cloudformation/app.yaml`, `infra/user-data/{api,worker}.sh`, `docs/aws/03-stack-de-aplicacao.md`, gasto de uma sessão em `docs/custos.md` (rascunho).

## 6. Critérios de aceitação

| ID | Critério | Como verificar |
| --- | --- | --- |
| CA-5.1 | `make implantar` cria tudo do zero, sem passo no console | Aba Events com horários |
| CA-5.2 | 4 instâncias: 1 API e 1 trabalhador em cada zona; 2 alvos saudáveis | `status.sh` + console |
| CA-5.3 | API e trabalhadores em instâncias diferentes, comunicando só por HTTP e SQS | `status.sh` + revisão do user data |
| CA-5.4 | Porta 8000 aceita só o SG do ALB; porta 22 só o `AdminCidr` | Console dos security groups |
| CA-5.5 | Pedido de 2024 enviado ao DNS do ALB conclui | Cliente |
| CA-5.6 | `GET /` pelo ALB abre o front-end | Navegador |
| CA-5.7 | `pausar` e `religar` funcionam em sessões diferentes do Learner Lab | Registro com data das duas sessões |
| CA-5.8 | IMDSv2 obrigatório nos launch templates | `aws ec2 describe-launch-template-versions` |

## 7. Testes exigidos

`cfn-lint` em `app.yaml` e `dados.yaml` no `make test` (ou alvo `make lint-infra`); `shellcheck` nos scripts.

## 8. Rastreabilidade

R1 (instâncias separadas), R5 (duas zonas, ALB com health check, mesma fila), R6 (tudo por CloudFormation e AWS CLI), R8 (papel da instância, porta 22 restrita).

## 9. Pontos em aberto

- **Créditos de CPU das T3.** Instâncias T3 não recebem créditos de lançamento; em modo `standard`, uma instância recém-criada começa sem saldo acumulado e só pode passar da linha de base com o que ganhar enquanto fica ligada. Como a stack de aplicação é recriada a cada sessão, isso pode limitar a CPU dos trabalhadores e distorcer as medições da Fase 6. O plano usa `standard`; a spec deixa o modo como parâmetro e a Fase 6 decide com base no `CPUCreditBalance` medido.
- AMI efetiva: a do teste de fumaça da Fase 3.
