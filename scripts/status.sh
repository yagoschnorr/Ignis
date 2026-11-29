#!/usr/bin/env bash
# Retrato do sistema na AWS (RF-5.5): instâncias, alvos do ALB, filas e heartbeats.
#
# Uso (na raiz do repositório, com o Learner Lab ligado):
#   bash scripts/status.sh        ou   make status
#   watch -n 5 bash scripts/status.sh    (atualiza a cada 5 s, útil no teste de falha)
#
# Mostra:
#   1. instâncias de cada Auto Scaling group (saídas AsgApi e AsgTrabalhadores), com
#      zona, estado no ciclo de vida e saúde para o Auto Scaling;
#   2. saúde de cada alvo no target group do ALB (saída TargetGroupArn);
#   3. mensagens visíveis e em voo nas filas de tarefas e de eventos e nas DLQs;
#   4. heartbeats da tabela trabalhadores, com a idade em segundos.
# Sem a stack de aplicação (depois do make pausar, ou com os serviços rodando no
# computador, guia 02), mostra só as filas e os heartbeats.
# Só lê: não cria nem muda nada.

set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/aws_comum.sh

NOME_STACK_APP="queimadas-app"
# Instância viva = heartbeat nos últimos 30 s (contrato C-3, tabela trabalhadores).
LIMITE_VIVA=30

saida_da_app() {
  aws_cli cloudformation describe-stacks --stack-name "$NOME_STACK_APP" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text
}

conferir_credenciais
echo "Situação em $(date '+%d/%m/%Y %H:%M:%S')"

# ---- 1 e 2. Instâncias e alvos (só se a stack de aplicação existir).
if aws_cli cloudformation describe-stacks --stack-name "$NOME_STACK_APP" >/dev/null 2>&1; then
  echo
  echo "== Instâncias por Auto Scaling group =="
  for SAIDA in AsgApi AsgTrabalhadores; do
    ASG=$(saida_da_app "$SAIDA")
    if [ -z "$ASG" ] || [ "$ASG" = "None" ]; then
      echo "$SAIDA: a stack ainda não tem essa saída (criação em andamento?)."
      continue
    fi
    # Linha de cabeçalho com mínimo/desejado/máximo, depois uma linha por instância,
    # ordenadas pela zona.
    aws_cli autoscaling describe-auto-scaling-groups --auto-scaling-group-names "$ASG" --output json \
      | jq -r '.AutoScalingGroups[0] |
          "\(.AutoScalingGroupName)  (mín \(.MinSize), desejado \(.DesiredCapacity), máx \(.MaxSize))",
          (.Instances | sort_by(.AvailabilityZone)[] |
            "  \(.AvailabilityZone)  \(.InstanceId)  \(.InstanceType)  \(.LifecycleState)  \(.HealthStatus)")'
  done

  echo
  echo "== Alvos do ALB (target group da API, health check em /saude) =="
  TG_ARN=$(saida_da_app TargetGroupArn)
  aws_cli elbv2 describe-target-health --target-group-arn "$TG_ARN" --output json \
    | jq -r 'if (.TargetHealthDescriptions | length) == 0 then "  nenhum alvo registrado ainda"
             else .TargetHealthDescriptions[] |
               "  \(.Target.Id)  \(.TargetHealth.State)\(if .TargetHealth.Reason then "  (\(.TargetHealth.Reason))" else "" end)"
             end'
  echo "URL: $(saida_da_app UrlAlb)"
else
  echo
  echo "Stack $NOME_STACK_APP não existe (make pausar, ou serviços rodando localmente):"
  echo "mostrando só as filas e os heartbeats."
fi

# ---- 3. Filas e DLQs.
echo
echo "== Filas (visíveis = esperando um consumidor; em voo = recebidas e ainda não apagadas) =="
# %10s no cabeçalho: o printf conta bytes, e o "í" de "visíveis" ocupa 2.
printf '  %-26s %10s %7s\n' "fila" "visíveis" "em voo"
for SAIDA in FilaTarefasUrl FilaTarefasDlqUrl FilaEventosUrl FilaEventosDlqUrl; do
  URL_FILA=$(saida_da_stack "$SAIDA")
  # Os dois números são aproximados: o SQS os atualiza com atraso de até 1 minuto.
  VALORES=$(aws_cli sqs get-queue-attributes --queue-url "$URL_FILA" \
    --attribute-names ApproximateNumberOfMessages ApproximateNumberOfMessagesNotVisible \
    --query 'Attributes.[ApproximateNumberOfMessages, ApproximateNumberOfMessagesNotVisible]' --output text)
  read -r VISIVEIS EM_VOO <<< "$VALORES"
  # ${URL_FILA##*/}: o nome da fila é o fim da URL.
  printf '  %-26s %9s %7s\n' "${URL_FILA##*/}" "$VISIVEIS" "$EM_VOO"
done

# ---- 4. Heartbeats. A tabela tem poucos itens (um por instância ou supervisor local),
# então um scan basta. Leitura forte para ver o último heartbeat gravado.
echo
echo "== Heartbeats (tabela trabalhadores; viva = atualizado há até ${LIMITE_VIVA} s) =="
TABELA=$(saida_da_stack TabelaTrabalhadores)
aws_cli dynamodb scan --table-name "$TABELA" --consistent-read --output json \
  | jq -r --argjson agora "$(date +%s)" --argjson limite "$LIMITE_VIVA" '
      if (.Items | length) == 0 then "  nenhum heartbeat na tabela"
      else
        .Items
        # atualizado_em vem como 2026-11-28T02:22:40.123Z; o jq só lê sem os milissegundos.
        | map({id: .instancia_id.S, az: (.az.S // "?"), processos: (.processos.N // "?"),
               tarefas: ((.tarefas_em_andamento.L // []) | length),
               idade: ($agora - (.atualizado_em.S | sub("\\.[0-9]+Z$"; "Z") | fromdateiso8601))})
        | sort_by(.az, .idade)[]
        | "  \(.az)  \(.id)  processos \(.processos)  tarefas \(.tarefas)  idade \(.idade) s  \(if .idade <= $limite then "VIVA" else "parada" end)"
      end'
