#!/usr/bin/env bash
# Remove as duas stacks: aplicação e dados. APAGA TODOS OS DADOS (Fase 7, depois da
# apresentação): focos e malha no S3, pedidos, resultados, mapas e mensagens das filas.
#
# Uso (na raiz do repositório, com o Learner Lab ligado):
#   bash scripts/remover_tudo.sh        ou   make remover-tudo
#
# Pede UMA confirmação digitada e depois:
#   1. remove a stack de aplicação (scripts/pausar.sh). Ela vem primeiro porque importa
#      as saídas da stack de dados, e o CloudFormation não apaga uma stack cujas
#      saídas ainda estão em uso;
#   2. esvazia os buckets e remove a stack de dados (scripts/remover_dados.sh).

set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/aws_comum.sh

conferir_credenciais

echo "Isto vai apagar as stacks queimadas-app e $NOME_STACK_DADOS e TUDO o que está nelas:"
echo "  - ALB, instâncias EC2, Auto Scaling groups e a VPC;"
echo "  - os dois buckets (focos, malha, mapas, resumos e artefatos);"
echo "  - as tabelas queimadas-pedidos, queimadas-resultados e queimadas-trabalhadores;"
echo "  - as filas queimadas-tarefas e queimadas-eventos e as DLQs."
read -r -p "Digite o nome da stack de dados ($NOME_STACK_DADOS) para confirmar: " RESPOSTA
if [ "$RESPOSTA" != "$NOME_STACK_DADOS" ]; then
  echo "Confirmação diferente de '$NOME_STACK_DADOS'. Nada foi apagado."
  exit 1
fi

bash scripts/pausar.sh

# O remover_dados.sh pede a mesma confirmação. Ela já foi digitada acima, então a
# resposta vai pela entrada padrão, sem perguntar duas vezes.
echo "$NOME_STACK_DADOS" | bash scripts/remover_dados.sh

echo "As duas stacks foram removidas. Para recriar tudo: make implantar."
