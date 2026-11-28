#!/usr/bin/env bash
# Teste de fumaça do Learner Lab (RF-3.4): descobre se o laboratório aceita
# criar uma instância Ubuntu 24.04 com o perfil LabInstanceProfile e se o
# Session Manager enxerga a instância. Depois encerra a instância.
#
# Uso (na raiz do repositório, com o Learner Lab ligado):
#   bash scripts/teste_fumaca_learner_lab.sh        ou   make teste-fumaca
#
# Custo: uma t3.micro por poucos minutos (centavos de dólar).
# Resultado: acrescentado em docs/medicoes/teste_fumaca_learner_lab.md.
#
# A instância é encerrada em QUALQUER saída do script (fim normal, erro ou
# Ctrl+C), pelo "trap" abaixo (RNF-3.3).

set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/aws_comum.sh

NOME_INSTANCIA="queimadas-teste-fumaca"
RESULTADO="docs/medicoes/teste_fumaca_learner_lab.md"
# Parâmetros públicos do SSM: a AWS mantém neles o id da AMI mais recente.
AMI_UBUNTU="/aws/service/canonical/ubuntu/server/24.04/stable/current/amd64/hvm/ebs-gp3/ami-id"
AMI_AL2023="/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-x86_64"

INSTANCIA=""   # id da instância criada; vazio = nada para encerrar

encerrar() {
  if [ -n "$INSTANCIA" ]; then
    echo "Encerrando $INSTANCIA..."
    aws_cli ec2 terminate-instances --instance-ids "$INSTANCIA" >/dev/null \
      || echo "AVISO: não consegui pedir o encerramento de $INSTANCIA. Encerre pelo script de novo ou confira no console." >&2
    aws_cli ec2 wait instance-terminated --instance-ids "$INSTANCIA" \
      || echo "AVISO: $INSTANCIA ainda não aparece como terminated. Confira no console (EC2 > Instâncias)." >&2
    INSTANCIA=""
  fi
}

# Rede de segurança: se o script for interrompido entre a criação da
# instância e a leitura do id dela, a variável INSTANCIA fica vazia. Por isso,
# na saída, também encerramos qualquer instância com a etiqueta deste teste
# (só este script usa o nome queimadas-teste-fumaca).
encerrar_sobras() {
  encerrar
  local sobras
  sobras=$(aws_cli ec2 describe-instances \
    --filters "Name=tag:Name,Values=$NOME_INSTANCIA" "Name=instance-state-name,Values=pending,running,stopping,stopped" \
    --query 'Reservations[].Instances[].InstanceId' --output text 2>/dev/null || true)
  if [ -n "$sobras" ] && [ "$sobras" != "None" ]; then
    echo "Encerrando instâncias que sobraram do teste: $sobras"
    # $sobras sem aspas de propósito: pode ter vários ids separados por espaço.
    aws_cli ec2 terminate-instances --instance-ids $sobras >/dev/null \
      || echo "AVISO: confira no console (EC2 > Instâncias) e encerre: $sobras" >&2
  fi
}
trap encerrar_sobras EXIT
# Ctrl+C ou kill: sai pelo caminho normal, que roda o "encerrar".
trap 'exit 130' INT TERM

registrar() {
  # Uma linha da tabela de resultados. Não grava o número da conta.
  if [ ! -f "$RESULTADO" ]; then
    {
      echo "# Teste de fumaça do Learner Lab"
      echo
      echo "Gerado por \`scripts/teste_fumaca_learner_lab.sh\` (RF-3.4). Uma linha por tentativa."
      echo
      echo "| Quando (UTC) | Sistema | AMI | Tipo | Criou a instância? | Session Manager | Sistema visto pelo SSM |"
      echo "| --- | --- | --- | --- | --- | --- | --- |"
    } > "$RESULTADO"
  fi
  echo "| $(date -u +%Y-%m-%dT%H:%M:%SZ) | $1 | $2 | t3.micro | $3 | $4 | $5 |" >> "$RESULTADO"
}

# Uso: tentar <rótulo> <parâmetro do SSM com a AMI>
# Devolve 0 se deu tudo certo, 1 se a criação foi recusada (AMI não aceita)
# e 2 se a instância foi criada, mas não ficou running ou o SSM não a viu.
# Chamada com "||", a função roda sem o set -e: cada passo confere o próprio erro.
tentar() {
  local rotulo="$1" parametro="$2" ami erro
  ami=$(aws_cli ssm get-parameter --name "$parametro" --query Parameter.Value --output text)
  echo
  echo "== $rotulo: AMI $ami"

  erro=$(mktemp)
  # IMDSv2 obrigatório (HttpTokens=required): boa prática de segurança (R8).
  # Sem chave SSH e sem security group próprio: a sub-rede e o security group
  # padrão da VPC padrão bastam para o agente do SSM sair para a internet.
  if ! INSTANCIA=$(aws_cli ec2 run-instances \
      --image-id "$ami" \
      --instance-type t3.micro \
      --count 1 \
      --iam-instance-profile Name=LabInstanceProfile \
      --metadata-options HttpTokens=required,HttpEndpoint=enabled \
      --tag-specifications "ResourceType=instance,Tags=[{Key=Name,Value=$NOME_INSTANCIA},{Key=projeto,Value=queimadas}]" \
      --query 'Instances[0].InstanceId' --output text 2>"$erro"); then
    INSTANCIA=""
    echo "A criação foi recusada:"
    cat "$erro"
    registrar "$rotulo" "$ami" "não ($(head -c 150 "$erro" | tr '\n|' '  '))" "—" "—"
    rm -f "$erro"
    return 1
  fi
  rm -f "$erro"

  echo "Instância $INSTANCIA criada. Esperando ficar running..."
  if ! aws_cli ec2 wait instance-running --instance-ids "$INSTANCIA"; then
    registrar "$rotulo" "$ami" "sim, mas não ficou running" "—" "—"
    encerrar
    return 2
  fi
  echo "Running. Esperando o agente do Session Manager se registrar (até 5 min)..."

  local situacao="Não registrou em 5 min" sistema="—" resposta
  for _ in $(seq 1 30); do
    resposta=$(aws_cli ssm describe-instance-information \
      --filters "Key=InstanceIds,Values=$INSTANCIA" \
      --query 'InstanceInformationList[0].[PingStatus,PlatformName,PlatformVersion]' --output text)
    if [ "$(echo "$resposta" | cut -f1)" = "Online" ]; then
      situacao="Online"
      sistema=$(echo "$resposta" | cut -f2,3 | tr '\t' ' ')
      break
    fi
    sleep 10
  done
  echo "Session Manager: $situacao ($sistema)"
  registrar "$rotulo" "$ami" "sim" "$situacao" "$sistema"

  encerrar
  [ "$situacao" = "Online" ] || return 2
}

conferir_credenciais

CODIGO=0
tentar "Ubuntu 24.04" "$AMI_UBUNTU" || CODIGO=$?
case "$CODIGO" in
  0) echo "Ubuntu 24.04 aceita e com Session Manager." ;;
  1)
    # A AMI do Ubuntu foi recusada: plano B com Amazon Linux 2023.
    echo "Ubuntu recusada. Tentando Amazon Linux 2023..."
    CODIGO=0
    tentar "Amazon Linux 2023" "$AMI_AL2023" || CODIGO=$?
    ;;
  *) echo "A instância Ubuntu foi criada, mas não ficou pronta ou o Session Manager não respondeu." ;;
esac

# Prova de que nada ficou ligado (RNF-3.3).
echo
echo "Instâncias do teste que ainda existem (esperado: nenhuma linha):"
aws_cli ec2 describe-instances \
  --filters "Name=tag:Name,Values=$NOME_INSTANCIA" "Name=instance-state-name,Values=pending,running,stopping,stopped" \
  --query 'Reservations[].Instances[].[InstanceId,State.Name]' --output text

echo
echo "Resultado acrescentado em $RESULTADO."
exit "$CODIGO"
