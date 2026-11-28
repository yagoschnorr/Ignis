#!/usr/bin/env bash
# Empacota o código e envia para o bucket de artefatos (RF-5.1, I-5.4).
#
# Uso (na raiz do repositório, com o Learner Lab ligado e a stack de dados de pé):
#   bash scripts/publicar_artefato.sh
#
# Gera app-<sha curto>.tar.gz com:
#   comum/  servico_entrada/  servico_processamento/  (com os requirements.txt)
#   frontend/dist/      build do front-end (as instâncias não precisam de Node)
#   infra/user-data/    roteiros de instalação que a instância roda depois de baixar o pacote
# e envia para a raiz do bucket de artefatos (saída BucketArtefatos da stack de dados).
#
# A última linha do stdout é sempre ARTEFATO_VERSAO=<sha curto>: os scripts de
# implantação (5B) leem essa linha. Todo o resto vai para o stderr.
#
# A versão é o commit atual. Por isso o script recusa empacotar se o código que
# vai no pacote tiver alteração não commitada: o pacote tem de ser exatamente o
# commit cujo sha está no nome. Se a versão já está no bucket, não envia de novo.

set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/aws_comum.sh

# O que vai no pacote (mesmo layout do repositório: a API procura o front em
# frontend/dist, servico_entrada/front.py).
CONTEUDO=(comum servico_entrada servico_processamento infra/user-data)

# Só as pastas empacotadas contam: mudar docs/ ou o plano não impede publicar.
if [ -n "$(git status --porcelain -- "${CONTEUDO[@]}" frontend)" ]; then
  echo "ERRO: há alteração não commitada no código que vai no pacote:" >&2
  git status --short -- "${CONTEUDO[@]}" frontend >&2
  echo "Faça o commit (ou descarte) e rode de novo: o nome do pacote é o sha do commit." >&2
  exit 1
fi

VERSAO=$(git rev-parse --short=7 HEAD)
CHAVE="app-${VERSAO}.tar.gz"

conferir_credenciais
BUCKET=$(saida_da_stack BucketArtefatos)
if [ -z "$BUCKET" ] || [ "$BUCKET" = "None" ]; then
  echo "ERRO: a stack de dados não existe ou não tem a saída BucketArtefatos. Rode make implantar-dados." >&2
  exit 1
fi

# Chave fixa por versão: se já existe, o pacote é o mesmo (mesmo commit).
if aws_cli s3api head-object --bucket "$BUCKET" --key "$CHAVE" >/dev/null 2>&1; then
  echo "s3://$BUCKET/$CHAVE já existe; nada a enviar." >&2
  echo "ARTEFATO_VERSAO=$VERSAO"
  exit 0
fi

echo "Gerando o build do front-end (npm ci && npm run build)..." >&2
(cd frontend && npm ci --no-audit --no-fund && npm run build) >&2

PASTA=$(mktemp -d)
trap 'rm -rf "$PASTA"' EXIT
echo "Empacotando $CHAVE..." >&2
tar -czf "$PASTA/$CHAVE" \
  --exclude='__pycache__' --exclude='*.pyc' \
  "${CONTEUDO[@]}" frontend/dist
echo "  $(du -h "$PASTA/$CHAVE" | cut -f1) $(tar -tzf "$PASTA/$CHAVE" | wc -l) arquivos" >&2

echo "Enviando para s3://$BUCKET/$CHAVE..." >&2
aws_cli s3 cp "$PASTA/$CHAVE" "s3://$BUCKET/$CHAVE" --only-show-errors >&2

echo "ARTEFATO_VERSAO=$VERSAO"
