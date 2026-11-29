#!/usr/bin/env bash
# Fim de sessão do Learner Lab: remove só a stack de aplicação (RF-5.4).
#
# Uso (na raiz do repositório, com o Learner Lab ainda ligado):
#   bash scripts/pausar.sh        ou   make pausar
#
# Apaga a stack queimadas-app (VPC, ALB, Auto Scaling groups e instâncias) e espera
# terminar. A stack de dados (S3, DynamoDB, SQS) fica: ela quase não cobra parada,
# e o ALB cobraria por hora mesmo sem uso. Na próxima sessão: make religar.
#
# Idempotente: sem a stack de aplicação, não faz nada.

set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/aws_comum.sh

NOME_STACK_APP="queimadas-app"

conferir_credenciais

if ! aws_cli cloudformation describe-stacks --stack-name "$NOME_STACK_APP" >/dev/null 2>&1; then
  echo "A stack $NOME_STACK_APP não existe. Nada a pausar."
  exit 0
fi

INICIO=$(date +%s)
echo "Início: $(date '+%d/%m/%Y %H:%M:%S')"
echo "Apagando a stack $NOME_STACK_APP (acompanhe na aba Events do CloudFormation)..."
aws_cli cloudformation delete-stack --stack-name "$NOME_STACK_APP"
# O waiter consulta a cada 30 s. Os trabalhadores recebem SIGTERM e terminam a tarefa
# atual antes de a instância sair (TimeoutStopSec=70, RF-4.1); a tarefa que sobrar
# volta para a fila e fica lá até a próxima sessão.
if ! aws_cli cloudformation wait stack-delete-complete --stack-name "$NOME_STACK_APP"; then
  echo "ERRO: a remoção não terminou bem. Veja a primeira linha DELETE_FAILED na aba Events" >&2
  echo "      e rode make pausar de novo." >&2
  exit 1
fi

# A URL do ALB apagado não serve mais: tira de .env.local.
if [ -f .env.local ]; then
  NOVO=$(mktemp)
  grep -v -E '^QUEIMADAS_URL=|^# Stack de aplicação' .env.local > "$NOVO" || true
  mv "$NOVO" .env.local
  chmod 600 .env.local
fi

FIM=$(date +%s)
echo "Fim: $(date '+%d/%m/%Y %H:%M:%S') ($(( (FIM - INICIO) / 60 )) min $(( (FIM - INICIO) % 60 )) s)"

# Conferência: nenhuma instância do projeto deve continuar ligada.
RESTANTES=$(aws_cli ec2 describe-instances \
  --filters Name=tag:projeto,Values=queimadas Name=instance-state-name,Values=pending,running,stopping \
  --query 'Reservations[].Instances[].InstanceId' --output text)
if [ -n "$RESTANTES" ]; then
  echo "AVISO: ainda há instâncias do projeto ligadas: $RESTANTES" >&2
  exit 1
fi
echo "Stack $NOME_STACK_APP removida; nenhuma instância do projeto ligada. A stack $NOME_STACK_DADOS continua."
