#!/usr/bin/env bash
# Tempo do pedido com 1 e com 2 instâncias de trabalho (RF-6.2, R2).
#
# Uso (na raiz do repositório, com a stack de aplicação de pé: make religar):
#   bash scripts/medir_desempenho.sh                 ou   make medir-desempenho
#   INICIO=2020-01-01 FIM=2024-12-31 make medir-desempenho   (período da demonstração)
#
# Passos:
#   1. ASG de trabalhadores em 1 instância (mínimo 1, desejado 1); espera sobrar 1
#      heartbeat vivo; registra os créditos de CPU; 1 pedido de aquecimento (não conta)
#      e REPETICOES pedidos medidos, um de cada vez;
#   2. ASG em 2 instâncias; espera a nova instalar e o heartbeat dela aparecer; mesma coisa;
#   3. grava cada execução em docs/medicoes/desempenho.csv e o resumo (média, desvio-padrão
#      e aceleração) em docs/medicoes/desempenho.md.
# Em QUALQUER saída (fim normal, erro ou Ctrl+C), o ASG volta para mínimo 2 e desejado 2.
#
# O tempo de cada pedido é o duracao_s da API (concluido_em − criado_em, C-6.2),
# medido pelo próprio serviço, sem depender do relógio deste computador.
# Leva de 20 a 40 minutos, por causa da instância nova da série com 2.

set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/aws_comum.sh
source scripts/medicoes_comum.sh

# Carga mínima (2024) por padrão: é o que o R2 pede comparar com 1 e 2 instâncias.
INICIO="${INICIO:-2024-01-01}"
FIM="${FIM:-2024-12-31}"
REPETICOES="${REPETICOES:-3}"
ARQUIVO_CSV="$PASTA_MEDICOES/desempenho.csv"
ARQUIVO_RESUMO="$PASTA_MEDICOES/desempenho.md"

conferir_credenciais
conferir_stack_app
ASG=$(saida_da_app AsgTrabalhadores)

# Uso: ajustar_asg <N>. Mínimo e desejado = N; o máximo continua 4 (app.yaml).
ajustar_asg() {
  aws_cli autoscaling update-auto-scaling-group --auto-scaling-group-name "$ASG" \
    --min-size "$1" --desired-capacity "$1"
}

# Volta para o estado do app.yaml (mínimo 2, desejado 2) em qualquer saída (CA-6.5).
voltar_para_2() {
  echo
  echo "Voltando o ASG $ASG para mínimo 2 e desejado 2..."
  ajustar_asg 2 || echo "AVISO: não consegui voltar o ASG para 2. Rode de novo ou use make implantar." >&2
}
trap voltar_para_2 EXIT

[ -f "$ARQUIVO_CSV" ] || echo "data,periodo,instancias,execucao,pedido_id,segundos" > "$ARQUIVO_CSV"

# Uso: medir_serie <instâncias>. Imprime os tempos medidos, um por linha.
medir_serie() {
  local n="$1" pedido final segundos
  echo >&2
  echo "== Série com $n instância(s) de trabalho ==" >&2
  ajustar_asg "$n"
  esperar_trabalhadores "$n"
  registrar_creditos "desempenho_${n}_instancia(s)"

  # Aquecimento: o primeiro pedido depois de uma instância nova lê os Parquets do
  # período para a memória de cada processo (D-4.4). Ele roda, mas não entra na conta.
  echo "Pedido de aquecimento (não conta)..." >&2
  pedido=$(enviar_pedido "$INICIO" "$FIM")
  esperar_conclusao "$pedido" >/dev/null

  for ((execucao = 1; execucao <= REPETICOES; execucao++)); do
    pedido=$(enviar_pedido "$INICIO" "$FIM")
    final=$(esperar_conclusao "$pedido")
    if [ "$(jq -r '.status' <<< "$final")" != "CONCLUIDO" ]; then
      echo "ERRO: o pedido $pedido terminou em $(jq -r '.status' <<< "$final")." >&2
      return 1
    fi
    segundos=$(jq -r '.duracao_s' <<< "$final")
    echo "  execução $execucao: $segundos s (pedido $pedido)" >&2
    echo "$(date +%F),$INICIO/$FIM,$n,$execucao,$pedido,$segundos" >> "$ARQUIVO_CSV"
    echo "$segundos"
  done
}

TEMPOS_1=$(medir_serie 1)
TEMPOS_2=$(medir_serie 2)

# Média e desvio-padrão amostral (divide por n − 1) de uma lista de números.
media() { awk '{ s += $1 } END { printf "%.1f", s / NR }' <<< "$1"; }
desvio() { awk '{ x[NR] = $1; s += $1 } END { m = s / NR; for (i = 1; i <= NR; i++) d += (x[i] - m) ^ 2; printf "%.1f", (NR > 1 ? sqrt(d / (NR - 1)) : 0) }' <<< "$1"; }

MEDIA_1=$(media "$TEMPOS_1"); DESVIO_1=$(desvio "$TEMPOS_1")
MEDIA_2=$(media "$TEMPOS_2"); DESVIO_2=$(desvio "$TEMPOS_2")
# Aceleração = tempo com 1 ÷ tempo com 2 (2,0 seria o ideal).
ACELERACAO=$(awk -v a="$MEDIA_1" -v b="$MEDIA_2" 'BEGIN { printf "%.2f", a / b }')

# Cabeçalho do resumo na primeira vez. As crases são do Markdown: o "cat <<'EOF'"
# (com aspas) não interpreta nada do texto.
if [ ! -f "$ARQUIVO_RESUMO" ]; then
  cat > "$ARQUIVO_RESUMO" <<'EOF'
# Desempenho: pedido com 1 e com 2 instâncias de trabalho

Gerado por `scripts/medir_desempenho.sh` (RF-6.2). Cada execução está em `desempenho.csv`; os créditos de CPU de cada série, em `creditos.csv`.
EOF
fi
{
  echo
  echo "## $(date '+%Y-%m-%d %H:%M') — período $INICIO a $FIM"
  echo
  echo "| Instâncias de trabalho | Execuções (s) | Média (s) | Desvio-padrão (s) |"
  echo "| --- | --- | ---: | ---: |"
  echo "| 1 | $(paste -sd ' ' <<< "$TEMPOS_1") | $MEDIA_1 | $DESVIO_1 |"
  echo "| 2 | $(paste -sd ' ' <<< "$TEMPOS_2") | $MEDIA_2 | $DESVIO_2 |"
  echo
  echo "Aceleração (média com 1 ÷ média com 2): **$ACELERACAO×**."
} >> "$ARQUIVO_RESUMO"

echo
echo "== Resumo ($INICIO a $FIM) =="
echo "  1 instância:  média $MEDIA_1 s, desvio $DESVIO_1 s"
echo "  2 instâncias: média $MEDIA_2 s, desvio $DESVIO_2 s"
echo "  aceleração:   $ACELERACAO×"
if awk -v m="$MEDIA_2" 'BEGIN { exit !(m < 30) }'; then
  echo "  AVISO: com 2 instâncias, a média ficou abaixo de 30 s. Para a demonstração, use um"
  echo "         período maior (D-2.7): INICIO=2020-01-01 FIM=2024-12-31 make medir-desempenho."
fi
echo "Gravado em $ARQUIVO_CSV e $ARQUIVO_RESUMO."
