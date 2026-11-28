#!/usr/bin/env bash
# Esvazia os dois buckets e apaga a stack de dados. APAGA TODOS OS DADOS:
# focos e malha no S3, pedidos, resultados e mensagens das filas.
#
# Uso (na raiz do repositório, com o Learner Lab ligado):
#   bash scripts/remover_dados.sh        ou   make remover-dados
#
# Pede que você digite o nome da stack para confirmar. Para recriar:
# bash scripts/implantar_dados.sh e depois make enviar-dados.

set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/aws_comum.sh

conferir_credenciais

if ! aws_cli cloudformation describe-stacks --stack-name "$NOME_STACK_DADOS" >/dev/null 2>&1; then
  echo "A stack $NOME_STACK_DADOS não existe. Nada a remover."
  exit 0
fi

BUCKETS="$(saida_da_stack BucketProcessamento) $(saida_da_stack BucketArtefatos)"

echo "Isto vai apagar a stack $NOME_STACK_DADOS e TUDO o que está nela:"
echo "  - buckets: $BUCKETS (todos os arquivos)"
echo "  - tabelas queimadas-pedidos, queimadas-resultados, queimadas-trabalhadores"
echo "  - filas queimadas-tarefas, queimadas-eventos e as DLQs"
read -r -p "Digite o nome da stack ($NOME_STACK_DADOS) para confirmar: " RESPOSTA
if [ "$RESPOSTA" != "$NOME_STACK_DADOS" ]; then
  echo "Confirmação diferente de '$NOME_STACK_DADOS'. Nada foi apagado."
  exit 1
fi

# O CloudFormation não apaga bucket com arquivos dentro: esvaziamos antes.
esvaziar_bucket() {
  local bucket="$1"
  if ! aws_cli s3api head-bucket --bucket "$bucket" >/dev/null 2>&1; then
    echo "  $bucket não existe mais, pulando."
    return
  fi
  echo "  Esvaziando $bucket..."
  aws_cli s3 rm "s3://$bucket" --recursive --only-show-errors
  # Se alguém tiver ligado o versionamento, sobram versões antigas e
  # marcadores de exclusão. Apagamos de 1000 em 1000 até não sobrar nada.
  while true; do
    local lote
    lote=$(aws_cli s3api list-object-versions --bucket "$bucket" --max-items 1000 --output json \
      | jq -c '{Objects: ([.Versions[]?, .DeleteMarkers[]?] | map({Key, VersionId})), Quiet: true}')
    # Bucket vazio: a CLI pode responder sem nenhum texto.
    if [ -z "$lote" ] || [ "$(echo "$lote" | jq '.Objects | length')" -eq 0 ]; then
      break
    fi
    aws_cli s3api delete-objects --bucket "$bucket" --delete "$lote" >/dev/null
  done
}

echo "Esvaziando os buckets..."
for bucket in $BUCKETS; do
  esvaziar_bucket "$bucket"
done

echo "Apagando a stack $NOME_STACK_DADOS (acompanhe na aba Events do CloudFormation)..."
aws_cli cloudformation delete-stack --stack-name "$NOME_STACK_DADOS"
aws_cli cloudformation wait stack-delete-complete --stack-name "$NOME_STACK_DADOS"

# Tira do .env.local os nomes que não existem mais.
if [ -f .env.local ]; then
  NOVO=$(mktemp)
  grep -v -E '^(AWS_REGION|TABELA_[A-Z]+|FILA_[A-Z]+_URL|BUCKET_[A-Z]+)=' .env.local \
    | grep -v '^# Stack de dados' > "$NOVO" || true
  mv "$NOVO" .env.local
  chmod 600 .env.local
fi

echo "Stack $NOME_STACK_DADOS removida."
