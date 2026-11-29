#!/usr/bin/env bash
# Atraso da leitura eventual do histórico (RNF-6.3, R4, C-9).
#
# Uso (na raiz do repositório, com a stack de aplicação de pé: make religar):
#   bash scripts/medir_historico.sh        ou   make medir-historico
#
# 10 vezes: envia um pedido pequeno (um dia, para gastar pouco processamento) e
# consulta GET /relatorios (Scan com leitura eventual, C-6.6) até o pedido aparecer.
# O atraso é o tempo entre a resposta 202 do POST e a primeira consulta que mostra o
# pedido. Se ele aparece já na primeira consulta, o atraso real é menor que o tempo
# de uma consulta (por isso a coluna "consultas").
# Grava docs/medicoes/historico.csv e imprime o maior atraso.

set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/aws_comum.sh
source scripts/medicoes_comum.sh

EXECUCOES=10
DIA="2024-08-15"
ARQUIVO_CSV="$PASTA_MEDICOES/historico.csv"

conferir_credenciais
conferir_stack_app

[ -f "$ARQUIVO_CSV" ] || echo "data,execucao,pedido_id,atraso_ms,consultas" > "$ARQUIVO_CSV"
MAIOR=0
for ((execucao = 1; execucao <= EXECUCOES; execucao++)); do
  PEDIDO=$(enviar_pedido "$DIA" "$DIA")
  ENVIADO_MS=$(agora_ms)
  # Até 30 s de consultas seguidas (cada uma leva uns 0,3 s pelo ALB).
  ATRASO=""
  for ((consulta = 1; consulta <= 100; consulta++)); do
    if "${CURL_API[@]}" "$URL_API/relatorios?limite=100" \
        | jq -e --arg p "$PEDIDO" 'any(.itens[]; .pedido_id == $p)' >/dev/null; then
      ATRASO=$(( $(agora_ms) - ENVIADO_MS ))
      break
    fi
  done
  if [ -z "$ATRASO" ]; then
    echo "ERRO: o pedido $PEDIDO não apareceu no histórico em 100 consultas." >&2
    exit 1
  fi
  echo "  execução $execucao: apareceu em $ATRASO ms ($consulta consulta(s))"
  echo "$(date +%F),$execucao,$PEDIDO,$ATRASO,$consulta" >> "$ARQUIVO_CSV"
  [ "$ATRASO" -gt "$MAIOR" ] && MAIOR=$ATRASO
  sleep 1
done

echo
echo "Maior atraso em $EXECUCOES execuções: $MAIOR ms. Gravado em $ARQUIVO_CSV."
