#!/usr/bin/env bash
# Implantação completa: stack de dados (se faltar), artefato e stack de aplicação (RF-5.4).
#
# Uso (na raiz do repositório, com o Learner Lab ligado):
#   bash scripts/implantar.sh        ou   make implantar
#   make implantar CREDITOS_CPU=unlimited   (modo de crédito das T3, ponto em aberto da Fase 6)
#
# Passos:
#   1. confere as credenciais;
#   2. cria a stack de dados se ela não existir (scripts/implantar_dados.sh) e envia
#      os dados para o S3 se o manifesto não estiver lá;
#   3. publica o artefato do commit atual (scripts/publicar_artefato.sh) e lê a
#      última linha ARTEFATO_VERSAO=<sha>;
#   4. descobre o IP público da equipe (checkip.amazonaws.com) para o AdminCidr;
#   5. cria ou atualiza a stack queimadas-app com "aws cloudformation deploy";
#   6. grava QUEIMADAS_URL em .env.local (sem apagar as outras linhas);
#   7. espera os 2 alvos do ALB ficarem saudáveis (o CREATE_COMPLETE sai antes de as
#      instâncias terminarem de instalar, D-5.4) e imprime a URL e os horários.
#
# Idempotente: rodar de novo sem mudar nada termina com "No changes to deploy".
# Guia: docs/aws/03-stack-de-aplicacao.md.

set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/aws_comum.sh

NOME_STACK_APP="queimadas-app"
TEMPLATE_APP="infra/cloudformation/app.yaml"
ARQUIVO_ENV=".env.local"
# Espera pelos alvos saudáveis: 60 consultas de 10 s = 10 minutos.
CONSULTAS_SAUDE=60

INICIO=$(date +%s)
echo "Início: $(date '+%d/%m/%Y %H:%M:%S')"

# Uso: estado_da_stack <nome>. Imprime o StackStatus ou NAO_EXISTE.
estado_da_stack() {
  aws_cli cloudformation describe-stacks --stack-name "$1" \
    --query 'Stacks[0].StackStatus' --output text 2>/dev/null || echo NAO_EXISTE
}

# Uso: saida_da_app <OutputKey>. Mesma ideia de saida_da_stack, para a stack de aplicação.
saida_da_app() {
  aws_cli cloudformation describe-stacks --stack-name "$NOME_STACK_APP" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text
}

# ---- 1. Credenciais.
conferir_credenciais

# ---- 2. Stack de dados, só se faltar.
ESTADO_DADOS=$(estado_da_stack "$NOME_STACK_DADOS")
case "$ESTADO_DADOS" in
  CREATE_COMPLETE|UPDATE_COMPLETE|UPDATE_ROLLBACK_COMPLETE)
    echo "Stack $NOME_STACK_DADOS já existe ($ESTADO_DADOS)."
    # .env.local sem os nomes (máquina nova, por exemplo): o implantar_dados.sh regrava.
    if ! grep -q '^FILA_TAREFAS_URL=' "$ARQUIVO_ENV" 2>/dev/null; then
      bash scripts/implantar_dados.sh
    fi
    ;;
  NAO_EXISTE)
    echo "Stack $NOME_STACK_DADOS não existe: criando."
    bash scripts/implantar_dados.sh
    ;;
  *)
    echo "ERRO: a stack $NOME_STACK_DADOS está em $ESTADO_DADOS." >&2
    echo "      Veja o motivo na aba Events (docs/aws/01-stack-de-dados.md, Erros comuns)." >&2
    exit 1
    ;;
esac

# Sem focos e malha no S3, os trabalhadores e a API não sobem. O manifesto é o último
# arquivo que o enviar_para_s3 grava: se ele existe, os dados estão lá.
BUCKET_PROCESSAMENTO=$(saida_da_stack BucketProcessamento)
if ! aws_cli s3api head-object --bucket "$BUCKET_PROCESSAMENTO" --key dados/manifesto.json >/dev/null 2>&1; then
  if [ ! -d dados/brutos ]; then
    echo "ERRO: s3://$BUCKET_PROCESSAMENTO/dados/ está vazio e não há dados/ neste computador." >&2
    echo "      Rode make ingestao (ou copie a pasta dados/ de outra pessoa da equipe) e rode de novo." >&2
    exit 1
  fi
  echo "Enviando focos e malha para s3://$BUCKET_PROCESSAMENTO/dados/ (make enviar-dados)..."
  make --no-print-directory enviar-dados
fi

# ---- 3. Artefato. O stderr do publicar_artefato.sh aparece no terminal; o stdout
# termina com ARTEFATO_VERSAO=<sha> (interface I-5.4).
SAIDA_ARTEFATO=$(bash scripts/publicar_artefato.sh)
VERSAO=$(echo "$SAIDA_ARTEFATO" | tail -n 1 | sed -n 's/^ARTEFATO_VERSAO=//p')
if ! [[ "$VERSAO" =~ ^[0-9a-f]{7}$ ]]; then
  echo "ERRO: o publicar_artefato.sh não terminou com ARTEFATO_VERSAO=<sha de 7 caracteres>." >&2
  exit 1
fi
echo "Artefato: app-$VERSAO.tar.gz"

# ---- 4. IP público da equipe (o mesmo endereço do guia 00, Passo 6). curl com prazo
# e 3 novas tentativas com espera crescente (C-8).
IP=$(curl -sf --connect-timeout 3 --max-time 5 --retry 3 https://checkip.amazonaws.com | tr -d '[:space:]')
if ! [[ "$IP" =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]]; then
  echo "ERRO: não consegui descobrir o IP público em checkip.amazonaws.com (resposta: '$IP')." >&2
  exit 1
fi
echo "IP da equipe para a porta 22: $IP/32"

# ---- 5. Stack de aplicação.
ESTADO_APP=$(estado_da_stack "$NOME_STACK_APP")
case "$ESTADO_APP" in
  NAO_EXISTE|CREATE_COMPLETE|UPDATE_COMPLETE|UPDATE_ROLLBACK_COMPLETE) ;;
  DELETE_IN_PROGRESS)
    # Um make pausar ainda está apagando a stack: espera terminar e cria de novo.
    echo "A stack $NOME_STACK_APP ainda está sendo removida; esperando..."
    aws_cli cloudformation wait stack-delete-complete --stack-name "$NOME_STACK_APP"
    ;;
  ROLLBACK_COMPLETE)
    # A primeira criação falhou. Nesse estado a stack não aceita deploy: só apagar.
    echo "A stack $NOME_STACK_APP está em ROLLBACK_COMPLETE (a criação anterior falhou)."
    echo "O motivo fica na aba Events. Apagando para criar de novo..."
    aws_cli cloudformation delete-stack --stack-name "$NOME_STACK_APP"
    aws_cli cloudformation wait stack-delete-complete --stack-name "$NOME_STACK_APP"
    ;;
  *)
    echo "ERRO: a stack $NOME_STACK_APP está em $ESTADO_APP. Espere terminar ou veja a aba Events." >&2
    exit 1
    ;;
esac

PARAMETROS=("ArtefatoVersao=$VERSAO" "AdminCidr=$IP/32")
# Sem CREDITOS_CPU, o deploy mantém o valor que a stack já tem (ou o padrão, standard).
if [ -n "${CREDITOS_CPU:-}" ]; then
  PARAMETROS+=("CreditosCpu=$CREDITOS_CPU")
fi

echo "Implantando a stack $NOME_STACK_APP (acompanhe na aba Events do CloudFormation)..."
aws_cli cloudformation deploy \
  --stack-name "$NOME_STACK_APP" \
  --template-file "$TEMPLATE_APP" \
  --parameter-overrides "${PARAMETROS[@]}" \
  --tags projeto=queimadas \
  --no-fail-on-empty-changeset

URL=$(saida_da_app UrlAlb)
TG_ARN=$(saida_da_app TargetGroupArn)

# ---- 6. QUEIMADAS_URL em .env.local, mantendo as outras linhas (nomes da stack de dados).
NOVO=$(mktemp)
if [ -f "$ARQUIVO_ENV" ]; then
  grep -v -E '^QUEIMADAS_URL=|^# Stack de aplicação' "$ARQUIVO_ENV" > "$NOVO" || true
fi
{
  echo "# Stack de aplicação: gravado por scripts/implantar.sh em $(date -u +%Y-%m-%dT%H:%M:%SZ). Muda a cada pausar + religar."
  echo "QUEIMADAS_URL=$URL"
} >> "$NOVO"
mv "$NOVO" "$ARQUIVO_ENV"
chmod 600 "$ARQUIVO_ENV"

# ---- 7. Espera os 2 alvos saudáveis (cada instância instala em 3 a 5 minutos).
echo "Esperando os 2 alvos do ALB ficarem saudáveis (até $((CONSULTAS_SAUDE * 10 / 60)) minutos)..."
SAUDAVEIS=0
for ((i = 1; i <= CONSULTAS_SAUDE; i++)); do
  SAUDAVEIS=$(aws_cli elbv2 describe-target-health --target-group-arn "$TG_ARN" \
    --query "length(TargetHealthDescriptions[?TargetHealth.State=='healthy'])" --output text)
  if [ "$SAUDAVEIS" -ge 2 ]; then
    break
  fi
  echo "  $(date +%T): $SAUDAVEIS de 2 saudáveis"
  sleep 10
done

FIM=$(date +%s)
echo
echo "Fim: $(date '+%d/%m/%Y %H:%M:%S') ($(( (FIM - INICIO) / 60 )) min $(( (FIM - INICIO) % 60 )) s)"
echo "Artefato: $VERSAO"
echo "URL do ALB: $URL   (gravada em $ARQUIVO_ENV como QUEIMADAS_URL)"

if [ "$SAUDAVEIS" -lt 2 ]; then
  echo "AVISO: só $SAUDAVEIS de 2 alvos saudáveis depois de 10 minutos." >&2
  echo "       Veja docs/aws/03-stack-de-aplicacao.md (Erros comuns: alvo unhealthy) e rode bash scripts/status.sh." >&2
  exit 1
fi
echo "Pronto. Estado das instâncias, filas e heartbeats: bash scripts/status.sh"
