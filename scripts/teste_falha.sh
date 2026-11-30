#!/usr/bin/env bash
# Teste de falha ao vivo (RF-6.1, R5): encerra uma instância de trabalho com o pedido
# em andamento e prova que nada se perde nem se duplica.
#
# Uso (na raiz do repositório, com a stack de aplicação de pé: make religar):
#   bash scripts/teste_falha.sh                 ou   make teste-falha
#   INICIO=2024-01-01 FIM=2024-12-31 bash scripts/teste_falha.sh   (outro período)
#   OPERADOR=<nome> make teste-falha            (quem rodou, para o RNF-6.2)
#
# Passos:
#   1. confere que há 2 trabalhadores vivos (um por zona) e registra os créditos de CPU;
#   2. envia um pedido com chave nova e espera 30% dos municípios concluídos;
#   3. escolhe, pelos heartbeats, a instância de trabalho com mais tarefas deste pedido
#      em andamento;
#   4. registra T0 e encerra a instância pelo Auto Scaling, sem diminuir a capacidade
#      desejada (o ASG cria uma substituta);
#   5. acompanha até CONCLUIDO; T1 = concluido_em do pedido; imprime T1 − T0;
#   6. imprime a prova (144 itens, 144 códigos, DLQs vazias, tarefas reprocessadas);
#   7. acrescenta uma linha em docs/medicoes/falha.csv.
# Guia: docs/aws/04-teste-de-falha-e-medicoes.md.

set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/aws_comum.sh
source scripts/medicoes_comum.sh

# Período do pedido da demonstração (D-2.7, D-6.2): vários anos, para o pedido passar
# de 30 s com 2 instâncias. A carga mínima (2024) é medida no medir_desempenho.sh.
INICIO="${INICIO:-2020-01-01}"
FIM="${FIM:-2024-12-31}"
OPERADOR="${OPERADOR:-}"
# 30% de 144 = 43,2: espera 44 municípios concluídos.
PROGRESSO_MINIMO=$(( (TOTAL_MUNICIPIOS * 30 + 99) / 100 ))
ARQUIVO_CSV="$PASTA_MEDICOES/falha.csv"

conferir_credenciais
conferir_stack_app

echo "== 1. Estado antes do teste =="
esperar_trabalhadores 2
registrar_creditos "teste_falha"

echo
echo "== 2. Pedido $INICIO a $FIM =="
PEDIDO=$(enviar_pedido "$INICIO" "$FIM")
echo "pedido_id: $PEDIDO"
echo "No front (mostre na tela): $URL_API/#/pedidos/$PEDIDO"
echo "Esperando $PROGRESSO_MINIMO de $TOTAL_MUNICIPIOS municípios (30%)..."
esperar_progresso "$PEDIDO" "$PROGRESSO_MINIMO" >/dev/null

# ---- 3. Instância com mais tarefas DESTE pedido em andamento. O heartbeat é gravado
# a cada 10 s; se nenhuma tiver tarefa agora (entre duas tarefas), tenta de novo.
ALVO=""
for ((i = 1; i <= 10; i++)); do
  ALVO=$(heartbeats_vivos | jq -r --arg p "$PEDIDO" '
    map({instancia_id, az, n: ([.tarefas[] | select(.pedido_id == $p)] | length)})
    | map(select(.n > 0)) | sort_by(-.n) | first // empty
    | "\(.instancia_id) \(.az) \(.n)"')
  [ -n "$ALVO" ] && break
  sleep 2
done
if [ -z "$ALVO" ]; then
  echo "ERRO: nenhuma instância com tarefa deste pedido no heartbeat. Rode de novo." >&2
  exit 1
fi
read -r INSTANCIA AZ TAREFAS <<< "$ALVO"

# Progresso no instante do encerramento (lido logo antes de T0).
PROGRESSO_T0=$(ler_pedido "$PEDIDO" | jq -r '.progresso.concluidos')
echo
echo "== 3. Instância escolhida =="
echo "  $INSTANCIA em $AZ, com $TAREFAS tarefa(s) deste pedido em andamento"
echo "  progresso do pedido: $PROGRESSO_T0 de $TOTAL_MUNICIPIOS"

# ---- 4. T0 e encerramento. --no-should-decrement-desired-capacity: o ASG continua
# querendo 2 trabalhadores e cria outra instância, como numa falha de verdade.
T0=$(agora_utc)
T0_MS=$(agora_ms)
aws_cli autoscaling terminate-instance-in-auto-scaling-group \
  --instance-id "$INSTANCIA" --no-should-decrement-desired-capacity >/dev/null
echo
echo "== 4. T0 = $T0: instância $INSTANCIA encerrada =="

# ---- 5. Até CONCLUIDO. T1 é o concluido_em gravado pelo serviço de entrada.
FINAL=$(esperar_conclusao "$PEDIDO")
STATUS=$(jq -r '.status' <<< "$FINAL")
T1=$(jq -r '.concluido_em // empty' <<< "$FINAL")
if [ "$STATUS" != "CONCLUIDO" ]; then
  echo "ERRO: o pedido terminou em $STATUS: $(jq -c '.erro' <<< "$FINAL")" >&2
  exit 1
fi
RECUPERACAO=$(awk -v a="$T0_MS" -v b="$(texto_para_ms "$T1")" 'BEGIN { printf "%.1f", (b - a) / 1000 }')
echo
echo "== 5. T1 = $T1: pedido CONCLUIDO =="
echo "  T1 − T0 = $RECUPERACAO s (duração total do pedido: $(jq -r '.duracao_s' <<< "$FINAL") s)"

# ---- 6. Prova.
provar_pedido "$PEDIDO" "$T0" "$INSTANCIA"

# ---- 7. CSV (cabeçalho na primeira vez).
[ -f "$ARQUIVO_CSV" ] || echo "data,pedido_id,periodo,instancia_encerrada,az,progresso_em_t0,t0,t1,recuperacao_s,reprocessadas,itens,codigos,dlq,operador" > "$ARQUIVO_CSV"
echo "$(date +%F),$PEDIDO,$INICIO/$FIM,$INSTANCIA,$AZ,$PROGRESSO_T0,$T0,$T1,$RECUPERACAO,$REPROCESSADAS,$ITENS,$CODIGOS,$DLQ,$OPERADOR" >> "$ARQUIVO_CSV"
echo
echo "Linha acrescentada em $ARQUIVO_CSV."
echo "O Auto Scaling já está criando a substituta (3 a 5 min). Antes do próximo teste: make status."
