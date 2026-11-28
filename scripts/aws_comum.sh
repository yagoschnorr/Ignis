# Trecho comum aos scripts que chamam a AWS CLI. Não é executado sozinho:
# os scripts carregam este arquivo com "source scripts/aws_comum.sh".
#
# - Região fixa us-east-1 (CLAUDE.md), mesmo que o terminal tenha outra.
# - Prazos e tentativas em toda chamada (contrato C-8): o modo "standard" da
#   CLI repete com espera exponencial; AWS_MAX_ATTEMPTS conta todas as
#   chamadas, incluindo a primeira.
# - Nenhuma credencial aqui: a CLI usa ~/.aws/credentials (Learner Lab).

export AWS_REGION=us-east-1
export AWS_DEFAULT_REGION=us-east-1
export AWS_RETRY_MODE=standard
export AWS_MAX_ATTEMPTS=4
# Sem paginador (less): a saída vai direto para o terminal.
export AWS_PAGER=""

NOME_STACK_DADOS="queimadas-dados"

# Uso: aws_cli <argumentos da AWS CLI>
# Mesma coisa que "aws", com prazo de conexão (10 s) e de leitura (60 s).
aws_cli() {
  aws --cli-connect-timeout 10 --cli-read-timeout 60 "$@"
}

# Para o script com uma mensagem clara se as credenciais não funcionarem.
# Não imprime nenhum valor de credencial.
conferir_credenciais() {
  if ! aws_cli sts get-caller-identity --query Arn --output text >/dev/null; then
    echo "ERRO: a AWS CLI não conseguiu usar as credenciais." >&2
    echo "      Confira se o Learner Lab está ligado (bolinha verde) e se o bloco" >&2
    echo "      novo do AWS Details está em ~/.aws/credentials (docs/aws/00-learner-lab-e-cli.md, Passo 2)." >&2
    exit 1
  fi
}

# Uso: saida_da_stack <OutputKey>
# Imprime o valor de uma saída (Outputs) da stack de dados.
saida_da_stack() {
  aws_cli cloudformation describe-stacks --stack-name "$NOME_STACK_DADOS" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text
}
