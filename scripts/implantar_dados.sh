#!/usr/bin/env bash
# Cria ou atualiza a stack de dados (S3, DynamoDB, SQS) e grava .env.local.
#
# Uso (na raiz do repositório, com o Learner Lab ligado):
#   bash scripts/implantar_dados.sh        ou   make implantar
#
# Idempotente: rodar de novo sem mudar o dados.yaml não muda nada
# ("No changes to deploy"). Guia: docs/aws/01-stack-de-dados.md.

set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/aws_comum.sh

TEMPLATE="infra/cloudformation/dados.yaml"
ARQUIVO_ENV=".env.local"

conferir_credenciais

echo "Validando $TEMPLATE..."
aws_cli cloudformation validate-template --template-body "file://$TEMPLATE" >/dev/null

# "deploy" cria a stack se ela não existir ou aplica só as diferenças se
# existir, e espera terminar. --no-fail-on-empty-changeset: sem mudanças,
# termina com sucesso em vez de erro.
echo "Implantando a stack $NOME_STACK_DADOS (acompanhe na aba Events do CloudFormation)..."
aws_cli cloudformation deploy \
  --stack-name "$NOME_STACK_DADOS" \
  --template-file "$TEMPLATE" \
  --tags projeto=queimadas \
  --no-fail-on-empty-changeset

echo
echo "Saídas da stack:"
aws_cli cloudformation describe-stacks --stack-name "$NOME_STACK_DADOS" \
  --query "Stacks[0].Outputs[].[OutputKey,OutputValue]" --output table

# .env.local (fora do Git, ver .gitignore) recebe SÓ nomes de recursos, nunca
# credencial. Linhas de outras fases (ex.: QUEIMADAS_URL, Fase 5) são mantidas.
NOVO=$(mktemp)
if [ -f "$ARQUIVO_ENV" ]; then
  grep -v -E '^(AWS_REGION|TABELA_[A-Z]+|FILA_[A-Z]+_URL|BUCKET_[A-Z]+)=' "$ARQUIVO_ENV" \
    | grep -v '^# Stack de dados' > "$NOVO" || true
fi
{
  echo "# Stack de dados: gravado por scripts/implantar_dados.sh em $(date -u +%Y-%m-%dT%H:%M:%SZ). Só nomes, nenhuma credencial."
  echo "AWS_REGION=us-east-1"
  echo "TABELA_PEDIDOS=$(saida_da_stack TabelaPedidos)"
  echo "TABELA_RESULTADOS=$(saida_da_stack TabelaResultados)"
  echo "TABELA_TRABALHADORES=$(saida_da_stack TabelaTrabalhadores)"
  echo "FILA_TAREFAS_URL=$(saida_da_stack FilaTarefasUrl)"
  echo "FILA_EVENTOS_URL=$(saida_da_stack FilaEventosUrl)"
  echo "BUCKET_PROCESSAMENTO=$(saida_da_stack BucketProcessamento)"
  echo "BUCKET_ARTEFATOS=$(saida_da_stack BucketArtefatos)"
} >> "$NOVO"
mv "$NOVO" "$ARQUIVO_ENV"
chmod 600 "$ARQUIVO_ENV"

echo
echo "Gravado $ARQUIVO_ENV. Para usar estes valores no terminal:"
echo "  set -a; source $ARQUIVO_ENV; set +a"
