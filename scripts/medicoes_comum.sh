# Trecho comum aos scripts da Fase 6 (teste_falha.sh, teste_outras_falhas.sh,
# medir_desempenho.sh, medir_historico.sh). Não é executado sozinho: os scripts
# carregam este arquivo depois do aws_comum.sh:
#   source scripts/aws_comum.sh
#   source scripts/medicoes_comum.sh
#
# O que tem aqui:
#   - chamadas à API pelo ALB (enviar pedido, ler pedido, esperar progresso);
#   - heartbeats vivos e espera pelos trabalhadores;
#   - registro do CPUCreditBalance (RF-6.4);
#   - prova de não duplicação de um pedido (RF-6.1, item 5).
# Só lê e envia pedidos: nada aqui cria recurso na AWS.

# Sem isto, o bash desliga o "set -e" dentro de $(...): um erro numa função chamada
# como VARIAVEL=$(funcao) não pararia o script.
shopt -s inherit_errexit

# Números com ponto decimal. Com o idioma pt_BR do Ubuntu, o awk leria "50.2" como 50
# e escreveria "50,3", o que estragaria as médias e o CSV.
export LC_NUMERIC=C

NOME_STACK_APP="queimadas-app"
PASTA_MEDICOES="docs/medicoes"
TOTAL_MUNICIPIOS=144
# Heartbeat com menos de 30 s = instância viva (contrato C-3).
LIMITE_VIVA_S=30

# Chamadas ao ALB com os prazos e tentativas do cliente (C-8): 3 s para conectar,
# 10 s no total, 3 novas tentativas com espera crescente (1, 2 e 4 s). O POST pode
# ser repetido com segurança porque leva sempre a mesma Idempotency-Key.
CURL_API=(curl -sS --fail-with-body --connect-timeout 3 --max-time 10 --retry 3 --retry-connrefused)

saida_da_app() {
  aws_cli cloudformation describe-stacks --stack-name "$NOME_STACK_APP" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text
}

# Para o script se a stack de aplicação não existir (make religar antes).
conferir_stack_app() {
  if ! aws_cli cloudformation describe-stacks --stack-name "$NOME_STACK_APP" >/dev/null 2>&1; then
    echo "ERRO: a stack $NOME_STACK_APP não existe. Rode make religar antes." >&2
    exit 1
  fi
  URL_API=$(saida_da_app UrlAlb)
}

# Instante atual em milissegundos (época Unix) e em texto UTC com milissegundos,
# no mesmo formato do atualizado_em e do concluido_em (comum/tempo.py).
agora_ms() { date +%s%3N; }
agora_utc() { date -u +%Y-%m-%dT%H:%M:%S.%3NZ; }
# Uso: texto_para_ms 2026-11-28T22:04:48.123Z
texto_para_ms() { date -d "$1" +%s%3N; }

# Uso: enviar_pedido <data_inicio> <data_fim>. Imprime o pedido_id.
# Chave nova a cada pedido: o kernel do Linux gera um UUID aleatório em /proc.
enviar_pedido() {
  local chave corpo
  chave=$(cat /proc/sys/kernel/random/uuid)
  corpo=$(jq -cn --arg i "$1" --arg f "$2" '{data_inicio: $i, data_fim: $f, satelite: "referencia"}')
  "${CURL_API[@]}" -X POST "$URL_API/relatorios" \
    -H "Content-Type: application/json" -H "Idempotency-Key: $chave" \
    -d "$corpo" | jq -r '.pedido_id'
}

# Uso: ler_pedido <pedido_id>. Imprime o JSON de GET /relatorios/{id} (leitura forte).
ler_pedido() {
  "${CURL_API[@]}" "$URL_API/relatorios/$1"
}

# Uso: esperar_progresso <pedido_id> <municípios>. Consulta a cada 1 s até o
# pedido ter pelo menos esse número de municípios concluídos. Para com erro se o
# pedido terminar antes (o teste precisa do pedido em andamento, RNF-6.1).
esperar_progresso() {
  local pedido="$1" minimo="$2" json status concluidos
  while true; do
    json=$(ler_pedido "$pedido")
    status=$(jq -r '.status' <<< "$json")
    concluidos=$(jq -r '.progresso.concluidos' <<< "$json")
    if [ "$concluidos" -ge "$minimo" ] && [ "$status" = "PROCESSANDO" ]; then
      echo "$concluidos"
      return 0
    fi
    if [ "$status" = "CONSOLIDANDO" ] || [ "$status" = "CONCLUIDO" ] || [ "$status" = "FALHOU" ]; then
      echo "ERRO: o pedido chegou a $status antes de $minimo municípios; use um período maior." >&2
      return 1
    fi
    echo "  $(date +%T): $status, $concluidos de $TOTAL_MUNICIPIOS" >&2
    sleep 1
  done
}

# Uso: esperar_conclusao <pedido_id>. Consulta a cada 1 s (até 20 min) e imprime o
# JSON final quando o pedido chega a CONCLUIDO ou FALHOU.
esperar_conclusao() {
  local pedido="$1" json status ultimo=""
  for ((i = 1; i <= 1200; i++)); do
    json=$(ler_pedido "$pedido")
    status=$(jq -r '.status' <<< "$json")
    if [ "$status" = "CONCLUIDO" ] || [ "$status" = "FALHOU" ]; then
      echo "$json"
      return 0
    fi
    # Uma linha a cada mudança de progresso, para não encher a tela.
    local linha
    linha="$status, $(jq -r '.progresso.concluidos' <<< "$json") de $TOTAL_MUNICIPIOS"
    if [ "$linha" != "$ultimo" ]; then
      echo "  $(date +%T): $linha" >&2
      ultimo="$linha"
    fi
    sleep 1
  done
  echo "ERRO: o pedido $pedido não terminou em 20 minutos." >&2
  return 1
}

# Imprime os heartbeats vivos dos trabalhadores na AWS (sem os locais), como uma
# lista JSON: [{instancia_id, az, processos, tarefas: [{pedido_id, cod_ibge, pid, desde}]}].
heartbeats_vivos() {
  local tabela
  tabela=$(saida_da_stack TabelaTrabalhadores)
  aws_cli dynamodb scan --table-name "$tabela" --consistent-read --output json \
    | jq --argjson agora "$(date +%s)" --argjson limite "$LIMITE_VIVA_S" '
        [ .Items[]
          | select(.az.S != "local")
          # atualizado_em vem com milissegundos; o jq só lê sem eles.
          | select(($agora - (.atualizado_em.S | sub("\\.[0-9]+Z$"; "Z") | fromdateiso8601)) <= $limite)
          | { instancia_id: .instancia_id.S, az: .az.S, processos: (.processos.N | tonumber),
              tarefas: [ (.tarefas_em_andamento.L // [])[].M
                         | { pedido_id: .pedido_id.S, cod_ibge: .cod_ibge.S,
                             pid: (.pid.N | tonumber), desde: .desde.S } ] } ]'
}

# Uso: esperar_trabalhadores <N>. Espera (até 15 min) o ASG de trabalhadores ter
# exatamente N instâncias e haver N heartbeats vivos com processos > 0.
esperar_trabalhadores() {
  local quantos="$1" asg no_asg vivos
  asg=$(saida_da_app AsgTrabalhadores)
  for ((i = 1; i <= 90; i++)); do
    no_asg=$(aws_cli autoscaling describe-auto-scaling-groups --auto-scaling-group-names "$asg" \
      --query 'length(AutoScalingGroups[0].Instances)' --output text)
    vivos=$(heartbeats_vivos | jq '[.[] | select(.processos > 0)] | length')
    if [ "$no_asg" -eq "$quantos" ] && [ "$vivos" -eq "$quantos" ]; then
      echo "  $(date +%T): $quantos trabalhador(es) no ASG, $vivos heartbeat(s) vivo(s)." >&2
      return 0
    fi
    echo "  $(date +%T): $no_asg instância(s) no ASG, $vivos heartbeat(s) vivo(s); esperando $quantos..." >&2
    sleep 10
  done
  echo "ERRO: os trabalhadores não chegaram a $quantos em 15 minutos (veja make status)." >&2
  return 1
}

# Uso: registrar_creditos <série>. RF-6.4: grava em docs/medicoes/creditos.csv o modo de
# crédito e o último CPUCreditBalance (média de 5 min, CloudWatch) de cada trabalhador vivo.
# Em modo standard com saldo abaixo de 10, a medição não vale: para com erro.
registrar_creditos() {
  local serie="$1" arquivo="$PASTA_MEDICOES/creditos.csv" inicio fim baixo=0
  [ -f "$arquivo" ] || echo "data,serie,instancia_id,az,modo,cpu_credit_balance,cpu_surplus_credit_balance" > "$arquivo"
  inicio=$(date -u -d '-15 min' +%Y-%m-%dT%H:%M:%SZ)
  fim=$(date -u +%Y-%m-%dT%H:%M:%SZ)
  echo "Créditos de CPU dos trabalhadores ($serie):" >&2
  while read -r id az; do
    local modo saldo excedente
    modo=$(aws_cli ec2 describe-instance-credit-specifications --instance-ids "$id" \
      --query 'InstanceCreditSpecifications[0].CpuCredits' --output text)
    # Último ponto de 5 min. "None" = a instância é nova e o CloudWatch ainda não tem dado.
    saldo=$(aws_cli cloudwatch get-metric-statistics --namespace AWS/EC2 --metric-name CPUCreditBalance \
      --dimensions "Name=InstanceId,Value=$id" --start-time "$inicio" --end-time "$fim" \
      --period 300 --statistics Average --query 'sort_by(Datapoints, &Timestamp)[-1].Average' --output text)
    excedente=$(aws_cli cloudwatch get-metric-statistics --namespace AWS/EC2 --metric-name CPUSurplusCreditBalance \
      --dimensions "Name=InstanceId,Value=$id" --start-time "$inicio" --end-time "$fim" \
      --period 300 --statistics Average --query 'sort_by(Datapoints, &Timestamp)[-1].Average' --output text)
    echo "  $az $id: modo $modo, saldo $saldo, excedente $excedente" >&2
    echo "$(agora_utc),$serie,$id,$az,$modo,$saldo,$excedente" >> "$arquivo"
    if [ "$modo" = "standard" ] && { [ "$saldo" = "None" ] || awk -v s="$saldo" 'BEGIN { exit !(s < 10) }'; }; then
      baixo=1
    fi
  done < <(heartbeats_vivos | jq -r '.[] | "\(.instancia_id) \(.az)"')
  if [ "$baixo" -eq 1 ]; then
    echo "ERRO: trabalhador em modo standard com saldo de crédito baixo: a CPU pode estar limitada" >&2
    echo "      e a medição não valeria (RF-6.4). Rode make implantar (CREDITOS_CPU=unlimited é o" >&2
    echo "      padrão do Makefile, D-6.1) ou espere o saldo subir." >&2
    return 1
  fi
}

# Uso: provar_pedido <pedido_id> <t0_utc> <instância_encerrada ou "-">.
# Imprime a prova de não duplicação (RF-6.1, item 5) e deixa nas variáveis globais
# ITENS, CODIGOS, REPROCESSADAS e DLQ os números que vão para o CSV.
provar_pedido() {
  local pedido="$1" t0="$2" encerrada="$3" tabela itens_json
  tabela=$(saida_da_stack TabelaResultados)
  # Todos os itens do pedido (chave de partição), com leitura forte. Só leitura:
  # o script não é serviço e nunca escreve em resultados (C-1).
  itens_json=$(aws_cli dynamodb query --table-name "$tabela" --consistent-read \
    --key-condition-expression "pedido_id = :p" \
    --expression-attribute-values "$(jq -cn --arg p "$pedido" '{":p": {S: $p}}')" --output json \
    | jq '[ .Items[] | select(.cod_ibge.S | test("^[0-9]{7}$"))
            | { cod: .cod_ibge.S, instancia: .instancia_id.S, az: .az.S,
                recebimentos: (.receive_count.N | tonumber), em: .processado_em.S } ]')
  ITENS=$(jq 'length' <<< "$itens_json")
  REPROCESSADAS=$(jq '[.[] | select(.recebimentos > 1)] | length' <<< "$itens_json")
  # Códigos no pedido: municipios_concluidos de GET /relatorios/{id} (leitura forte, C-6.2).
  CODIGOS=$(ler_pedido "$pedido" | jq '.municipios_concluidos | length')

  # DLQs: mensagens visíveis + em voo nas duas filas de mensagens mortas.
  DLQ=0
  local saida url valores
  for saida in FilaTarefasDlqUrl FilaEventosDlqUrl; do
    url=$(saida_da_stack "$saida")
    valores=$(aws_cli sqs get-queue-attributes --queue-url "$url" \
      --attribute-names ApproximateNumberOfMessages ApproximateNumberOfMessagesNotVisible \
      --query 'Attributes.[ApproximateNumberOfMessages, ApproximateNumberOfMessagesNotVisible]' --output text)
    DLQ=$((DLQ + $(awk '{ print $1 + $2 }' <<< "$valores")))
  done

  echo
  echo "== Prova de não perda e não duplicação =="
  echo "  itens em resultados:            $ITENS de $TOTAL_MUNICIPIOS (um por município: a chave é pedido + município)"
  echo "  códigos em municipios_concluidos: $CODIGOS de $TOTAL_MUNICIPIOS"
  echo "  mensagens nas DLQs:              $DLQ"
  echo "  tarefas recebidas mais de 1 vez: $REPROCESSADAS"
  if [ "$REPROCESSADAS" -gt 0 ]; then
    echo "  onde as reprocessadas terminaram:"
    jq -r '[.[] | select(.recebimentos > 1)] | group_by(.instancia) | .[]
           | "    \(.[0].az) \(.[0].instancia): \(length) tarefa(s): \(map(.cod) | join(" "))"' <<< "$itens_json"
  fi
  echo "  municípios por instância:"
  jq -r 'group_by(.instancia) | .[] | "    \(.[0].az) \(.[0].instancia): \(length)"' <<< "$itens_json"
  if [ "$encerrada" != "-" ]; then
    # Spec, seção 9: no encerramento, o SO manda SIGTERM e a tarefa em andamento
    # pode terminar na própria instância. Isto mostra se aconteceu.
    local depois
    depois=$(jq --arg i "$encerrada" --arg t0 "$t0" '[.[] | select(.instancia == $i and .em >= $t0)] | length' <<< "$itens_json")
    echo "  terminadas na instância afetada depois de T0: $depois"
  fi
  if [ "$ITENS" -eq "$TOTAL_MUNICIPIOS" ] && [ "$CODIGOS" -eq "$TOTAL_MUNICIPIOS" ] && [ "$DLQ" -eq 0 ]; then
    echo "  RESULTADO: nada perdido, nada duplicado."
  else
    echo "  RESULTADO: ATENÇÃO, a prova não fechou (veja os números acima)."
  fi
}
