#!/usr/bin/env bash
# Outras falhas, medidas com um pedido em andamento (RF-6.5).
#
# Uso (na raiz do repositório, com a stack de aplicação de pé: make religar):
#   bash scripts/teste_outras_falhas.sh processo   ou   make outras-falhas MODO=processo
#   bash scripts/teste_outras_falhas.sh sigterm    ou   make outras-falhas MODO=sigterm
#   bash scripts/teste_outras_falhas.sh api        ou   make outras-falhas MODO=api
#
# Modos:
#   processo  kill -9 num processo consumidor com tarefa deste pedido. O supervisor cria
#             outro processo, e a tarefa volta pela fila quando a visibilidade vence (30 s).
#   sigterm   systemctl stop queimadas-worker numa instância: o supervisor recebe SIGTERM,
#             os consumidores terminam a tarefa atual e saem (RF-4.1). No fim, o serviço
#             é ligado de novo.
#   api       encerra uma instância da API direto pelo EC2, como uma queda (sem o Auto
#             Scaling tirá-la do ALB antes). Mede quanto tempo o ALB leva para parar de
#             mandar requisições para ela e quantas requisições sem repetição falham.
# Os comandos dentro da instância (kill e systemctl) vão pelo SSM Run Command, o
# mesmo agente do Session Manager. Plano B, se o Learner Lab bloquear o Run Command:
#   MANUAL=1 make outras-falhas MODO=processo
# O script diz em que instância e que comando digitar no Session Manager e espera um
# Enter; T0, T1, a prova e o CSV continuam automáticos.
#
# Em todos os modos: pedido com chave nova, espera 30%, falha em T0, acompanha até
# CONCLUIDO (T1), imprime a prova e acrescenta uma linha em docs/medicoes/outras_falhas.csv.
# Guia: docs/aws/04-teste-de-falha-e-medicoes.md.

set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/aws_comum.sh
source scripts/medicoes_comum.sh

MODO="${1:-}"
case "$MODO" in
  processo|sigterm|api) ;;
  *)
    echo "Uso: bash scripts/teste_outras_falhas.sh processo|sigterm|api" >&2
    exit 1
    ;;
esac
INICIO="${INICIO:-2020-01-01}"
FIM="${FIM:-2024-12-31}"
MANUAL="${MANUAL:-0}"
PROGRESSO_MINIMO=$(( (TOTAL_MUNICIPIOS * 30 + 99) / 100 ))
ARQUIVO_CSV="$PASTA_MEDICOES/outras_falhas.csv"

# Uso: rodar_na_instancia <instance-id> <comando>. Manda o comando pelo SSM Run
# Command (como root) e espera ele terminar (até 2 min). Imprime o status final.
rodar_na_instancia() {
  local instancia="$1" comando="$2" id_comando status
  if [ "$MANUAL" = "1" ]; then
    echo "Manual"   # o comando já foi digitado no Session Manager
    return 0
  fi
  if ! id_comando=$(aws_cli ssm send-command --instance-ids "$instancia" \
      --document-name AWS-RunShellScript \
      --parameters "$(jq -cn --arg c "$comando" '{commands: [$c]}')" \
      --query Command.CommandId --output text); then
    echo "ERRO: o SSM Run Command não aceitou o comando. Faça o passo à mão pelo" >&2
    echo "      Session Manager (guia 04, seção 'Se o SSM Run Command falhar')." >&2
    return 1
  fi
  # A invocação leva 1 ou 2 s para existir; até lá a consulta dá erro.
  for ((i = 1; i <= 120; i++)); do
    status=$(aws_cli ssm get-command-invocation --command-id "$id_comando" --instance-id "$instancia" \
      --query Status --output text 2>/dev/null || echo Pending)
    case "$status" in
      Success|Failed|Cancelled|TimedOut) echo "$status"; return 0 ;;
    esac
    sleep 1
  done
  echo "TimedOut"
}

conferir_credenciais
conferir_stack_app
esperar_trabalhadores 2
if [ "$MODO" = "api" ]; then
  # Duas APIs saudáveis antes de derrubar uma (a substituta de um teste anterior
  # pode ainda estar instalando). Até 10 min.
  TG_ARN=$(saida_da_app TargetGroupArn)
  for ((i = 1; i <= 60; i++)); do
    SAUDAVEIS=$(aws_cli elbv2 describe-target-health --target-group-arn "$TG_ARN" \
      --query "length(TargetHealthDescriptions[?TargetHealth.State=='healthy'])" --output text)
    [ "$SAUDAVEIS" -ge 2 ] && break
    echo "  $(date +%T): $SAUDAVEIS de 2 APIs saudáveis; esperando..."
    sleep 10
  done
  if [ "$SAUDAVEIS" -lt 2 ]; then
    echo "ERRO: não há 2 APIs saudáveis; derrubar uma deixaria o sistema sem API." >&2
    exit 1
  fi
fi

echo
echo "== Pedido $INICIO a $FIM (modo $MODO) =="
PEDIDO=$(enviar_pedido "$INICIO" "$FIM")
echo "pedido_id: $PEDIDO"
echo "Esperando $PROGRESSO_MINIMO de $TOTAL_MUNICIPIOS municípios (30%)..."
esperar_progresso "$PEDIDO" "$PROGRESSO_MINIMO" >/dev/null

DETALHE=""
if [ "$MODO" = "processo" ] || [ "$MODO" = "sigterm" ]; then
  # Instância de trabalho com tarefa deste pedido, e o PID de uma dessas tarefas.
  ALVO=""
  for ((i = 1; i <= 10; i++)); do
    ALVO=$(heartbeats_vivos | jq -r --arg p "$PEDIDO" '
      [ .[] | . as $h | .tarefas[] | select(.pedido_id == $p)
        | "\($h.instancia_id) \($h.az) \(.pid) \(.cod_ibge)" ] | first // empty')
    [ -n "$ALVO" ] && break
    sleep 2
  done
  if [ -z "$ALVO" ]; then
    echo "ERRO: nenhuma tarefa deste pedido no heartbeat. Rode de novo." >&2
    exit 1
  fi
  read -r INSTANCIA AZ PID COD <<< "$ALVO"
else
  # Instância da API: a primeira InService do ASG da API.
  ASG_API=$(saida_da_app AsgApi)
  read -r INSTANCIA AZ <<< "$(aws_cli autoscaling describe-auto-scaling-groups \
    --auto-scaling-group-names "$ASG_API" --output json \
    | jq -r '[.AutoScalingGroups[0].Instances[] | select(.LifecycleState == "InService")]
             | sort_by(.AvailabilityZone) | first | "\(.InstanceId) \(.AvailabilityZone)"')"
fi
PROGRESSO_T0=$(ler_pedido "$PEDIDO" | jq -r '.progresso.concluidos')

# Plano B (MANUAL=1): a pessoa digita o comando no Session Manager. O PID é de um
# processo consumidor, que continua o mesmo de uma tarefa para outra, então ainda vale
# enquanto ela digita. T0 é o Enter aqui, logo depois do Enter lá (erro de ~1 s).
if [ "$MANUAL" = "1" ] && [ "$MODO" != "api" ]; then
  if [ "$MODO" = "processo" ]; then COMANDO="sudo kill -9 $PID"; else COMANDO="sudo systemctl stop queimadas-worker"; fi
  echo
  echo "MANUAL: abra o Session Manager na instância $INSTANCIA ($AZ) e digite, SEM apertar Enter:"
  echo "    $COMANDO"
  read -r -p "Aperte Enter lá e, logo em seguida, Enter aqui. " _
fi

T0=$(agora_utc)
T0_MS=$(agora_ms)
case "$MODO" in
  processo)
    echo
    echo "== T0 = $T0: kill -9 no PID $PID ($INSTANCIA, $AZ), que processava o município $COD =="
    rodar_na_instancia "$INSTANCIA" "kill -9 $PID" >/dev/null
    DETALHE="pid=$PID;municipio_no_heartbeat=$COD;manual=$MANUAL"
    ;;
  sigterm)
    echo
    echo "== T0 = $T0: systemctl stop queimadas-worker em $INSTANCIA ($AZ) =="
    # Em qualquer saída do script (fim normal ou erro), o serviço é ligado de novo.
    if [ "$MANUAL" = "1" ]; then
      trap 'echo "MANUAL: ligue de novo o serviço no Session Manager de $INSTANCIA: sudo systemctl start queimadas-worker"' EXIT
      read -r -p "  Aperte Enter aqui quando o prompt voltar no Session Manager (serviço parado). " _
    else
      trap 'echo "Ligando de novo o queimadas-worker em $INSTANCIA..."; rodar_na_instancia "$INSTANCIA" "systemctl start queimadas-worker" >/dev/null || true' EXIT
    fi
    # O comando só termina quando o serviço parou: os consumidores terminaram a tarefa
    # atual e saíram (até 70 s, TimeoutStopSec).
    STATUS_STOP=$(rodar_na_instancia "$INSTANCIA" "systemctl stop queimadas-worker")
    PARADA_S=$(awk -v a="$T0_MS" -v b="$(agora_ms)" 'BEGIN { printf "%.1f", (b - a) / 1000 }')
    echo "  serviço parado em $PARADA_S s ($STATUS_STOP; inclui 1 a 2 s do SSM ou dos Enter)"
    DETALHE="parada_s=$PARADA_S;manual=$MANUAL"
    ;;
  api)
    echo
    echo "== T0 = $T0: instância da API $INSTANCIA ($AZ) encerrada pelo EC2 =="
    aws_cli ec2 terminate-instances --instance-ids "$INSTANCIA" >/dev/null
    # A cada 1 s: estado do alvo no ALB e uma requisição a /saude SEM repetição, para
    # contar o que um cliente sem tentativas veria. O cliente de verdade repete (C-8).
    TOTAL=0; FALHAS=0; FORA_S=""
    for ((i = 1; i <= 180; i++)); do
      TOTAL=$((TOTAL + 1))
      curl -sf --connect-timeout 3 --max-time 5 -o /dev/null "$URL_API/saude" || FALHAS=$((FALHAS + 1))
      ESTADO=$(aws_cli elbv2 describe-target-health --target-group-arn "$TG_ARN" \
        --targets "Id=$INSTANCIA,Port=8000" --query 'TargetHealthDescriptions[0].TargetHealth.State' --output text)
      if [ "$ESTADO" != "healthy" ]; then
        FORA_S=$(awk -v a="$T0_MS" -v b="$(agora_ms)" 'BEGIN { printf "%.1f", (b - a) / 1000 }')
        echo "  alvo $INSTANCIA saiu de healthy ($ESTADO) em $FORA_S s"
        break
      fi
      sleep 1
    done
    echo "  requisições a /saude sem repetição: $FALHAS falha(s) em $TOTAL"
    DETALHE="alvo_fora_s=${FORA_S:-nao_saiu};falhas_sem_repeticao=$FALHAS/$TOTAL"
    ;;
esac

FINAL=$(esperar_conclusao "$PEDIDO")
STATUS=$(jq -r '.status' <<< "$FINAL")
T1=$(jq -r '.concluido_em // empty' <<< "$FINAL")
if [ "$STATUS" != "CONCLUIDO" ]; then
  echo "ERRO: o pedido terminou em $STATUS: $(jq -c '.erro' <<< "$FINAL")" >&2
  exit 1
fi
RECUPERACAO=$(awk -v a="$T0_MS" -v b="$(texto_para_ms "$T1")" 'BEGIN { printf "%.1f", (b - a) / 1000 }')
echo
echo "== T1 = $T1: pedido CONCLUIDO; T1 − T0 = $RECUPERACAO s =="

if [ "$MODO" = "api" ]; then
  provar_pedido "$PEDIDO" "$T0" "-"
else
  provar_pedido "$PEDIDO" "$T0" "$INSTANCIA"
fi

[ -f "$ARQUIVO_CSV" ] || echo "data,tipo,pedido_id,periodo,alvo,az,progresso_em_t0,t0,t1,recuperacao_s,reprocessadas,itens,codigos,dlq,detalhe" > "$ARQUIVO_CSV"
echo "$(date +%F),$MODO,$PEDIDO,$INICIO/$FIM,$INSTANCIA,$AZ,$PROGRESSO_T0,$T0,$T1,$RECUPERACAO,$REPROCESSADAS,$ITENS,$CODIGOS,$DLQ,$DETALHE" >> "$ARQUIVO_CSV"
echo
echo "Linha acrescentada em $ARQUIVO_CSV."
if [ "$MODO" = "api" ]; then
  echo "O Auto Scaling cria a API substituta em 3 a 5 min. Antes do próximo teste: make status."
fi
