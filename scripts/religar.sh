#!/usr/bin/env bash
# Início de sessão do Learner Lab: recria a stack de aplicação (RF-5.4).
#
# Uso (na raiz do repositório, depois de colar as credenciais novas em ~/.aws/credentials):
#   bash scripts/religar.sh        ou   make religar
#
# O que muda de uma sessão para outra e este script refaz:
#   - as credenciais (conferidas antes de tudo);
#   - o IP público da equipe (vira o AdminCidr da porta 22);
#   - o ALB e as instâncias (o make pausar da sessão anterior apagou a stack de
#     aplicação), e com eles o DNS do ALB: a QUEIMADAS_URL nova vai para .env.local.
# A stack de dados continua de pé entre as sessões.
#
# O trabalho é o mesmo do make implantar (scripts/implantar.sh), que já é idempotente;
# este script só confere antes o que precisa existir desde a sessão anterior.
# Guia: docs/aws/00-learner-lab-e-cli.md (checklist de início de sessão).

set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/aws_comum.sh

conferir_credenciais
echo "Credenciais da sessão: ok."

# Religar não cria a stack de dados do zero: isso é o make implantar (e o make enviar-dados).
ESTADO_DADOS=$(aws_cli cloudformation describe-stacks --stack-name "$NOME_STACK_DADOS" \
  --query 'Stacks[0].StackStatus' --output text 2>/dev/null || echo NAO_EXISTE)
if [ "$ESTADO_DADOS" = "NAO_EXISTE" ]; then
  echo "ERRO: a stack $NOME_STACK_DADOS não existe. Na primeira vez, rode make implantar." >&2
  exit 1
fi

# Se a stack de aplicação ainda existe, a sessão anterior terminou sem make pausar: as
# instâncias foram paradas pelo fim do lab e o ALB cobrou o tempo todo. O deploy abaixo
# só atualiza o AdminCidr; o Auto Scaling troca as instâncias que não voltarem saudáveis.
if aws_cli cloudformation describe-stacks --stack-name queimadas-app >/dev/null 2>&1; then
  echo "AVISO: a stack queimadas-app ainda existe (faltou make pausar na sessão anterior?)."
  echo "       Ela será atualizada com o IP novo, sem recriar o ALB."
fi

exec bash scripts/implantar.sh
